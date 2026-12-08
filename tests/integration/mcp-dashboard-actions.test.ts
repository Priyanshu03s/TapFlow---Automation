import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb, type TapFlowDb } from "@/db";
import { session, user } from "@/db/auth-schema";
import {
  automationFlows,
  changeProposals,
  channelConnections,
  mcpTokens,
  paymentRails,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import * as authModule from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import { clearDevChannelOutbox, getDevChannelOutbox } from "@/modules/channels/adapters";
import { encryptChannelSecrets, hashChannelWebhookSecret } from "@/modules/channels/vault";
import {
  approveProposalAction,
  mintMcpTokenAction,
  rejectProposalAction,
  revokeMcpTokenAction,
  stageWebMcpProposalAction,
  type StageWebMcpProposalInput,
} from "@/modules/mcp/actions";
import { getDashboardAiControlState } from "@/modules/mcp/dashboard-queries";
import { stageChangeProposal } from "@/modules/mcp/proposals";
import { mintMcpToken } from "@/modules/mcp/tokens";
import { upsertProduct } from "@/modules/storefront/service";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";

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

function mockUnauthenticated(mode: "null" | "no_session" = "null") {
  vi.mocked(authModule.getAuth).mockResolvedValue({
    api: {
      getSession: vi.fn().mockResolvedValue(
        mode === "null"
          ? null
          : {
              user: { id: "u_owner", name: "Owner Creator" },
              session: null,
            }
      ),
    },
  } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);
}

function assertCleanErrorMessage(errorMsg: string) {
  expect(errorMsg.length).toBeGreaterThan(0);
  expect(errorMsg).not.toMatch(/\b(SELECT|INSERT|UPDATE|DELETE|FROM|WHERE)\b/i);
  expect(errorMsg).not.toMatch(/change_proposals|mcp_tokens|tokenHash|at\s+\S+\.(ts|js):/i);
}

describe("Milestone 4 Task 3: Dashboard AI Control Plane Actions & RBAC Integration Tests", () => {
  let db: TapFlowDb;
  let wsId: string;
  let otherWsId: string;
  let productId: string;
  let flowId: string;
  const env = loadEnvConfig();

  beforeEach(async () => {
    clearDevChannelOutbox();
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Owner Creator", email: "owner@tapflow.test", emailVerified: true },
      { id: "u_agency", name: "Agency Admin", email: "agency@tapflow.test", emailVerified: true },
      { id: "u_editor", name: "Team Editor", email: "editor@tapflow.test", emailVerified: true },
      { id: "u_analyst", name: "Data Analyst", email: "analyst@tapflow.test", emailVerified: true },
      { id: "u_stranger", name: "Stranger User", email: "stranger@tapflow.test", emailVerified: true },
    ]);

    await db.insert(session).values([
      {
        id: "sess_u_owner",
        token: "tok_owner",
        userId: "u_owner",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_u_agency",
        token: "tok_agency",
        userId: "u_agency",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_u_editor",
        token: "tok_editor",
        userId: "u_editor",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_u_analyst",
        token: "tok_analyst",
        userId: "u_analyst",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ]);

    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "creator-ai-m4",
      displayName: "Creator AI Studio",
      currencyDefault: "INR",
    });
    wsId = ws.id;

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_stranger",
      handle: "other-ai-m4",
      displayName: "Other AI Studio",
      currencyDefault: "USD",
    });
    otherWsId = otherWs.id;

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

    const prod = await upsertProduct(db, "u_owner", wsId, {
      title: "Creator Revenue Kit",
      description: "Initial live kit description",
      kind: "digital",
      priceMinor: 149_900,
      currency: "INR",
      status: "published",
    });
    productId = prod.product.id;

    flowId = "af_ai_test_1";
    await db.insert(automationFlows).values({
      id: flowId,
      workspaceId: wsId,
      name: "AI Guide Flow",
      channelScope: "instagram",
      triggerType: "dm_keyword",
      triggerRulesJson: { keywords: ["kit"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Draft copy" }],
      liveStepsJson: [{ type: "send_reply", text: "Live copy" }],
      status: "live",
    });

    await db.insert(paymentRails).values({
      id: "pr_upi_ai_test",
      workspaceId: wsId,
      railType: "upi_direct",
      label: "Creator UPI",
      publicConfigJson: { upiId: "creator@okaxis", upiName: "Creator AI Studio" },
      encryptedSecrets: "v1.payment_secret_never_leak",
      isDefault: true,
      isLive: true,
    });

    await db.insert(channelConnections).values({
      id: "cc_tg_ai_test",
      workspaceId: wsId,
      channel: "telegram",
      externalAccountId: "tapflow_ops_bot",
      encryptedToken: encryptChannelSecrets(
        {
          accessToken: "998877:TG_ACCESS_SECRET_NEVER_LEAK",
          botSecretToken: "tg_bot_secret_never_leak",
          operatorChatIds: [777001],
        },
        env.encryptionKey
      ),
      webhookSecretHash: hashChannelWebhookSecret("tg_bot_secret_never_leak"),
      status: "connected",
    });

    mockAuthUser("u_owner", "Owner Creator");
  }, 30_000);

  afterEach(() => {
    clearDevChannelOutbox();
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests cleanly across all MCP dashboard server actions", async () => {
    const seededToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Seeded Token",
      scopes: ["mcp:read"],
    });
    const seededProposal = await stageChangeProposal(db, {
      workspaceId: wsId,
      actorType: "webmcp",
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Updated Kit" },
      riskLevel: "low_risk_copy",
    });

    for (const mode of ["null", "no_session"] as const) {
      mockUnauthenticated(mode);

      const mintRes = await mintMcpTokenAction(wsId, {
        label: "Unauth Mint",
        scopes: ["mcp:read"],
      });
      expect(mintRes.ok).toBe(false);
      if (!mintRes.ok) expect(mintRes.error).toMatch(/unauthorized/i);

      const revokeRes = await revokeMcpTokenAction(wsId, seededToken.token.id);
      expect(revokeRes.ok).toBe(false);
      if (!revokeRes.ok) expect(revokeRes.error).toMatch(/unauthorized/i);

      const approveRes = await approveProposalAction(wsId, seededProposal.id);
      expect(approveRes.ok).toBe(false);
      if (!approveRes.ok) expect(approveRes.error).toMatch(/unauthorized/i);

      const rejectRes = await rejectProposalAction(wsId, seededProposal.id);
      expect(rejectRes.ok).toBe(false);
      if (!rejectRes.ok) expect(rejectRes.error).toMatch(/unauthorized/i);

      const stageRes = await stageWebMcpProposalAction(wsId, {
        targetEntity: "product_copy",
        targetId: productId,
        beforeJson: { title: "Creator Revenue Kit" },
        afterJson: { title: "Unauth Edit" },
        riskLevel: "low_risk_copy",
      });
      expect(stageRes.ok).toBe(false);
      if (!stageRes.ok) expect(stageRes.error).toMatch(/unauthorized/i);
    }
  });

  it("restricts analyst to read-only getDashboardAiControlState and blocks all mutating actions", async () => {
    const seededToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Analyst Visible Token",
      scopes: ["mcp:read"],
    });
    const seededProposal = await stageChangeProposal(db, {
      workspaceId: wsId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Proposal For Review" },
      riskLevel: "low_risk_copy",
    });

    const readState = await getDashboardAiControlState(db, "u_analyst", wsId);
    expect(readState.summary.actorRole).toBe("analyst");
    expect(readState.tokens).toHaveLength(1);
    expect(readState.proposals).toHaveLength(1);
    expect(readState.liveProducts).toHaveLength(1);
    expect(readState.flows).toHaveLength(1);

    mockAuthUser("u_analyst", "Data Analyst");

    const stageRes = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Analyst Attempt" },
      riskLevel: "low_risk_copy",
    });
    expect(stageRes.ok).toBe(false);
    if (!stageRes.ok) expect(stageRes.error).toMatch(/forbidden|editor/i);

    const mintRes = await mintMcpTokenAction(wsId, {
      label: "Analyst Mint",
      scopes: ["mcp:read"],
    });
    expect(mintRes.ok).toBe(false);
    if (!mintRes.ok) expect(mintRes.error).toMatch(/forbidden|agency_admin/i);

    const revokeRes = await revokeMcpTokenAction(wsId, seededToken.token.id);
    expect(revokeRes.ok).toBe(false);
    if (!revokeRes.ok) expect(revokeRes.error).toMatch(/forbidden|agency_admin/i);

    const approveRes = await approveProposalAction(wsId, seededProposal.id);
    expect(approveRes.ok).toBe(false);
    if (!approveRes.ok) expect(approveRes.error).toMatch(/forbidden|editor/i);

    const rejectRes = await rejectProposalAction(wsId, seededProposal.id);
    expect(rejectRes.ok).toBe(false);
    if (!rejectRes.ok) expect(rejectRes.error).toMatch(/forbidden|editor/i);
  });

  it("allows editor to stage WebMCP proposals (with optional Telegram alert), approve/reject proposals, and blocks token mint/revoke", async () => {
    mockAuthUser("u_editor", "Team Editor");

    // 1. Editor cannot mint or revoke MCP tokens
    const mintAttempt = await mintMcpTokenAction(wsId, {
      label: "Editor Blocked",
      scopes: ["mcp:read"],
    });
    expect(mintAttempt.ok).toBe(false);
    if (!mintAttempt.ok) expect(mintAttempt.error).toMatch(/forbidden|agency_admin/i);

    const ownerToken = await mintMcpToken(db, "u_owner", wsId, {
      label: "Owner Token",
      scopes: ["mcp:read"],
    });
    const revokeAttempt = await revokeMcpTokenAction(wsId, ownerToken.token.id);
    expect(revokeAttempt.ok).toBe(false);
    if (!revokeAttempt.ok) expect(revokeAttempt.error).toMatch(/forbidden|agency_admin/i);

    // 2. Editor stages WebMCP proposal with notifyTelegram=true -> dispatches Telegram Ops alert
    const staged = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: {
        title: "Creator Revenue Kit",
        description: "Initial live kit description",
      },
      afterJson: {
        title: "Creator Revenue Kit v2",
        description: "Updated live description via WebMCP",
      },
      riskLevel: "low_risk_copy",
      notifyTelegram: true,
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    expect(staged.data.actorType).toBe("webmcp");
    expect(staged.data.status).toBe("pending_approval");

    const outbox = getDevChannelOutbox();
    expect(outbox.some((item) => item.channel === "telegram" && item.recipient === "777001")).toBe(
      true
    );

    // 3. Editor approves staged proposal -> applies edit atomically to live product
    const approved = await approveProposalAction(wsId, staged.data.id);
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      expect(approved.data.status).toBe("applied");
      expect(approved.data.reviewedByUserId).toBe("u_editor");
    }

    const [updatedProduct] = await db
      .select({ title: products.title, description: products.description })
      .from(products)
      .where(eq(products.id, productId));
    expect(updatedProduct?.title).toBe("Creator Revenue Kit v2");
    expect(updatedProduct?.description).toBe("Updated live description via WebMCP");

    // 4. Editor stages storefront theme proposal with notifyTelegram=false and rejects it
    clearDevChannelOutbox();
    const stagedTheme = await stageWebMcpProposalAction(wsId, {
      targetEntity: "storefront_theme",
      targetId: wsId,
      beforeJson: { preset: "studio_paper", layout: "list" },
      afterJson: { preset: "midnight_slate", layout: "bento_pro" },
      riskLevel: "low_risk_copy",
      notifyTelegram: false,
    });
    expect(stagedTheme.ok).toBe(true);
    if (!stagedTheme.ok) return;
    expect(getDevChannelOutbox()).toHaveLength(0);

    const rejected = await rejectProposalAction(wsId, stagedTheme.data.id);
    expect(rejected.ok).toBe(true);
    if (rejected.ok) {
      expect(rejected.data.status).toBe("rejected");
    }

    const [wsAfterReject] = await db
      .select({ themeConfigJson: workspaces.themeConfigJson })
      .from(workspaces)
      .where(eq(workspaces.id, wsId));
    expect(wsAfterReject?.themeConfigJson.preset).toBe("studio_paper");
  });

  it("enforces Owner-only allowLowRiskApprove=true on mintMcpTokenAction while letting agency_admin mint/revoke standard tokens", async () => {
    mockAuthUser("u_agency", "Agency Admin");

    const regularMint = await mintMcpTokenAction(wsId, {
      label: "Agency Read/Draft",
      scopes: ["mcp:read", "mcp:draft", "mcp:propose"],
      allowLowRiskApprove: false,
    });
    expect(regularMint.ok).toBe(true);
    if (!regularMint.ok) return;
    expect(regularMint.data.plaintextToken).toMatch(/^tf_mcp_/);
    expect(regularMint.data.token.allowLowRiskApprove).toBe(false);

    const elevatedAgencyMint = await mintMcpTokenAction(wsId, {
      label: "Agency Elevated Attempt",
      scopes: ["mcp:read", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    expect(elevatedAgencyMint.ok).toBe(false);
    if (!elevatedAgencyMint.ok) {
      expect(elevatedAgencyMint.error).toMatch(/owner/i);
    }

    // Owner succeeds with allowLowRiskApprove: true
    mockAuthUser("u_owner", "Owner Creator");
    const ownerElevatedMint = await mintMcpTokenAction(wsId, {
      label: "Owner Low Risk Approve",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    expect(ownerElevatedMint.ok).toBe(true);
    if (!ownerElevatedMint.ok) return;
    expect(ownerElevatedMint.data.plaintextToken).toMatch(/^tf_mcp_/);
    expect(ownerElevatedMint.data.token.allowLowRiskApprove).toBe(true);

    // Agency admin can revoke tokens idempotently
    mockAuthUser("u_agency", "Agency Admin");
    const firstRevoke = await revokeMcpTokenAction(wsId, ownerElevatedMint.data.token.id);
    expect(firstRevoke.ok).toBe(true);
    if (firstRevoke.ok) {
      expect(firstRevoke.data.revokedAt).not.toBeNull();
    }

    const secondRevoke = await revokeMcpTokenAction(wsId, ownerElevatedMint.data.token.id);
    expect(secondRevoke.ok).toBe(true);
    if (secondRevoke.ok) {
      expect(secondRevoke.data.revokedAt).not.toBeNull();
    }
  });

  it("exposes plaintextToken ONLY in mintMcpTokenAction response and never leaks tokens, hashes, or channel secrets in getDashboardAiControlState", async () => {
    mockAuthUser("u_owner", "Owner Creator");
    const minted = await mintMcpTokenAction(wsId, {
      label: "Claude Desktop Production",
      scopes: ["mcp:read", "mcp:propose"],
    });
    expect(minted.ok).toBe(true);
    if (!minted.ok) return;

    const secretPlaintext = minted.data.plaintextToken;
    expect(secretPlaintext).toMatch(/^tf_mcp_[A-Za-z0-9_-]+$/);

    const [storedRow] = await db
      .select({ tokenHash: mcpTokens.tokenHash })
      .from(mcpTokens)
      .where(eq(mcpTokens.id, minted.data.token.id));
    expect(storedRow?.tokenHash).toBeTruthy();

    const aiState = await getDashboardAiControlState(db, "u_analyst", wsId);
    expect(aiState.tokens).toHaveLength(1);
    const tokenItem = aiState.tokens[0] as unknown as Record<string, unknown>;
    expect(tokenItem.plaintextToken).toBeUndefined();
    expect(tokenItem.tokenHash).toBeUndefined();

    const serialized = JSON.stringify(aiState);
    expect(serialized).not.toContain(secretPlaintext);
    expect(serialized).not.toContain(storedRow!.tokenHash);
    expect(serialized).not.toContain("tokenHash");
    expect(serialized).not.toContain("payment_secret_never_leak");
    expect(serialized).not.toContain("TG_ACCESS_SECRET_NEVER_LEAK");
    expect(serialized).not.toContain("tg_bot_secret_never_leak");
  });

  it("rejects malicious/oversized inputs, unknown keys, and cross-workspace IDOR attempts without SQL or stack trace leakage", async () => {
    mockAuthUser("u_owner", "Owner Creator");

    // 1. Unknown top-level key on stageWebMcpProposalAction
    const unknownTopLevel = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Safe Title" },
      riskLevel: "low_risk_copy",
      extraUnexpectedKey: "inject",
    } as unknown as StageWebMcpProposalInput);
    expect(unknownTopLevel.ok).toBe(false);
    if (!unknownTopLevel.ok) assertCleanErrorMessage(unknownTopLevel.error);

    // 2. Unknown nested key in afterJson (trying to sneak price change into product_copy)
    const unknownNested = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Safe Title", priceMinor: 100 },
      riskLevel: "low_risk_copy",
    });
    expect(unknownNested.ok).toBe(false);
    if (!unknownNested.ok) assertCleanErrorMessage(unknownNested.error);

    // 3. Oversized title (>120 chars) & oversized description (>1000 chars)
    const oversizedTitle = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "A".repeat(121) },
      riskLevel: "low_risk_copy",
    });
    expect(oversizedTitle.ok).toBe(false);
    if (!oversizedTitle.ok) assertCleanErrorMessage(oversizedTitle.error);

    const oversizedDescription = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { description: "Initial live kit description" },
      afterJson: { description: "B".repeat(1001) },
      riskLevel: "low_risk_copy",
    });
    expect(oversizedDescription.ok).toBe(false);
    if (!oversizedDescription.ok) assertCleanErrorMessage(oversizedDescription.error);

    // 4. Oversized targetId (>128 chars) & SQL-injection-like targetId
    const oversizedTargetId = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: "p_" + "x".repeat(500),
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Updated" },
      riskLevel: "low_risk_copy",
    });
    expect(oversizedTargetId.ok).toBe(false);
    if (!oversizedTargetId.ok) assertCleanErrorMessage(oversizedTargetId.error);

    const sqlInjectionTargetId = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: "p_1'; DROP TABLE change_proposals; --",
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Updated" },
      riskLevel: "low_risk_copy",
    });
    expect(sqlInjectionTargetId.ok).toBe(false);
    if (!sqlInjectionTargetId.ok) assertCleanErrorMessage(sqlInjectionTargetId.error);

    // 5. Invalid/oversized mintMcpTokenAction fields
    const oversizedLabel = await mintMcpTokenAction(wsId, {
      label: "L".repeat(81),
      scopes: ["mcp:read"],
    });
    expect(oversizedLabel.ok).toBe(false);
    if (!oversizedLabel.ok) assertCleanErrorMessage(oversizedLabel.error);

    const unknownScope = await mintMcpTokenAction(wsId, {
      label: "Valid Label",
      scopes: ["mcp:superadmin" as unknown as "mcp:read"],
    });
    expect(unknownScope.ok).toBe(false);
    if (!unknownScope.ok) assertCleanErrorMessage(unknownScope.error);

    // 6. Cross-workspace IDOR: owner of otherWsId tries to approve/reject/revoke wsId's records
    const staged = await stageChangeProposal(db, {
      workspaceId: wsId,
      actorType: "webmcp",
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Legit Edit" },
      riskLevel: "low_risk_copy",
    });
    const minted = await mintMcpToken(db, "u_owner", wsId, {
      label: "Workspace 1 Token",
      scopes: ["mcp:read"],
    });

    mockAuthUser("u_stranger", "Stranger User");
    const crossStage = await stageWebMcpProposalAction(wsId, {
      targetEntity: "product_copy",
      targetId: productId,
      beforeJson: { title: "Creator Revenue Kit" },
      afterJson: { title: "Hijack" },
      riskLevel: "low_risk_copy",
    });
    expect(crossStage.ok).toBe(false);
    if (!crossStage.ok) assertCleanErrorMessage(crossStage.error);

    const crossApprove = await approveProposalAction(wsId, staged.id);
    expect(crossApprove.ok).toBe(false);
    if (!crossApprove.ok) assertCleanErrorMessage(crossApprove.error);

    const crossApproveWrongWs = await approveProposalAction(otherWsId, staged.id);
    expect(crossApproveWrongWs.ok).toBe(false);
    if (!crossApproveWrongWs.ok) assertCleanErrorMessage(crossApproveWrongWs.error);

    const crossRevokeWrongWs = await revokeMcpTokenAction(otherWsId, minted.token.id);
    expect(crossRevokeWrongWs.ok).toBe(false);
    if (!crossRevokeWrongWs.ok) assertCleanErrorMessage(crossRevokeWrongWs.error);

    const [stillPending] = await db
      .select({ status: changeProposals.status })
      .from(changeProposals)
      .where(eq(changeProposals.id, staged.id));
    expect(stillPending?.status).toBe("pending_approval");
  });
});
