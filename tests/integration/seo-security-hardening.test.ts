import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb, type TapFlowDb } from "@/db";
import { user } from "@/db/auth-schema";
import { paymentRails, workspaces } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { mintMcpToken } from "@/modules/mcp/tokens";
import { handleMcpHttpRequest } from "@/modules/mcp/server";
import { isReservedHandle } from "@/modules/workspaces/reserved-handles";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { upsertProduct } from "@/modules/storefront/service";
import {
  REMOTE_MCP_TOOLS,
  WEBMCP_TOOLS,
  buildMcpClientConfigSnippet,
} from "@/modules/mcp/catalog";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { GET as getMcpMd } from "@/app/mcp.md/route";
import { GET as getPricingMd } from "@/app/pricing.md/route";
import { GET as getCompareMd } from "@/app/compare.md/route";
import {
  DELETE as deleteApiMcp,
  GET as getApiMcp,
  POST as postApiMcp,
} from "@/app/api/mcp/route";

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

describe("Milestone 4 Task 4: Public /mcp Catalog, SEO/AEO Discovery Routes, & Security Hardening", () => {
  let db: TapFlowDb;
  let publishedWsId: string;
  let draftOnlyWsId: string;
  const env = loadEnvConfig();

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      {
        id: "u_pub_creator",
        name: "Ananya Verma",
        email: "ananya.secret@tapflow.test",
        emailVerified: true,
      },
      {
        id: "u_draft_creator",
        name: "Draft Creator",
        email: "draft.secret@tapflow.test",
        emailVerified: true,
      },
    ]);

    const pubWs = await createWorkspaceForUser(db, {
      userId: "u_pub_creator",
      handle: "ananya_fit",
      displayName: "Ananya Fitness Lab",
    });
    publishedWsId = pubWs.id;
    await db
      .update(workspaces)
      .set({ bio: "Strength coaching and clean nutrition templates with 0% fee checkout." })
      .where(eq(workspaces.id, publishedWsId));

    const draftWs = await createWorkspaceForUser(db, {
      userId: "u_draft_creator",
      handle: "draft_only_creator",
      displayName: "Hidden Draft Store",
    });
    draftOnlyWsId = draftWs.id;
    await db
      .update(workspaces)
      .set({ bio: "Should never be indexed publicly without published offers." })
      .where(eq(workspaces.id, draftOnlyWsId));

    await upsertProduct(db, "u_pub_creator", publishedWsId, {
      slug: "macro-blueprint",
      kind: "digital",
      title: "8-Week Macro Blueprint",
      description: "Complete Indian vegetarian & non-veg macro playbook.",
      priceMinor: 99900,
      currency: "INR",
      status: "published",
    });

    await upsertProduct(db, "u_draft_creator", draftOnlyWsId, {
      slug: "unpublished-notes",
      kind: "digital",
      title: "Unpublished Draft Notes",
      description: "Draft only offer",
      priceMinor: 49900,
      currency: "INR",
      status: "draft",
    });

    // Seed secret payment rail & MCP token to verify zero secret leakage in public endpoints.
    await db.insert(paymentRails).values({
      id: "rail_secret_1",
      workspaceId: publishedWsId,
      railType: "razorpay_byo",
      label: "Razorpay Secret Rail",
      publicConfigJson: { keyId: "rzp_live_public_123" },
      encryptedSecrets: encryptSecret(
        JSON.stringify({ keySecret: "super_secret_rzp_key_xyz" }),
        env.encryptionKey
      ),
      isDefault: true,
      isLive: true,
    });

    await mintMcpToken(db, "u_pub_creator", publishedWsId, {
      label: "Claude Desktop Secret Token",
      scopes: ["mcp:read", "mcp:draft"],
      allowLowRiskApprove: false,
    });
  });

  it("documents all 10 Remote MCP tools, all 4 WebMCP tools, and builds valid client config JSON snippets", () => {
    expect(REMOTE_MCP_TOOLS).toHaveLength(10);
    const remoteNames = REMOTE_MCP_TOOLS.map((t) => t.name);
    expect(remoteNames).toEqual([
      "tapflow_list_workspaces",
      "tapflow_get_workspace_summary",
      "tapflow_list_offers",
      "tapflow_list_orders",
      "tapflow_get_analytics_report",
      "tapflow_list_proposals",
      "tapflow_prepare_offer_draft",
      "tapflow_upsert_draft_flow",
      "tapflow_propose_live_change",
      "tapflow_approve_low_risk_proposal",
    ]);

    expect(WEBMCP_TOOLS).toHaveLength(4);
    expect(WEBMCP_TOOLS.map((t) => t.name)).toEqual([
      "tapflow_get_dashboard_context",
      "tapflow_stage_proposal_via_webmcp",
      "tapflow_preview_storefront_theme_diff",
      "tapflow_shadow_simulate_autodm",
    ]);

    for (const clientKind of ["claude", "cursor", "vscode"] as const) {
      const rawJson = buildMcpClientConfigSnippet("https://tapflow.bio/", clientKind);
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      expect(parsed).toBeTypeOf("object");
      expect(rawJson).toContain("https://tapflow.bio/api/mcp");
      expect(rawJson).toContain("Bearer <YOUR_TF_MCP_TOKEN>");
      expect(rawJson).toContain("streamableHttp");
    }
  });

  it("rejects reserved SEO/AEO/route handles in isReservedHandle", () => {
    const reserved = [
      "mcp",
      "mcp.md",
      "pricing.md",
      "compare.md",
      "llms.txt",
      "robots.txt",
      "sitemap.xml",
      "orders",
    ];
    for (const handle of reserved) {
      expect(isReservedHandle(handle)).toBe(true);
      expect(isReservedHandle(`@${handle}`)).toBe(true);
    }
    expect(isReservedHandle("ananya_fit")).toBe(false);
  });

  it("sitemap() includes static public discovery URLs and published creators only, excluding drafts and private routes", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls.some((u) => u.endsWith("/") || u === "https://tapflow.bio")).toBe(true);
    expect(urls.some((u) => u.endsWith("/pricing"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/compare"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/mcp"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/mcp.md"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/pricing.md"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/compare.md"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/llms.txt"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/@ananya_fit"))).toBe(true);

    expect(urls.some((u) => u.includes("draft_only_creator"))).toBe(false);
    expect(urls.some((u) => u.includes("/dashboard"))).toBe(false);
    expect(urls.some((u) => u.includes("/orders"))).toBe(false);
    expect(urls.some((u) => u.includes("/api"))).toBe(false);
    expect(urls.some((u) => u.includes("/signin"))).toBe(false);
    expect(urls.some((u) => u.includes("/signup"))).toBe(false);
  });

  it("sitemap() degrades safely to static URLs if the database is unavailable or uninitialized", async () => {
    vi.mocked(dbModule.getInitializedDb).mockRejectedValueOnce(new Error("DB offline"));
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls.length).toBeGreaterThanOrEqual(8);
    expect(urls.some((u) => u.endsWith("/mcp"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/llms.txt"))).toBe(true);
  });

  it("robots() exposes sitemap URL, allows public discovery routes, and disallows private app routes", () => {
    const cfg = robots();
    expect(cfg.sitemap).toMatch(/\/sitemap\.xml$/);

    const rule = Array.isArray(cfg.rules) ? cfg.rules[0] : cfg.rules;
    expect(rule).toBeDefined();
    expect(rule!.userAgent).toBe("*");
    expect(rule!.allow).toEqual(
      expect.arrayContaining(["/", "/pricing", "/compare", "/mcp", "/llms.txt"])
    );
    expect(rule!.disallow).toEqual(
      expect.arrayContaining(["/dashboard", "/api", "/signin", "/signup", "/orders"])
    );
  });

  it("GET /llms.txt returns 200 text/plain summarizing 0% fee, Dual Safe Gate, up to 25 published creators, and zero secrets", async () => {
    // Seed 26 extra published creators to verify the 25-creator cap
    for (let i = 1; i <= 26; i++) {
      const ws = await createWorkspaceForUser(db, {
        userId: "u_pub_creator",
        handle: `creator_${String(i).padStart(2, "0")}`,
        displayName: `Creator ${i}`,
      });
      await upsertProduct(db, "u_pub_creator", ws.id, {
        slug: `offer-${i}`,
        kind: "digital",
        title: `Offer ${i}`,
        description: "Published offer",
        priceMinor: 19900,
        currency: "INR",
        status: "published",
      });
    }

    const res = await getLlmsTxt();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");

    const body = await res.text();
    expect(body).toContain("0%");
    expect(body).toContain("Direct UPI");
    expect(body).toContain("Dual Safe Gate");
    expect(body).toContain("/mcp.md");
    expect(body).toContain("/pricing.md");
    expect(body).toContain("/compare.md");
    expect(body).toContain("/mcp");

    const listedStorefrontCount = (body.match(/\/@[a-z0-9_]+/g) ?? []).length;
    expect(listedStorefrontCount).toBeGreaterThan(0);
    expect(listedStorefrontCount).toBeLessThanOrEqual(25);

    // Draft-only creator and private secrets/emails must never appear
    expect(body).not.toContain("draft_only_creator");
    expect(body).not.toContain("ananya.secret@tapflow.test");
    expect(body).not.toContain("draft.secret@tapflow.test");
    expect(body).not.toContain("tf_mcp_");
    expect(body).not.toContain("super_secret_rzp_key_xyz");
    expect(body).not.toContain("tokenHash");
  });

  it("GET /mcp.md, /pricing.md, and /compare.md return 200 text/markdown with structured content", async () => {
    const mcpRes = await getMcpMd();
    expect(mcpRes.status).toBe(200);
    expect(mcpRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const mcpBody = await mcpRes.text();
    expect(mcpBody).toContain("# ");
    expect(mcpBody).toContain("Dual Safe Gate");
    expect(mcpBody).toContain("/api/mcp");
    expect(mcpBody).toContain("mcp_tokens");
    expect(mcpBody).toContain("tapflow_list_workspaces");
    expect(mcpBody).toContain("tapflow_approve_low_risk_proposal");
    expect(mcpBody).toContain("tapflow_shadow_simulate_autodm");

    const pricingRes = await getPricingMd();
    expect(pricingRes.status).toBe(200);
    expect(pricingRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const pricingBody = await pricingRes.text();
    expect(pricingBody).toContain("# ");
    expect(pricingBody).toContain("0%");
    expect(pricingBody).toContain("₹0");
    expect(pricingBody).toContain("₹559");
    expect(pricingBody).toContain("₹699");

    const compareRes = await getCompareMd();
    expect(compareRes.status).toBe(200);
    expect(compareRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    const compareBody = await compareRes.text();
    expect(compareBody).toContain("# ");
    expect(compareBody).toContain("0%");
    expect(compareBody).toContain("WhatsApp");
    expect(compareBody).toContain("Direct UPI");
    expect(compareBody).toContain("SuperProfile");
  });

  it("handleMcpHttpRequest returns sanitized 500 JSON-RPC error with Cache-Control: no-store on internal DB failure", async () => {
    const brokenDb = {
      select: () => {
        throw new Error("Simulated Postgres connection drop: secret_db_uri_leak");
      },
    } as unknown as TapFlowDb;

    const req = new Request("http://localhost:3000/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tf_mcp_simulated_token_123456",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });

    const res = await handleMcpHttpRequest(brokenDb, req);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");

    const payload = (await res.json()) as {
      jsonrpc: string;
      error: { code: number; message: string };
      id: null;
    };
    expect(payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32603, message: "Internal MCP server error" },
      id: null,
    });
    expect(JSON.stringify(payload)).not.toContain("secret_db_uri_leak");
  });

  it("/api/mcp route handlers (GET, POST, DELETE) return sanitized 500 JSON-RPC error with Cache-Control: no-store when getInitializedDb() fails", async () => {
    const handlers = [
      { method: "GET", fn: getApiMcp },
      { method: "POST", fn: postApiMcp },
      { method: "DELETE", fn: deleteApiMcp },
    ] as const;

    for (const { method, fn } of handlers) {
      vi.mocked(dbModule.getInitializedDb).mockRejectedValueOnce(
        new Error("Simulated DB init crash: postgres://user:top_secret_pw@db.internal/tapflow")
      );

      const req = new Request("http://localhost:3000/api/mcp", {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tf_mcp_simulated_token_123456",
        },
        ...(method === "POST"
          ? { body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }
          : {}),
      });

      const res = await fn(req);
      expect(res.status).toBe(500);
      expect(res.headers.get("cache-control")).toBe("no-store");

      const payload = (await res.json()) as {
        jsonrpc: string;
        error: { code: number; message: string };
        id: null;
      };
      expect(payload).toEqual({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP server error" },
        id: null,
      });
      expect(JSON.stringify(payload)).not.toContain("top_secret_pw");
    }
  });
});
