import crypto from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb, type TapFlowDb } from "@/db";
import { rateLimit, session, user } from "@/db/auth-schema";
import {
  automationFlows,
  automationRuns,
  changeProposals,
  channelConnections,
  orders,
  paymentRails,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import * as authModule from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import {
  clearDevChannelOutbox,
  getDevChannelOutbox,
} from "@/modules/channels/adapters";
import { encryptChannelSecrets, hashChannelWebhookSecret } from "@/modules/channels/vault";
import { createCheckoutOrder, settleOrderAsPaid } from "@/modules/commerce/checkout";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { upsertProduct } from "@/modules/storefront/service";
import { mintMcpToken, revokeMcpToken } from "@/modules/mcp/tokens";
import {
  buildTelegramOpsCallbackData,
  buildTelegramProposalCallbackData,
  verifyTelegramOpsCallbackData,
  verifyTelegramProposalCallbackData,
} from "@/modules/automations/telegram-ops";
import { CHARACTER_LIMIT } from "@/modules/mcp/queries";
import { handleMcpHttpRequest } from "@/modules/mcp/server";
import type { OutboundTransportSink } from "@/modules/channels/types";
import {
  DELETE as mcpDelete,
  GET as mcpGet,
  POST as mcpPost,
} from "@/app/api/mcp/route";
import { POST as postWebhook } from "@/app/api/webhooks/channels/[channel]/[workspaceId]/route";
import {
  approveProposalAction,
  mintMcpTokenAction,
  rejectProposalAction,
  revokeMcpTokenAction,
  stageWebMcpProposalAction,
} from "@/modules/mcp/actions";
import { getDashboardAiControlState } from "@/modules/mcp/dashboard-queries";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getAuth: vi.fn(actual.getAuth),
  };
});

function mockAuthUser(userId: string, name: string) {
  vi.mocked(authModule.getAuth).mockResolvedValue({
    api: {
      getSession: vi.fn().mockResolvedValue({
        user: { id: userId, name },
        session: { id: `sess_${userId}` },
      }),
    },
  } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);
}

function createNextRouteMcpFetch(): typeof fetch {
  return async (input, init) => {
    const req = input instanceof Request ? new Request(input, init) : new Request(input, init);
    switch (req.method.toUpperCase()) {
      case "GET":
        return mcpGet(req);
      case "POST":
        return mcpPost(req);
      case "DELETE":
        return mcpDelete(req);
      default:
        return new Response("Method Not Allowed", { status: 405 });
    }
  };
}

async function connectMcpClient(token: string) {
  const client = new Client({ name: "tapflow-test-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL("http://localhost:3000/api/mcp"),
    {
      fetch: createNextRouteMcpFetch(),
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    }
  );
  await client.connect(transport);
  return { client, transport };
}

describe("Milestone 4 Task 2: Stateless Remote MCP v2 Server (/api/mcp), Telegram Proposal Bridge & Dashboard Actions", () => {
  let db: TapFlowDb;
  let wsId: string;
  let secondWsId: string;
  let strangerWsId: string;
  let publishedProductId: string;
  let draftProductId: string;
  let flowId: string;
  const env = loadEnvConfig();

  beforeEach(async () => {
    clearDevChannelOutbox();
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Ananya Owner", email: "ananya@tapflow.test", emailVerified: true },
      { id: "u_agency", name: "Rohan Agency", email: "rohan@tapflow.test", emailVerified: true },
      { id: "u_editor", name: "Meera Editor", email: "meera@tapflow.test", emailVerified: true },
      { id: "u_analyst", name: "Kabir Analyst", email: "kabir@tapflow.test", emailVerified: true },
      { id: "u_stranger", name: "Stranger User", email: "stranger@tapflow.test", emailVerified: true },
    ]);

    await db.insert(session).values({
      id: "sess_u_owner",
      token: "cookie_owner_secret_tok",
      userId: "u_owner",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "ananya-m4",
      displayName: "Ananya <Pro> Studio",
      currencyDefault: "INR",
    });
    wsId = ws.id;

    const secondWs = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "ananya-second",
      displayName: "Ananya Second Store",
      currencyDefault: "USD",
    });
    secondWsId = secondWs.id;

    const strangerWs = await createWorkspaceForUser(db, {
      userId: "u_stranger",
      handle: "stranger-m4",
      displayName: "Stranger Secret Store",
      currencyDefault: "INR",
    });
    strangerWsId = strangerWs.id;

    await db.insert(workspaceMembers).values([
      {
        id: "wm_agency",
        workspaceId: wsId,
        userId: "u_agency",
        role: "agency_admin",
        invitedBy: "u_owner",
      },
      {
        id: "wm_editor",
        workspaceId: wsId,
        userId: "u_editor",
        role: "editor",
        invitedBy: "u_owner",
      },
      {
        id: "wm_analyst",
        workspaceId: wsId,
        userId: "u_analyst",
        role: "analyst",
        invitedBy: "u_owner",
      },
    ]);

    const p1 = await upsertProduct(db, "u_owner", wsId, {
      title: "Creator Playbook <2026>",
      description: "Initial playbook copy",
      kind: "digital",
      priceMinor: 99_900,
      currency: "INR",
      status: "published",
    });
    publishedProductId = p1.product.id;

    await upsertProduct(db, "u_owner", wsId, {
      title: "Hinglish Reels Prompts",
      description: "50 high-converting scripts",
      kind: "digital",
      priceMinor: 49_900,
      currency: "INR",
      status: "published",
    });

    const pDraft = await upsertProduct(db, "u_owner", wsId, {
      title: "Unpublished Draft Ebook",
      description: "Work in progress",
      kind: "digital",
      priceMinor: 29_900,
      currency: "INR",
      status: "draft",
    });
    draftProductId = pDraft.product.id;

    await upsertProduct(db, "u_stranger", strangerWsId, {
      title: "Stranger Secret Offer",
      description: "Must never leak",
      kind: "digital",
      priceMinor: 19_900,
      currency: "INR",
      status: "published",
    });

    await db.insert(paymentRails).values([
      {
        id: "pr_upi_ws1",
        workspaceId: wsId,
        railType: "upi_direct",
        label: "Ananya UPI",
        publicConfigJson: { upiId: "ananya@okhdfc", upiName: "Ananya Studio" },
        encryptedSecrets: "v1.secret_must_never_leak",
        isDefault: true,
        isLive: true,
      },
      {
        id: "pr_sandbox_ws2",
        workspaceId: secondWsId,
        railType: "sandbox_test",
        label: "Sandbox",
        isDefault: true,
        isLive: true,
      },
    ]);

    const order1 = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: publishedProductId,
      buyerEmail: "buyer1@example.com",
      railType: "upi_direct",
    });
    await settleOrderAsPaid(db, {
      orderId: order1.order.id,
      gatewayRef: "GW_PAID_1",
    });

    await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: publishedProductId,
      buyerEmail: "buyer2@example.com",
      railType: "upi_direct",
    });

    const secondOrder = await createCheckoutOrder(db, {
      workspaceId: secondWsId,
      productId: (
        await upsertProduct(db, "u_owner", secondWsId, {
          title: "US Masterclass",
          kind: "webinar",
          priceMinor: 4900,
          currency: "USD",
          status: "published",
        })
      ).product.id,
      buyerEmail: "us-buyer@example.com",
      railType: "sandbox_test",
    });
    await settleOrderAsPaid(db, {
      orderId: secondOrder.order.id,
      gatewayRef: "GW_US_PAID_1",
    });

    flowId = "af_live_1";
    await db.insert(automationFlows).values({
      id: flowId,
      workspaceId: wsId,
      name: "Playbook Keyword Flow",
      channelScope: "instagram",
      triggerType: "dm_keyword",
      triggerRulesJson: { keywords: ["playbook"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Live V1 step" }],
      liveStepsJson: [{ type: "send_reply", text: "Live V1 step" }],
      status: "live",
    });

    await db.insert(automationRuns).values({
      id: "run_seed_1",
      flowId,
      workspaceId: wsId,
      channel: "instagram",
      externalMessageId: "ext_msg_1",
      contactRef: "ig_user_1",
      status: "sent",
      isSimulation: false,
      stepLogJson: [],
    });
  }, 30_000);

  afterEach(() => {
    clearDevChannelOutbox();
    vi.clearAllMocks();
  });

  it("enforces strict Bearer auth (cookie-immune), Origin guard, method 405, Cache-Control: no-store, and DB rate limits on /api/mcp", async () => {
    const minted = await mintMcpToken(db, "u_owner", wsId, {
      label: "Security Test Token",
      scopes: ["mcp:read"],
    });

    // 1. Missing bearer token -> 401 + WWW-Authenticate + Cache-Control: no-store
    const noAuthRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      })
    );
    expect(noAuthRes.status).toBe(401);
    expect(noAuthRes.headers.get("www-authenticate")).toContain("Bearer");
    expect(noAuthRes.headers.get("cache-control")).toBe("no-store");

    // 2. Cookie-only request (valid Better Auth session cookie, NO Bearer header) -> 401 (CSRF-immune)
    const cookieOnlyRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Cookie: "better-auth.session_token=cookie_owner_secret_tok",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      })
    );
    expect(cookieOnlyRes.status).toBe(401);
    expect(cookieOnlyRes.headers.get("www-authenticate")).toContain("Bearer");
    expect(cookieOnlyRes.headers.get("cache-control")).toBe("no-store");

    // 3. Invalid Bearer token -> 401
    const badBearerRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: "Bearer tf_mcp_invalid_token_xyz",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      })
    );
    expect(badBearerRes.status).toBe(401);
    expect(badBearerRes.headers.get("cache-control")).toBe("no-store");

    // 4. Third-party Origin or opaque "null" Origin -> 403 + Cache-Control: no-store even with valid token
    const badOriginRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Origin: "https://evil.attacker.example",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/list" }),
      })
    );
    expect(badOriginRes.status).toBe(403);
    expect(badOriginRes.headers.get("cache-control")).toBe("no-store");

    const opaqueOriginRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Origin: "null",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/list" }),
      })
    );
    expect(opaqueOriginRes.status).toBe(403);
    expect(opaqueOriginRes.headers.get("cache-control")).toBe("no-store");

    // 5. Same-origin browser request passes through cleanly
    const sameOriginRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Origin: new URL(env.appUrl).origin,
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 6,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "1.0.0" },
          },
        }),
      })
    );
    expect(sameOriginRes.status).toBe(200);
    expect(sameOriginRes.headers.get("cache-control")).toBe("no-store");

    // 6. GET and DELETE return 401 when unauthenticated, 405 in stateless mode when authenticated
    const unauthGet = await mcpGet(new Request("http://localhost:3000/api/mcp", { method: "GET" }));
    expect(unauthGet.status).toBe(401);
    expect(unauthGet.headers.get("cache-control")).toBe("no-store");

    const authGet = await mcpGet(
      new Request("http://localhost:3000/api/mcp", {
        method: "GET",
        headers: { Authorization: `Bearer ${minted.plaintextToken}` },
      })
    );
    expect(authGet.status).toBe(405);
    expect(authGet.headers.get("cache-control")).toBe("no-store");

    const authDelete = await mcpDelete(
      new Request("http://localhost:3000/api/mcp", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${minted.plaintextToken}` },
      })
    );
    expect(authDelete.status).toBe(405);
    expect(authDelete.headers.get("cache-control")).toBe("no-store");

    // 7. DB-backed rate limit (`ba_rate_limit`, key `mcp:<tokenId>`, window 60_000ms, max 60)
    await db
      .update(rateLimit)
      .set({ count: 59, lastRequest: Date.now() })
      .where(eq(rateLimit.key, `mcp:${minted.token.id}`));

    // 60th request succeeds
    const req60 = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/list" }),
      })
    );
    expect(req60.status).toBe(200);
    expect(req60.headers.get("cache-control")).toBe("no-store");

    // 61st request hits 429 + Retry-After: 60 + Cache-Control: no-store
    const req61 = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/list" }),
      })
    );
    expect(req61.status).toBe(429);
    expect(req61.headers.get("retry-after")).toBe("60");
    expect(req61.headers.get("cache-control")).toBe("no-store");

    // Expired window resets counter cleanly
    await db
      .update(rateLimit)
      .set({ count: 60, lastRequest: Date.now() - 61_000 })
      .where(eq(rateLimit.key, `mcp:${minted.token.id}`));

    const afterReset = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }),
      })
    );
    expect(afterReset.status).toBe(200);

    // Revoked token -> 401 immediately
    await revokeMcpToken(db, "u_owner", wsId, minted.token.id);
    const revokedRes = await mcpPost(
      new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${minted.plaintextToken}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/list" }),
      })
    );
    expect(revokedRes.status).toBe(401);
  });

  it("connects via @modelcontextprotocol/client, lists all 10 tools with outputSchema & annotations, enforces read pagination and cross-workspace isolation", async () => {
    const readOnlyToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Read Only Token",
      scopes: ["mcp:read"],
    });

    const { client } = await connectMcpClient(readOnlyToken.plaintextToken);
    try {
      const listed = await client.listTools();
      const toolNames = listed.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        "tapflow_approve_low_risk_proposal",
        "tapflow_get_analytics_report",
        "tapflow_get_workspace_summary",
        "tapflow_list_offers",
        "tapflow_list_orders",
        "tapflow_list_proposals",
        "tapflow_list_workspaces",
        "tapflow_prepare_offer_draft",
        "tapflow_propose_live_change",
        "tapflow_upsert_draft_flow",
      ]);

      for (const tool of listed.tools) {
        expect(tool.description).toBeTruthy();
        expect(tool.inputSchema).toBeDefined();
        expect(tool.outputSchema).toBeDefined();
        expect(tool.annotations).toBeDefined();
      }

      // tapflow_list_workspaces returns ONLY u_owner's workspaces (wsId, secondWsId), NEVER strangerWsId
      const wsRes = await client.callTool({
        name: "tapflow_list_workspaces",
        arguments: { limit: 10, offset: 0 },
      });
      expect(wsRes.isError).toBeFalsy();
      const wsPayload = wsRes.structuredContent as {
        total: number;
        items: Array<{ id: string; handle: string; role: string }>;
      };
      expect(wsPayload.total).toBe(2);
      expect(wsPayload.items.map((w) => w.id)).toContain(wsId);
      expect(wsPayload.items.map((w) => w.id)).toContain(secondWsId);
      expect(wsPayload.items.map((w) => w.id)).not.toContain(strangerWsId);

      // tapflow_get_workspace_summary returns safe counts & no secrets
      const summaryRes = await client.callTool({
        name: "tapflow_get_workspace_summary",
        arguments: {},
      });
      expect(summaryRes.isError).toBeFalsy();
      expect(JSON.stringify(summaryRes)).not.toContain("secret_must_never_leak");
      expect(JSON.stringify(summaryRes)).not.toContain("tokenHash");
      const summaryPayload = summaryRes.structuredContent as {
        id: string;
        counts: { offersPublished: number; offersDraft: number; ordersPaid: number };
      };
      expect(summaryPayload.id).toBe(wsId);
      expect(summaryPayload.counts.offersPublished).toBe(2);
      expect(summaryPayload.counts.offersDraft).toBe(1);
      expect(summaryPayload.counts.ordersPaid).toBe(1);

      // tapflow_list_offers pagination
      const page1 = await client.callTool({
        name: "tapflow_list_offers",
        arguments: { status: "all", limit: 2, offset: 0 },
      });
      expect(page1.isError).toBeFalsy();
      const p1Data = page1.structuredContent as {
        total: number;
        count: number;
        has_more: boolean;
        next_offset?: number;
        items: Array<{ id: string; title: string }>;
      };
      expect(p1Data.total).toBe(3);
      expect(p1Data.count).toBe(2);
      expect(p1Data.has_more).toBe(true);
      expect(p1Data.next_offset).toBe(2);

      const page2 = await client.callTool({
        name: "tapflow_list_offers",
        arguments: { status: "all", limit: 2, offset: p1Data.next_offset },
      });
      const p2Data = page2.structuredContent as {
        count: number;
        has_more: boolean;
        next_offset?: number;
      };
      expect(p2Data.count).toBe(1);
      expect(p2Data.has_more).toBe(false);
      expect(p2Data.next_offset).toBeUndefined();

      // tapflow_list_orders
      const ordersRes = await client.callTool({
        name: "tapflow_list_orders",
        arguments: { status: "paid", limit: 10, offset: 0 },
      });
      expect(ordersRes.isError).toBeFalsy();
      const ordersData = ordersRes.structuredContent as {
        total: number;
        items: Array<{ buyerEmail: string; grossMinor: number; status: string }>;
      };
      expect(ordersData.total).toBe(1);
      expect(ordersData.items[0]?.buyerEmail).toBe("buyer1@example.com");

      // Cross-workspace analytics report DENIED without `agency:reports:read`
      const crossReportDenied = await client.callTool({
        name: "tapflow_get_analytics_report",
        arguments: { workspaceId: secondWsId, windowDays: 30 },
      });
      expect(crossReportDenied.isError).toBe(true);

      // Default workspace analytics report succeeds with `mcp:read`
      const ownReport = await client.callTool({
        name: "tapflow_get_analytics_report",
        arguments: { windowDays: 30 },
      });
      expect(ownReport.isError).toBeFalsy();
      const ownReportData = ownReport.structuredContent as {
        workspaceId: string;
        paidRevenueMinor: number;
        paidOrdersCount: number;
      };
      expect(ownReportData.workspaceId).toBe(wsId);
      expect(ownReportData.paidRevenueMinor).toBe(99_900);
      expect(ownReportData.paidOrdersCount).toBe(1);
    } finally {
      await client.close();
    }

    // With `agency:reports:read`: secondWsId succeeds, strangerWsId STILL blocked!
    const agencyReportToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Agency Reports Token",
      scopes: ["agency:reports:read", "agency:workspaces:read"],
    });
    const { client: agencyClient } = await connectMcpClient(agencyReportToken.plaintextToken);
    try {
      const allowedSecond = await agencyClient.callTool({
        name: "tapflow_get_analytics_report",
        arguments: { workspaceId: secondWsId, windowDays: 30 },
      });
      expect(allowedSecond.isError).toBeFalsy();
      expect((allowedSecond.structuredContent as { paidRevenueMinor: number }).paidRevenueMinor).toBe(
        4900
      );

      const blockedStranger = await agencyClient.callTool({
        name: "tapflow_get_analytics_report",
        arguments: { workspaceId: strangerWsId, windowDays: 30 },
      });
      expect(blockedStranger.isError).toBe(true);
    } finally {
      await agencyClient.close();
    }
  });

  it("enforces draft isolation for offers and flows, Dual Safe Gate on proposals, and Telegram p1: inline approval + replay protection", async () => {
    // Configure Telegram Ops connection
    await db.insert(channelConnections).values({
      id: "cc_tg_m4",
      workspaceId: wsId,
      channel: "telegram",
      externalAccountId: "tapflow_ops_bot",
      encryptedToken: encryptChannelSecrets(
        {
          accessToken: "112233:TG_SECRET_TOKEN_NEVER_LEAK",
          botSecretToken: "tg_webhook_secret_m4",
          operatorChatIds: [888001],
        },
        env.encryptionKey
      ),
      webhookSecretHash: hashChannelWebhookSecret("tg_webhook_secret_m4"),
      status: "connected",
    });

    const fullAgencyNoOptIn = await mintMcpToken(db, "u_agency", wsId, {
      label: "Agency Draft & Propose",
      scopes: ["mcp:read", "mcp:draft", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: false,
    });
    const ownerOptInToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Owner Low-Risk Opt-In",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });

    const { client: draftClient } = await connectMcpClient(fullAgencyNoOptIn.plaintextToken);
    let priceProposalId = "";
    let copyProposalId = "";
    let flowProposalId = "";

    try {
      // 1. Draft offer creation + draft update + blocking published offer edits
      const createdDraft = await draftClient.callTool({
        name: "tapflow_prepare_offer_draft",
        arguments: {
          title: "AI Workshop Draft",
          description: "Weekend sprint",
          kind: "webinar",
          priceMinor: 79_900,
        },
      });
      expect(createdDraft.isError).toBeFalsy();
      const createdOffer = (createdDraft.structuredContent as { offer: { id: string; status: string } })
        .offer;
      expect(createdOffer.status).toBe("draft");

      const updatedDraft = await draftClient.callTool({
        name: "tapflow_prepare_offer_draft",
        arguments: {
          targetId: draftProductId,
          title: "Updated Draft Ebook",
          description: "Refined draft copy",
          kind: "digital",
          priceMinor: 34_900,
        },
      });
      expect(updatedDraft.isError).toBeFalsy();
      expect(
        (updatedDraft.structuredContent as { offer: { status: string; title: string } }).offer
      ).toMatchObject({
        status: "draft",
        title: "Updated Draft Ebook",
      });

      const blockedLiveEdit = await draftClient.callTool({
        name: "tapflow_prepare_offer_draft",
        arguments: {
          targetId: publishedProductId,
          title: "Illegal Direct Live Overwrite",
          priceMinor: 100,
        },
      });
      expect(blockedLiveEdit.isError).toBe(true);

      // 2. Draft flow update strictly preserves liveStepsJson & status="live"
      const updatedFlow = await draftClient.callTool({
        name: "tapflow_upsert_draft_flow",
        arguments: {
          flowId,
          name: "Playbook Keyword Flow V2",
          channelScope: "instagram",
          keywords: ["playbook", "guide"],
          fuzzyHinglish: true,
          steps: [{ type: "send_reply", text: "Draft V2 step" }],
        },
      });
      expect(updatedFlow.isError).toBeFalsy();

      const [flowAfterDraft] = await db
        .select()
        .from(automationFlows)
        .where(eq(automationFlows.id, flowId));
      expect(flowAfterDraft?.status).toBe("live");
      expect(flowAfterDraft?.liveStepsJson).toEqual([{ type: "send_reply", text: "Live V1 step" }]);
      expect(flowAfterDraft?.draftStepsJson).toEqual([{ type: "send_reply", text: "Draft V2 step" }]);

      // 3. Stage proposals -> Telegram p1: inline cards dispatched cleanly with <= 64 byte callbacks
      const proposeCopy = await draftClient.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "product_copy",
          targetId: publishedProductId,
          beforeJson: {
            title: "Creator Playbook <2026>",
            description: "Initial playbook copy",
          },
          afterJson: {
            title: "Creator Playbook <2026> Pro",
            description: "Sharper conversion copy",
          },
          riskLevel: "low_risk_copy",
          notifyTelegram: true,
        },
      });
      expect(proposeCopy.isError).toBeFalsy();
      copyProposalId = (proposeCopy.structuredContent as { proposal: { id: string } }).proposal.id;

      const proposePrice = await draftClient.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "product_price",
          targetId: publishedProductId,
          beforeJson: { priceMinor: 99_900 },
          afterJson: { priceMinor: 149_900 },
          riskLevel: "live_catalog",
          notifyTelegram: true,
        },
      });
      expect(proposePrice.isError).toBeFalsy();
      priceProposalId = (proposePrice.structuredContent as { proposal: { id: string } }).proposal.id;

      const proposeFlow = await draftClient.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "automation_flow_publish",
          targetId: flowId,
          beforeJson: { status: "live", liveStepsJson: [{ type: "send_reply", text: "Live V1 step" }] },
          afterJson: { status: "live", liveStepsJson: [{ type: "send_reply", text: "Draft V2 step" }] },
          riskLevel: "live_flow_publish",
          notifyTelegram: false,
        },
      });
      expect(proposeFlow.isError).toBeFalsy();
      flowProposalId = (proposeFlow.structuredContent as { proposal: { id: string } }).proposal.id;

      // tapflow_list_proposals shows all 3 pending proposals
      const listedProposals = await draftClient.callTool({
        name: "tapflow_list_proposals",
        arguments: { status: "pending_approval", limit: 10, offset: 0 },
      });
      expect((listedProposals.structuredContent as { total: number }).total).toBe(3);

      // Non-opt-in agency token CANNOT remotely approve even low_risk_copy
      const deniedNoOptIn = await draftClient.callTool({
        name: "tapflow_approve_low_risk_proposal",
        arguments: { proposalId: copyProposalId },
      });
      expect(deniedNoOptIn.isError).toBe(true);
    } finally {
      await draftClient.close();
    }

    // Verify Telegram outbox cards (2 messages sent, HTML-escaped, <= 64 bytes callback_data)
    const outbox = getDevChannelOutbox().filter((r) => r.kind === "telegram_message");
    expect(outbox).toHaveLength(2);
    expect(outbox[0]?.text).toContain("Ananya &lt;Pro&gt; Studio");
    expect(outbox[0]?.text).not.toContain("TG_SECRET_TOKEN_NEVER_LEAK");

    const priceMsg = outbox[1]!;
    const markup = priceMsg.payload.reply_markup as {
      inline_keyboard: Array<Array<{ text: string; callback_data?: string; style?: string }>>;
    };
    const buttons = markup.inline_keyboard[0]!;
    expect(buttons[0]?.text).toBe("Approve Change");
    expect(buttons[1]?.text).toBe("Reject Change");
    const approvePriceCb = buttons[0]!.callback_data!;
    expect(approvePriceCb.startsWith("p1:a:")).toBe(true);
    expect(Buffer.byteLength(approvePriceCb, "utf8")).toBeLessThanOrEqual(64);
    expect(verifyTelegramProposalCallbackData(approvePriceCb, env.authSecret)).toMatchObject({
      action: "approve_proposal",
      proposalId: priceProposalId,
    });

    // 4. Owner opt-in token CAN approve low_risk_copy, but MUST be blocked on live_catalog!
    const { client: optInClient } = await connectMcpClient(ownerOptInToken.plaintextToken);
    try {
      const blockedHighRisk = await optInClient.callTool({
        name: "tapflow_approve_low_risk_proposal",
        arguments: { proposalId: priceProposalId },
      });
      expect(blockedHighRisk.isError).toBe(true);

      const approvedLowRisk = await optInClient.callTool({
        name: "tapflow_approve_low_risk_proposal",
        arguments: { proposalId: copyProposalId },
      });
      expect(approvedLowRisk.isError).toBeFalsy();
      expect(
        (approvedLowRisk.structuredContent as { proposal: { status: string } }).proposal.status
      ).toBe("applied");

      const [updatedCopy] = await db
        .select({ title: products.title, description: products.description })
        .from(products)
        .where(eq(products.id, publishedProductId));
      expect(updatedCopy).toEqual({
        title: "Creator Playbook <2026> Pro",
        description: "Sharper conversion copy",
      });
    } finally {
      await optInClient.close();
    }

    // 5. Telegram webhook p1: callback approves pending live_catalog priceProposalId & rejects replay!
    const tgApproveBody = JSON.stringify({
      update_id: 4001,
      callback_query: {
        id: "cbq_prop_approve_1",
        from: { id: 888001 },
        data: approvePriceCb,
      },
    });

    const rogueTg = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "tg_webhook_secret_m4" },
        body: JSON.stringify({
          update_id: 4000,
          callback_query: {
            id: "cbq_rogue",
            from: { id: 999999 },
            data: approvePriceCb,
          },
        }),
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    const rogueJson = (await rogueTg.json()) as { results: Array<{ ok: boolean; error?: string }> };
    expect(rogueJson.results[0]?.ok).toBe(false);
    expect(rogueJson.results[0]?.error).toMatch(/forbidden/i);

    const okTg = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "tg_webhook_secret_m4" },
        body: tgApproveBody,
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    expect(okTg.status).toBe(200);
    const okTgJson = (await okTg.json()) as {
      results: Array<{ ok: boolean; action: string; proposalId?: string; status?: string }>;
    };
    expect(okTgJson.results[0]).toMatchObject({
      ok: true,
      action: "approve_proposal",
      proposalId: priceProposalId,
      status: "applied",
    });

    const [repricedProduct] = await db
      .select({ priceMinor: products.priceMinor })
      .from(products)
      .where(eq(products.id, publishedProductId));
    expect(repricedProduct?.priceMinor).toBe(149_900);

    // Replay of identical p1: callback MUST reject!
    const replayTg = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "tg_webhook_secret_m4" },
        body: tgApproveBody,
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    const replayJson = (await replayTg.json()) as { results: Array<{ ok: boolean; error?: string }> };
    expect(replayJson.results[0]?.ok).toBe(false);
    expect(replayJson.results[0]?.error).toMatch(/already|cannot be modified/i);

    // Rejecting pending flowProposalId via p1:r:...
    const rejectFlowCb = buildTelegramProposalCallbackData(
      {
        action: "reject_proposal",
        proposalId: flowProposalId,
        expiresAtEpoch: Math.floor(Date.now() / 1000) + 3600,
      },
      env.authSecret
    );
    expect(Buffer.byteLength(rejectFlowCb, "utf8")).toBeLessThanOrEqual(64);

    const rejectTg = await postWebhook(
      new Request(`http://localhost:3000/api/webhooks/channels/telegram/${wsId}`, {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "tg_webhook_secret_m4" },
        body: JSON.stringify({
          update_id: 4002,
          callback_query: {
            id: "cbq_prop_reject_1",
            from: { id: 888001 },
            data: rejectFlowCb,
          },
        }),
      }),
      { params: Promise.resolve({ channel: "telegram", workspaceId: wsId }) }
    );
    const rejectJson = (await rejectTg.json()) as {
      results: Array<{ ok: boolean; action: string; proposalId?: string; status?: string }>;
    };
    expect(rejectJson.results[0]).toMatchObject({
      ok: true,
      action: "reject_proposal",
      proposalId: flowProposalId,
      status: "rejected",
    });

    // Live steps remained untouched!
    const [flowStillV1] = await db
      .select({ liveStepsJson: automationFlows.liveStepsJson })
      .from(automationFlows)
      .where(eq(automationFlows.id, flowId));
    expect(flowStillV1?.liveStepsJson).toEqual([{ type: "send_reply", text: "Live V1 step" }]);
  });

  it("enforces RBAC & secret masking on MCP Server Actions and getDashboardAiControlState", async () => {
    // Unauthenticated action rejected cleanly
    vi.mocked(authModule.getAuth).mockResolvedValue({
      api: { getSession: vi.fn().mockResolvedValue(null) },
    } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);

    const unauthMint = await mintMcpTokenAction(wsId, {
      label: "Unauth",
      scopes: ["mcp:read"],
    });
    expect(unauthMint).toEqual({
      ok: false,
      error: "Unauthorized: please sign in to continue",
    });

    // Editor cannot mint tokens (`agency_admin` required)
    mockAuthUser("u_editor", "Meera Editor");
    const editorMint = await mintMcpTokenAction(wsId, {
      label: "Editor Attempt",
      scopes: ["mcp:read"],
    });
    expect(editorMint.ok).toBe(false);

    // Owner mints token via action
    mockAuthUser("u_owner", "Ananya Owner");
    const ownerMint = await mintMcpTokenAction(wsId, {
      label: "Dashboard Token",
      scopes: ["mcp:read", "mcp:propose"],
    });
    expect(ownerMint.ok).toBe(true);
    if (!ownerMint.ok) return;
    expect(ownerMint.data.plaintextToken).toMatch(/^tf_mcp_/);

    // Analyst cannot stage WebMCP proposal (`editor` required)
    mockAuthUser("u_analyst", "Kabir Analyst");
    const analystStage = await stageWebMcpProposalAction(wsId, {
      targetEntity: "storefront_theme",
      targetId: wsId,
      beforeJson: { bio: "" },
      afterJson: { bio: "Unauthorized bio" },
      riskLevel: "low_risk_copy",
    });
    expect(analystStage.ok).toBe(false);

    // Editor stages WebMCP proposal and approves it via Server Action
    mockAuthUser("u_editor", "Meera Editor");
    const staged = await stageWebMcpProposalAction(wsId, {
      targetEntity: "storefront_theme",
      targetId: wsId,
      beforeJson: { bio: "", preset: "studio_paper" },
      afterJson: { bio: "Built with TapFlow WebMCP", preset: "midnight_slate" },
      riskLevel: "low_risk_copy",
      notifyTelegram: false,
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    expect(staged.data.actorType).toBe("webmcp");

    const approved = await approveProposalAction(wsId, staged.data.id);
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      expect(approved.data.status).toBe("applied");
    }

    const [updatedWs] = await db
      .select({ bio: workspaces.bio, themeConfigJson: workspaces.themeConfigJson })
      .from(workspaces)
      .where(eq(workspaces.id, wsId));
    expect(updatedWs?.bio).toBe("Built with TapFlow WebMCP");
    expect(updatedWs?.themeConfigJson.preset).toBe("midnight_slate");

    // Stage another and reject via rejectProposalAction
    const staged2 = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: publishedProductId,
      beforeJson: { title: "Creator Playbook <2026>" },
      afterJson: { title: "Rejected Title" },
      riskLevel: "low_risk_copy",
      notifyTelegram: false,
    });
    expect(staged2.ok).toBe(true);
    if (!staged2.ok) return;

    const rejected = await rejectProposalAction(wsId, staged2.data.id);
    expect(rejected.ok).toBe(true);
    if (rejected.ok) {
      expect(rejected.data.status).toBe("rejected");
    }

    // Revoke token via action
    mockAuthUser("u_agency", "Rohan Agency");
    const revoked = await revokeMcpTokenAction(wsId, ownerMint.data.token.id);
    expect(revoked.ok).toBe(true);
    if (revoked.ok) {
      expect(revoked.data.revokedAt).not.toBeNull();
    }

    // getDashboardAiControlState enforces RBAC and masks all secrets
    await expect(getDashboardAiControlState(db, "u_stranger", wsId)).rejects.toThrow(/forbidden/i);

    const aiState = await getDashboardAiControlState(db, "u_analyst", wsId);
    expect(aiState.tokens).toHaveLength(1);
    expect(aiState.proposals).toHaveLength(2);
    expect(aiState.liveProducts).toHaveLength(2);
    expect(aiState.flows).toHaveLength(1);
    expect(aiState.recentRunsCount).toBe(1);
    expect(aiState.summary.id).toBe(wsId);
    expect(JSON.stringify(aiState)).not.toContain(ownerMint.data.plaintextToken);
    expect(JSON.stringify(aiState)).not.toContain("tokenHash");
    expect(JSON.stringify(aiState)).not.toContain("secret_must_never_leak");
  });

  it("caps paginated MCP payloads under CHARACTER_LIMIT=20_000, isolates op1:/p1: prefixes & expiries, and keeps proposal staging resilient when Telegram fails or is disconnected", async () => {
    // 1. Seed 30 offers with 900-char descriptions (>27,000 chars total) to exercise CHARACTER_LIMIT trimming
    const longDesc = "A".repeat(900);
    for (let i = 0; i < 30; i++) {
      await upsertProduct(db, "u_owner", wsId, {
        title: `Bulk Offer ${String(i).padStart(2, "0")}`,
        description: longDesc,
        kind: "digital",
        priceMinor: 10_000 + i,
        currency: "INR",
        status: "draft",
      });
    }

    const token = await mintMcpToken(db, "u_owner", wsId, {
      label: "Edge Case Token",
      scopes: ["mcp:read", "mcp:draft", "mcp:propose"],
    });

    const { client } = await connectMcpClient(token.plaintextToken);
    try {
      const bulkPage = await client.callTool({
        name: "tapflow_list_offers",
        arguments: { status: "all", limit: 100, offset: 0 },
      });
      expect(bulkPage.isError).toBeFalsy();
      const textBlock = (bulkPage.content[0] as { type: "text"; text: string }).text;
      expect(textBlock.length).toBeLessThanOrEqual(CHARACTER_LIMIT);

      const structured = bulkPage.structuredContent as {
        total: number;
        count: number;
        has_more: boolean;
        next_offset?: number;
      };
      expect(structured.total).toBe(33);
      expect(structured.count).toBeLessThan(33);
      expect(structured.has_more).toBe(true);
      expect(structured.next_offset).toBe(structured.count);

      // 2. Creating brand-new draft flow & blocking cross-workspace product attachment
      const newFlow = await client.callTool({
        name: "tapflow_upsert_draft_flow",
        arguments: {
          name: "Brand New Lead Flow",
          channelScope: "whatsapp",
          keywords: ["start", "START"],
          fuzzyHinglish: false,
          steps: [{ type: "capture_lead" }, { type: "send_reply", text: "Sent!" }],
        },
      });
      expect(newFlow.isError).toBeFalsy();
      expect(
        (newFlow.structuredContent as { flow: { status: string; hasLiveSteps: boolean } }).flow
      ).toMatchObject({
        status: "draft",
        hasLiveSteps: false,
      });

      const [strangerOffer] = await db
        .select({ id: products.id })
        .from(products)
        .where(eq(products.workspaceId, strangerWsId));
      const crossProductFlow = await client.callTool({
        name: "tapflow_upsert_draft_flow",
        arguments: {
          name: "Cross Workspace Tamper",
          keywords: ["hack"],
          steps: [{ type: "attach_product_offer", productId: strangerOffer!.id }],
        },
      });
      expect(crossProductFlow.isError).toBe(true);

      // 3. Staging proposal when Telegram is NOT connected still succeeds cleanly
      const noTgPropose = await client.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "product_copy",
          targetId: publishedProductId,
          beforeJson: { title: "Creator Playbook <2026>" },
          afterJson: { title: "No TG Needed Title" },
          riskLevel: "low_risk_copy",
          notifyTelegram: true,
        },
      });
      expect(noTgPropose.isError).toBeFalsy();
      expect(
        (noTgPropose.structuredContent as { telegramAlert: { skipped: boolean; reason?: string } })
          .telegramAlert
      ).toEqual({
        skipped: true,
        sent: false,
        reason: "telegram_not_connected",
      });
    } finally {
      await client.close();
    }

    // 4. Proposal callback cross-prefix isolation & expiry enforcement
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const pastExp = Math.floor(Date.now() / 1000) - 10;
    const pToken = buildTelegramProposalCallbackData(
      { action: "approve_proposal", proposalId: "prop_sample_12345678", expiresAtEpoch: futureExp },
      env.authSecret
    );
    const opToken = buildTelegramOpsCallbackData(
      { action: "approve_upi", orderId: "ord_sample_123456789", expiresAtEpoch: futureExp },
      env.authSecret
    );
    expect(verifyTelegramOpsCallbackData(pToken, env.authSecret)).toBeNull();
    expect(verifyTelegramProposalCallbackData(opToken, env.authSecret)).toBeNull();

    const expiredPToken = buildTelegramProposalCallbackData(
      { action: "reject_proposal", proposalId: "prop_sample_12345678", expiresAtEpoch: pastExp },
      env.authSecret
    );
    expect(verifyTelegramProposalCallbackData(expiredPToken, env.authSecret)).toBeNull();

    // 5. handleMcpHttpRequest swallows failing custom onProposalDispatch transport without failing staging
    await db.insert(channelConnections).values({
      id: "cc_tg_failing",
      workspaceId: wsId,
      channel: "telegram",
      externalAccountId: "tg_fail_bot",
      encryptedToken: encryptChannelSecrets(
        {
          accessToken: "111:FAIL_BOT",
          botSecretToken: "fail_secret",
          operatorChatIds: [555001],
        },
        env.encryptionKey
      ),
      webhookSecretHash: hashChannelWebhookSecret("fail_secret"),
      status: "connected",
    });

    const failingSink: OutboundTransportSink = {
      sendTextReply: async () => {
        throw new Error("network down");
      },
      sendTelegramMessage: async () => {
        throw new Error("telegram network down");
      },
      answerTelegramCallback: async () => {
        throw new Error("callback network down");
      },
    };

    const failSinkClient = new Client({ name: "fail-sink-client", version: "1.0.0" });
    await failSinkClient.connect(
      new StreamableHTTPClientTransport(new URL("http://localhost:3000/api/mcp"), {
        fetch: async (input, init) => {
          const req =
            input instanceof Request ? new Request(input, init) : new Request(input, init);
          return handleMcpHttpRequest(db, req, { onProposalDispatch: failingSink });
        },
        requestInit: {
          headers: { Authorization: `Bearer ${token.plaintextToken}` },
        },
      })
    );
    try {
      const stagedDespiteFailure = await failSinkClient.callTool({
        name: "tapflow_propose_live_change",
        arguments: {
          targetEntity: "product_copy",
          targetId: publishedProductId,
          beforeJson: { title: "Creator Playbook <2026>" },
          afterJson: { title: "Resilient Staged Title" },
          riskLevel: "low_risk_copy",
          notifyTelegram: true,
        },
      });
      expect(stagedDespiteFailure.isError).toBeFalsy();
      expect(
        (stagedDespiteFailure.structuredContent as {
          proposal: { status: string };
          telegramAlert: { sent: boolean; skipped: boolean; reason?: string };
        })
      ).toMatchObject({
        proposal: { status: "pending_approval" },
        telegramAlert: { sent: false, skipped: true, reason: "telegram_dispatch_failed" },
      });
    } finally {
      await failSinkClient.close();
    }
  });
});
