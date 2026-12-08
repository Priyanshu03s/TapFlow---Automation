import { beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { applyCoreSqlConstraints, createDb, type TapFlowDb } from "@/db";
import { user } from "@/db/auth-schema";
import {
  automationFlows,
  changeProposals,
  mcpTokens,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { hashSha256Hex } from "@/lib/crypto";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { upsertProduct } from "@/modules/storefront/service";
import {
  assertMcpScope,
  hasMcpScope,
  listMcpTokens,
  mintMcpToken,
  revokeMcpToken,
  verifyMcpBearerToken,
} from "@/modules/mcp/tokens";
import {
  approveAndApplyProposal,
  listWorkspaceProposals,
  rejectProposal,
  stageChangeProposal,
} from "@/modules/mcp/proposals";
import type { McpAuthContext } from "@/modules/mcp/types";

describe("Milestone 4 Task 1: MCP Token Vault & Dual Safe Gate ChangeProposal Engine", () => {
  let db: TapFlowDb;
  let workspaceId: string;
  let otherWorkspaceId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Owner Creator", email: "owner@tapflow.test", emailVerified: true },
      { id: "u_agency", name: "Agency Admin", email: "agency@tapflow.test", emailVerified: true },
      { id: "u_editor", name: "Team Editor", email: "editor@tapflow.test", emailVerified: true },
      { id: "u_analyst", name: "Data Analyst", email: "analyst@tapflow.test", emailVerified: true },
      { id: "u_stranger", name: "External User", email: "stranger@tapflow.test", emailVerified: true },
    ]);

    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "creator-m4",
      displayName: "Creator M4 Studio",
      currencyDefault: "INR",
    });
    workspaceId = ws.id;

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_stranger",
      handle: "other-m4",
      displayName: "Other Studio",
      currencyDefault: "INR",
    });
    otherWorkspaceId = otherWs.id;

    await db.insert(workspaceMembers).values([
      {
        id: "wm_agency",
        workspaceId,
        userId: "u_agency",
        role: "agency_admin",
        invitedBy: "u_owner",
      },
      {
        id: "wm_editor",
        workspaceId,
        userId: "u_editor",
        role: "editor",
        invitedBy: "u_owner",
      },
      {
        id: "wm_analyst",
        workspaceId,
        userId: "u_analyst",
        role: "analyst",
        invitedBy: "u_owner",
      },
    ]);
  }, 30_000);

  it("upgrades pre-M4 mcp_tokens tables additively without data loss and hashes SHA-256 hex cleanly", async () => {
    expect(hashSha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );

    const legacyDb = await createDb({ driver: "pglite", memory: true });
    await legacyDb.execute(
      sql`CREATE TABLE ba_user (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false, image text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`
    );
    await legacyDb.execute(
      sql`CREATE TABLE workspaces (id text PRIMARY KEY, owner_user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, handle text NOT NULL, display_name text NOT NULL, bio text NOT NULL DEFAULT '', avatar_url text, theme_config_json jsonb NOT NULL DEFAULT '{"preset":"studio_paper","layout":"list"}'::jsonb, currency_default text NOT NULL DEFAULT 'INR', country_code text NOT NULL DEFAULT 'IN', tax_profile_json jsonb, plan_tier text NOT NULL DEFAULT 'free', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`
    );
    await legacyDb.execute(
      sql`CREATE TABLE mcp_tokens (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, scopes_json jsonb NOT NULL DEFAULT '[]'::jsonb, label text NOT NULL, revoked_at timestamp, created_at timestamp NOT NULL DEFAULT now())`
    );
    await legacyDb.execute(
      sql`INSERT INTO ba_user (id, name, email) VALUES ('u_leg', 'Leg', 'leg@tapflow.test')`
    );
    await legacyDb.execute(
      sql`INSERT INTO workspaces (id, owner_user_id, handle, display_name) VALUES ('ws_leg', 'u_leg', 'leg-studio', 'Leg Studio')`
    );
    await legacyDb.execute(
      sql`INSERT INTO mcp_tokens (id, workspace_id, token_hash, scopes_json, label) VALUES ('mcpt_leg', 'ws_leg', 'deadbeef', '["mcp:read"]'::jsonb, 'Legacy Token')`
    );

    await applyCoreSqlConstraints(legacyDb);

    const [upgradedRow] = await legacyDb
      .select({
        id: mcpTokens.id,
        label: mcpTokens.label,
        mintedByUserId: mcpTokens.mintedByUserId,
        allowLowRiskApprove: mcpTokens.allowLowRiskApprove,
      })
      .from(mcpTokens)
      .where(eq(mcpTokens.id, "mcpt_leg"));

    expect(upgradedRow).toEqual({
      id: "mcpt_leg",
      label: "Legacy Token",
      mintedByUserId: null,
      allowLowRiskApprove: false,
    });

    const idxRes = await legacyDb.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE tablename IN ('mcp_tokens', 'change_proposals')`
    );
    const idxNames = idxRes.rows.map((r) => r.indexname);
    expect(idxNames).toContain("mcp_tokens_ws_idx");
    expect(idxNames).toContain("change_proposals_ws_status_idx");
  });

  it("enforces token minting RBAC, once-only plaintext secret handling, verification, and revocation", async () => {
    await expect(
      mintMcpToken(db, "u_editor", workspaceId, {
        label: "Editor Token",
        scopes: ["mcp:read"],
      })
    ).rejects.toThrow(/forbidden/i);

    await expect(
      mintMcpToken(db, "u_analyst", workspaceId, {
        label: "Analyst Token",
        scopes: ["mcp:read"],
      })
    ).rejects.toThrow(/forbidden/i);

    await expect(
      mintMcpToken(db, "u_agency", workspaceId, {
        label: "Agency OptIn Attempt",
        scopes: ["mcp:read", "agency:approvals:write"],
        allowLowRiskApprove: true,
      })
    ).rejects.toThrow(/owner/i);

    const agencyMinted = await mintMcpToken(db, "u_agency", workspaceId, {
      label: "Agency Read/Draft Token",
      scopes: ["mcp:read", "mcp:draft", "mcp:read"],
    });
    expect(agencyMinted.plaintextToken).toMatch(/^tf_mcp_[A-Za-z0-9_-]{24,}$/);
    expect(agencyMinted.token.allowLowRiskApprove).toBe(false);
    expect(agencyMinted.token.mintedByUserId).toBe("u_agency");
    expect(agencyMinted.token.scopes).toEqual(["mcp:read", "mcp:draft"]);

    const ownerMinted = await mintMcpToken(db, "u_owner", workspaceId, {
      label: "Owner Auto-Approve Copy Token",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    expect(ownerMinted.plaintextToken).toMatch(/^tf_mcp_/);
    expect(ownerMinted.token.allowLowRiskApprove).toBe(true);
    expect(ownerMinted.token.mintedByUserId).toBe("u_owner");

    const [storedRow] = await db
      .select({ id: mcpTokens.id, tokenHash: mcpTokens.tokenHash })
      .from(mcpTokens)
      .where(eq(mcpTokens.id, ownerMinted.token.id));
    expect(storedRow?.tokenHash).toBe(hashSha256Hex(ownerMinted.plaintextToken));
    expect(storedRow?.tokenHash).not.toBe(ownerMinted.plaintextToken);

    const listed = await listMcpTokens(db, "u_owner", workspaceId);
    expect(listed).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(ownerMinted.plaintextToken);
    expect(JSON.stringify(listed)).not.toContain(agencyMinted.plaintextToken);
    expect(JSON.stringify(listed)).not.toContain(storedRow!.tokenHash);
    expect(Object.hasOwn(listed[0]!, "tokenHash")).toBe(false);
    expect(Object.hasOwn(listed[0]!, "plaintextToken")).toBe(false);

    await expect(listMcpTokens(db, "u_stranger", workspaceId)).rejects.toThrow(/forbidden/i);

    const authCtx = await verifyMcpBearerToken(db, ownerMinted.plaintextToken);
    expect(authCtx).toEqual({
      tokenId: ownerMinted.token.id,
      workspaceId,
      label: "Owner Auto-Approve Copy Token",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      mintedByUserId: "u_owner",
      mintedByRole: "owner",
      allowLowRiskApprove: true,
    });

    expect(hasMcpScope(authCtx!, "agency:approvals:write")).toBe(true);
    expect(hasMcpScope(authCtx!, "agency:reports:read")).toBe(false);
    expect(() => assertMcpScope(authCtx!, "agency:approvals:write")).not.toThrow();
    expect(() => assertMcpScope(authCtx!, "agency:reports:read")).toThrow(/missing required/i);

    expect(await verifyMcpBearerToken(db, "")).toBeNull();
    expect(await verifyMcpBearerToken(db, "invalid_prefix_123")).toBeNull();
    expect(await verifyMcpBearerToken(db, "tf_mcp_does_not_exist")).toBeNull();

    await expect(
      revokeMcpToken(db, "u_editor", workspaceId, ownerMinted.token.id)
    ).rejects.toThrow(/forbidden/i);

    await expect(
      revokeMcpToken(db, "u_owner", otherWorkspaceId, ownerMinted.token.id)
    ).rejects.toThrow(/forbidden|not found/i);

    const revoked = await revokeMcpToken(db, "u_agency", workspaceId, agencyMinted.token.id);
    expect(revoked.revokedAt).toBeInstanceOf(Date);
    expect(await verifyMcpBearerToken(db, agencyMinted.plaintextToken)).toBeNull();
  });

  it("enforces runtime demotion & membership removal guard in verifyMcpBearerToken", async () => {
    const ownerMinted = await mintMcpToken(db, "u_owner", workspaceId, {
      label: "Owner Opt-In",
      scopes: ["mcp:read", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });

    // Demote owner -> agency_admin: keeps membership valid but strips allowLowRiskApprove
    await db
      .update(workspaceMembers)
      .set({ role: "agency_admin" })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, "u_owner")
        )
      );

    const demotedToAgency = await verifyMcpBearerToken(db, ownerMinted.plaintextToken);
    expect(demotedToAgency).not.toBeNull();
    expect(demotedToAgency?.mintedByRole).toBe("agency_admin");
    expect(demotedToAgency?.allowLowRiskApprove).toBe(false);

    // Demote further -> editor: fails closed null
    await db
      .update(workspaceMembers)
      .set({ role: "editor" })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, "u_owner")
        )
      );
    expect(await verifyMcpBearerToken(db, ownerMinted.plaintextToken)).toBeNull();

    // Remove membership completely -> fails closed null
    await db
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, "u_owner")
        )
      );
    expect(await verifyMcpBearerToken(db, ownerMinted.plaintextToken)).toBeNull();
  });

  it("enforces Dual Safe Gate: remote_mcp approves only low_risk_copy with owner opt-in, while human & telegram_ops approve all entities", async () => {
    const { product } = await upsertProduct(db, "u_owner", workspaceId, {
      title: "Creator Playbook",
      description: "Initial guide description",
      kind: "digital",
      priceMinor: 99900,
      currency: "INR",
      status: "published",
    });

    await db.insert(automationFlows).values({
      id: "af_test_1",
      workspaceId,
      name: "Course DM",
      channelScope: "instagram",
      triggerType: "dm_keyword",
      triggerRulesJson: { keywords: ["guide"], fuzzyHinglish: true },
      draftStepsJson: [{ type: "send_reply", text: "Here is your link!" }],
      liveStepsJson: null,
      status: "draft",
    });

    const optInMint = await mintMcpToken(db, "u_owner", workspaceId, {
      label: "Remote Low-Risk Approver",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: true,
    });
    const noOptInMint = await mintMcpToken(db, "u_owner", workspaceId, {
      label: "No Opt-In Approver",
      scopes: ["mcp:read", "mcp:propose", "agency:approvals:write"],
      allowLowRiskApprove: false,
    });
    const noScopeMint = await mintMcpToken(db, "u_owner", workspaceId, {
      label: "Missing Approval Scope",
      scopes: ["mcp:read", "mcp:propose"],
      allowLowRiskApprove: true,
    });

    const optInAuth = (await verifyMcpBearerToken(db, optInMint.plaintextToken))!;
    const noOptInAuth = (await verifyMcpBearerToken(db, noOptInMint.plaintextToken))!;
    const noScopeAuth = (await verifyMcpBearerToken(db, noScopeMint.plaintextToken))!;

    // 1. low_risk_copy on product_copy
    const copyProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: product.id,
      beforeJson: { title: "Creator Playbook", description: "Initial guide description" },
      afterJson: { title: "Creator Playbook v2", description: "Sharper conversion copy" },
      riskLevel: "low_risk_copy",
    });
    expect(copyProposal.status).toBe("pending_approval");

    // Fails closed without optIn or without scope
    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: copyProposal.id,
        actor: { kind: "remote_mcp", auth: noOptInAuth },
      })
    ).rejects.toThrow(/allowLowRiskApprove/i);

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: copyProposal.id,
        actor: { kind: "remote_mcp", auth: noScopeAuth },
      })
    ).rejects.toThrow(/agency:approvals:write/i);

    // Succeeds with optIn + scope + live owner role
    const appliedCopy = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId: copyProposal.id,
      actor: { kind: "remote_mcp", auth: optInAuth },
    });
    expect(appliedCopy.status).toBe("applied");
    expect(appliedCopy.reviewedByUserId).toBe("u_owner");

    const [updatedProduct] = await db
      .select({ title: products.title, description: products.description })
      .from(products)
      .where(eq(products.id, product.id));
    expect(updatedProduct).toEqual({
      title: "Creator Playbook v2",
      description: "Sharper conversion copy",
    });

    // 2. low_risk_copy on storefront_theme
    const themeProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "webmcp",
      targetEntity: "storefront_theme",
      targetId: workspaceId,
      beforeJson: { preset: "studio_paper", layout: "list", bio: "" },
      afterJson: { preset: "midnight_slate", layout: "bento_pro", bio: "Launch faster with TapFlow" },
      riskLevel: "low_risk_copy",
    });
    const appliedTheme = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId: themeProposal.id,
      actor: { kind: "remote_mcp", auth: optInAuth },
    });
    expect(appliedTheme.status).toBe("applied");

    const [updatedWs] = await db
      .select({ bio: workspaces.bio, themeConfigJson: workspaces.themeConfigJson })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    expect(updatedWs?.bio).toBe("Launch faster with TapFlow");
    expect(updatedWs?.themeConfigJson).toEqual({ preset: "midnight_slate", layout: "bento_pro" });

    // 3. live_catalog (product_price) CANNOT be approved remotely even with owner opt-in
    const priceProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_price",
      targetId: product.id,
      beforeJson: { priceMinor: 99900 },
      afterJson: { priceMinor: 149900 },
      riskLevel: "live_catalog",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: priceProposal.id,
        actor: { kind: "remote_mcp", auth: optInAuth },
      })
    ).rejects.toThrow(/human/i);

    // Analyst cannot approve on dashboard
    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: priceProposal.id,
        actor: { kind: "human_dashboard", userId: "u_analyst" },
      })
    ).rejects.toThrow(/forbidden/i);

    // Human dashboard editor CAN approve live_catalog
    const appliedPrice = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId: priceProposal.id,
      actor: { kind: "human_dashboard", userId: "u_editor" },
    });
    expect(appliedPrice.status).toBe("applied");
    expect(appliedPrice.reviewedByUserId).toBe("u_editor");

    const [repriced] = await db
      .select({ priceMinor: products.priceMinor })
      .from(products)
      .where(eq(products.id, product.id));
    expect(repriced?.priceMinor).toBe(149900);

    // 4. live_flow_publish CANNOT be approved remotely, CAN be approved via telegram_ops
    const flowProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "automation_flow_publish",
      targetId: "af_test_1",
      beforeJson: { status: "draft", liveStepsJson: null },
      afterJson: { status: "live" },
      riskLevel: "live_flow_publish",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: flowProposal.id,
        actor: { kind: "remote_mcp", auth: optInAuth },
      })
    ).rejects.toThrow(/human/i);

    const appliedFlow = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId: flowProposal.id,
      actor: { kind: "telegram_ops", operatorUserId: 900123 },
    });
    expect(appliedFlow.status).toBe("applied");
    expect(appliedFlow.reviewedByUserId).toBe("tg_op:900123");

    const [publishedFlow] = await db
      .select({ status: automationFlows.status, liveStepsJson: automationFlows.liveStepsJson })
      .from(automationFlows)
      .where(eq(automationFlows.id, "af_test_1"));
    expect(publishedFlow?.status).toBe("live");
    expect(publishedFlow?.liveStepsJson).toEqual([
      { type: "send_reply", text: "Here is your link!" },
    ]);

    // 5. billing_sensitive CANNOT be approved remotely even with owner opt-in + pro plan
    await db
      .update(workspaces)
      .set({ planTier: "pro" })
      .where(eq(workspaces.id, workspaceId));

    const billingProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_price",
      targetId: product.id,
      beforeJson: { taxRateBps: 0 },
      afterJson: { taxRateBps: 1800 },
      riskLevel: "billing_sensitive",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: billingProposal.id,
        actor: { kind: "remote_mcp", auth: optInAuth },
      })
    ).rejects.toThrow(/human/i);

    const appliedBilling = await approveAndApplyProposal(db, {
      workspaceId,
      proposalId: billingProposal.id,
      actor: { kind: "human_dashboard", userId: "u_owner" },
    });
    expect(appliedBilling.status).toBe("applied");

    // 6. Stale authCtx in memory STILL fails closed if owner was demoted after verifyMcpBearerToken
    const secondCopyProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: product.id,
      beforeJson: { title: "Creator Playbook v2" },
      afterJson: { title: "Creator Playbook v3" },
      riskLevel: "low_risk_copy",
    });

    await db
      .update(workspaceMembers)
      .set({ role: "agency_admin" })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, "u_owner")
        )
      );

    // Pass previously verified stale optInAuth!
    const staleCtx: McpAuthContext = { ...optInAuth };
    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: secondCopyProposal.id,
        actor: { kind: "remote_mcp", auth: staleCtx },
      })
    ).rejects.toThrow(/owner/i);

    // Pagination & rejection
    const rejected = await rejectProposal(db, {
      workspaceId,
      proposalId: secondCopyProposal.id,
      actorUserId: "u_editor",
    });
    expect(rejected.status).toBe("rejected");

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: secondCopyProposal.id,
        actor: { kind: "human_dashboard", userId: "u_editor" },
      })
    ).rejects.toThrow(/rejected/i);

    const page1 = await listWorkspaceProposals(db, workspaceId, { limit: 2, offset: 0 });
    expect(page1.total).toBe(6);
    expect(page1.items).toHaveLength(2);
    expect(page1.nextOffset).toBe(2);

    const appliedOnly = await listWorkspaceProposals(db, workspaceId, { status: "applied" });
    expect(appliedOnly.total).toBe(5);
    expect(appliedOnly.items).toHaveLength(5);
    expect(appliedOnly.nextOffset).toBeUndefined();
  });

  it("blocks TOCTOU stale overwrites, concurrent double-apply, mass assignment, and entity/risk mismatches", async () => {
    const { product } = await upsertProduct(db, "u_owner", workspaceId, {
      title: "Original Title",
      description: "Original Description",
      kind: "digital",
      priceMinor: 49900,
      currency: "INR",
      status: "published",
    });

    const { product: otherProduct } = await upsertProduct(db, "u_stranger", otherWorkspaceId, {
      title: "Other Product",
      kind: "digital",
      priceMinor: 29900,
      currency: "INR",
      status: "published",
    });

    // Strict schema / mass-assignment rejection
    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "remote_mcp",
        targetEntity: "product_copy",
        targetId: product.id,
        beforeJson: { title: "Original Title" },
        afterJson: { title: "Hacked", workspaceId: otherWorkspaceId, priceMinor: 0 },
        riskLevel: "low_risk_copy",
      })
    ).rejects.toThrow(/invalid|unrecognized/i);

    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "remote_mcp",
        targetEntity: "product_price",
        targetId: product.id,
        beforeJson: { priceMinor: 49900 },
        afterJson: { priceMinor: "free" as unknown as number },
        riskLevel: "live_catalog",
      })
    ).rejects.toThrow(/invalid/i);

    // Risk level consistency checks
    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "remote_mcp",
        targetEntity: "product_price",
        targetId: product.id,
        beforeJson: { priceMinor: 49900 },
        afterJson: { priceMinor: 100 },
        riskLevel: "low_risk_copy",
      })
    ).rejects.toThrow(/riskLevel|product_price/i);

    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "remote_mcp",
        targetEntity: "automation_flow_publish",
        targetId: "af_nonexistent",
        beforeJson: { status: "draft" },
        afterJson: { status: "live" },
        riskLevel: "low_risk_copy",
      })
    ).rejects.toThrow(/riskLevel|automation_flow_publish/i);

    // Cross-workspace targetId rejection
    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "remote_mcp",
        targetEntity: "product_copy",
        targetId: otherProduct.id,
        beforeJson: { title: "Other Product" },
        afterJson: { title: "Cross-Workspace Tamper" },
        riskLevel: "low_risk_copy",
      })
    ).rejects.toThrow(/not found/i);

    // Missing key in beforeJson for field modified in afterJson must reject cleanly
    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "webmcp",
        targetEntity: "storefront_theme",
        targetId: workspaceId,
        beforeJson: { preset: "studio_paper" },
        afterJson: { hideBrandBadge: true },
        riskLevel: "billing_sensitive",
      })
    ).rejects.toThrow(/beforeJson/i);

    // hideBrandBadge cannot be low_risk_copy
    await expect(
      stageChangeProposal(db, {
        workspaceId,
        actorType: "webmcp",
        targetEntity: "storefront_theme",
        targetId: workspaceId,
        beforeJson: { hideBrandBadge: false },
        afterJson: { hideBrandBadge: true },
        riskLevel: "low_risk_copy",
      })
    ).rejects.toThrow(/riskLevel|hideBrandBadge/i);

    // Plan-tier white-label gate on storefront_theme (free plan rejects approveAndApplyProposal)
    const badgeProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "webmcp",
      targetEntity: "storefront_theme",
      targetId: workspaceId,
      beforeJson: { hideBrandBadge: false },
      afterJson: { hideBrandBadge: true },
      riskLevel: "billing_sensitive",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: badgeProposal.id,
        actor: { kind: "human_dashboard", userId: "u_owner" },
      })
    ).rejects.toThrow(/Pro and Agency/i);
  });

  it("rejects stale TOCTOU proposal when product was edited concurrently and prevents double-apply races", async () => {
    const { product } = await upsertProduct(db, "u_owner", workspaceId, {
      title: "V1 Offer",
      description: "V1 Desc",
      kind: "digital",
      priceMinor: 79900,
      currency: "INR",
      status: "published",
    });

    const staleProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: product.id,
      beforeJson: { title: "V1 Offer" },
      afterJson: { title: "AI Proposed V2" },
      riskLevel: "low_risk_copy",
    });

    // Human edits title before proposal is approved!
    await upsertProduct(db, "u_owner", workspaceId, {
      id: product.id,
      title: "Human Edited V1.5",
      description: "V1 Desc",
      kind: "digital",
      priceMinor: 79900,
      currency: "INR",
      status: "published",
    });

    await expect(
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: staleProposal.id,
        actor: { kind: "human_dashboard", userId: "u_owner" },
      })
    ).rejects.toThrow(/stale|modified|mismatch/i);

    // Newer human edit MUST remain intact, and proposal MUST remain pending_approval (not applied)
    const [afterConflictProduct] = await db
      .select({ title: products.title })
      .from(products)
      .where(eq(products.id, product.id));
    expect(afterConflictProduct?.title).toBe("Human Edited V1.5");

    const [stillPending] = await db
      .select({ status: changeProposals.status })
      .from(changeProposals)
      .where(eq(changeProposals.id, staleProposal.id));
    expect(stillPending?.status).toBe("pending_approval");

    // Fresh proposal + concurrent Promise.all race: only 1 succeeds
    const freshProposal = await stageChangeProposal(db, {
      workspaceId,
      actorType: "remote_mcp",
      targetEntity: "product_copy",
      targetId: product.id,
      beforeJson: { title: "Human Edited V1.5" },
      afterJson: { title: "Concurrent Winner Title" },
      riskLevel: "low_risk_copy",
    });

    const results = await Promise.allSettled([
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: freshProposal.id,
        actor: { kind: "human_dashboard", userId: "u_owner" },
      }),
      approveAndApplyProposal(db, {
        workspaceId,
        proposalId: freshProposal.id,
        actor: { kind: "human_dashboard", userId: "u_editor" },
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});
