import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { session, user } from "@/db/auth-schema";
import { channelConnections, mcpTokens, paymentRails, workspaceMembers } from "@/db/schema";
import {
  createStarterWorkspace,
  exportWorkspaceJson,
  generateStarterStore,
  getDashboardStudioState,
  reorderProduct,
  switchActiveWorkspace,
  toggleProductStatus,
  updateStorefrontTheme,
  upsertProduct,
} from "@/modules/storefront/service";

describe("Storefront Service & RBAC Actions", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Rohan Sharma", email: "rohan@example.com", emailVerified: true },
      { id: "u_agency", name: "Maya Agency", email: "maya@example.com", emailVerified: true },
      { id: "u_analyst", name: "Priya Analyst", email: "priya@example.com", emailVerified: true },
      { id: "u_stranger", name: "Stranger User", email: "stranger@example.com", emailVerified: true },
    ]);

    await db.insert(session).values([
      {
        id: "sess_owner",
        token: "tok_owner",
        userId: "u_owner",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_agency",
        token: "tok_agency",
        userId: "u_agency",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ]);
  }, 20_000);

  it("creates starter workspace with explicit handle or fallback slug from creator name and updates session activeWorkspaceId", async () => {
    const first = await createStarterWorkspace(db, "u_owner", {
      handle: "@rohan-fit",
      displayName: "Rohan Sharma",
      sessionId: "sess_owner",
    });

    expect(first.workspace.handle).toBe("rohan-fit");
    expect(first.workspace.displayName).toBe("Rohan Sharma");

    const [ownerSession] = await db
      .select({ activeWorkspaceId: session.activeWorkspaceId })
      .from(session)
      .where(eq(session.id, "sess_owner"));
    expect(ownerSession?.activeWorkspaceId).toBe(first.workspace.id);

    const fallback = await createStarterWorkspace(db, "u_agency", {
      handle: "   ",
      displayName: "Maya Agency!",
      sessionId: "sess_agency",
    });
    expect(fallback.workspace.handle).toMatch(/^maya-agency/);

    await expect(
      createStarterWorkspace(db, "u_owner", {
        handle: "pricing",
        displayName: "Reserved Check",
      })
    ).rejects.toThrow(/reserved|invalid/i);
  });

  it("generates and idempotently upserts starter store offers and updates theme/products/reordering", async () => {
    const { workspace } = await createStarterWorkspace(db, "u_owner", {
      handle: "rohan",
      displayName: "Rohan",
      sessionId: "sess_owner",
    });

    const firstGen = await generateStarterStore(db, "u_owner", workspace.id, {
      niche: "fitness",
    });
    expect(firstGen.products).toHaveLength(3);
    expect(firstGen.products.every((p) => p.status === "published")).toBe(true);
    expect(firstGen.workspace.themeConfigJson.preset).toBe("studio_paper");
    expect(firstGen.starterFlow.keyword).toBe("PLAN");

    // Re-running Prompt-to-Store for the same niche must upsert cleanly without duplicate-slug errors.
    const secondGen = await generateStarterStore(db, "u_owner", workspace.id, {
      niche: "fitness",
    });
    expect(secondGen.products).toHaveLength(3);

    const custom = await upsertProduct(db, "u_owner", workspace.id, {
      title: "Custom Diet Call",
      description: "Private check-in",
      kind: "booking_1on1",
      priceMinor: 99900,
      currency: "INR",
      status: "draft",
    });
    expect(custom.product.status).toBe("draft");
    expect(custom.product.priceMinor).toBe(99900);

    const published = await toggleProductStatus(
      db,
      "u_owner",
      workspace.id,
      custom.product.id,
      "published"
    );
    expect(published.product.status).toBe("published");

    const reordered = await reorderProduct(db, "u_owner", workspace.id, custom.product.id, "up");
    expect(reordered.products[2]?.id).toBe(custom.product.id);

    const themed = await updateStorefrontTheme(db, "u_owner", workspace.id, {
      preset: "midnight_slate",
      layout: "bento_pro",
      bio: "Strength systems and direct coaching.",
    });
    expect(themed.workspace.themeConfigJson).toEqual({
      preset: "midnight_slate",
      layout: "bento_pro",
    });
    expect(themed.workspace.bio).toBe("Strength systems and direct coaching.");
  });

  it("supports agency multi-workspace switching and resolves dashboard state immediately", async () => {
    const wsOwner = await createStarterWorkspace(db, "u_owner", {
      handle: "creator-alpha",
      displayName: "Creator Alpha",
    });
    const wsAgency = await createStarterWorkspace(db, "u_agency", {
      handle: "agency-home",
      displayName: "Agency Home",
      sessionId: "sess_agency",
    });

    await db.insert(workspaceMembers).values({
      id: "wm_agency_alpha",
      workspaceId: wsOwner.workspace.id,
      userId: "u_agency",
      role: "agency_admin",
      invitedBy: "u_owner",
    });

    const switched = await switchActiveWorkspace(
      db,
      "u_agency",
      "sess_agency",
      wsOwner.workspace.id
    );
    expect(switched.workspaceId).toBe(wsOwner.workspace.id);
    expect(switched.role).toBe("agency_admin");

    const [agencySession] = await db
      .select({ activeWorkspaceId: session.activeWorkspaceId })
      .from(session)
      .where(eq(session.id, "sess_agency"));
    expect(agencySession?.activeWorkspaceId).toBe(wsOwner.workspace.id);

    const state = await getDashboardStudioState(
      db,
      "u_agency",
      agencySession?.activeWorkspaceId
    );
    expect(state.workspaces).toHaveLength(2);
    expect(state.activeWorkspace?.id).toBe(wsOwner.workspace.id);
    expect(state.activeRole).toBe("agency_admin");

    await expect(
      switchActiveWorkspace(db, "u_stranger", "sess_agency", wsAgency.workspace.id)
    ).rejects.toThrow(/forbidden/i);
  });

  it("enforces analyst/stranger RBAC boundaries and exports strictly non-secret workspace JSON", async () => {
    const { workspace } = await createStarterWorkspace(db, "u_owner", {
      handle: "vault-creator",
      displayName: "Vault Creator",
    });

    await db.insert(workspaceMembers).values({
      id: "wm_analyst",
      workspaceId: workspace.id,
      userId: "u_analyst",
      role: "analyst",
      invitedBy: "u_owner",
    });

    await generateStarterStore(db, "u_owner", workspace.id, { niche: "tech" });

    // Seed secret rows across tables to verify JSON export never leaks secrets.
    await db.insert(paymentRails).values({
      id: "pr_secret",
      workspaceId: workspace.id,
      railType: "razorpay_byo",
      label: "Primary Razorpay",
      publicConfigJson: { keyId: "rzp_live_public" },
      encryptedSecrets: "SECRET_RAZORPAY_KEY",
    });
    await db.insert(channelConnections).values({
      id: "cc_secret",
      workspaceId: workspace.id,
      channel: "whatsapp",
      externalAccountId: "wa_123",
      encryptedToken: "SECRET_WA_TOKEN",
      webhookSecretHash: "SECRET_WEBHOOK_HASH",
    });
    await db.insert(mcpTokens).values({
      id: "mcp_secret",
      workspaceId: workspace.id,
      tokenHash: "SECRET_MCP_HASH",
      label: "Claude Token",
    });

    // Analyst cannot mutate storefront or products.
    await expect(
      generateStarterStore(db, "u_analyst", workspace.id, { niche: "finance" })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      upsertProduct(db, "u_analyst", workspace.id, {
        title: "Blocked",
        description: "No edit permission",
        kind: "digital",
        priceMinor: 1000,
        currency: "INR",
        status: "draft",
      })
    ).rejects.toThrow(/forbidden/i);
    await expect(
      updateStorefrontTheme(db, "u_analyst", workspace.id, { preset: "minimal_mono" })
    ).rejects.toThrow(/forbidden/i);

    // Analyst CAN export non-secret workspace JSON; stranger CANNOT.
    const exported = await exportWorkspaceJson(db, "u_analyst", workspace.id);
    expect(exported.workspace.handle).toBe("vault-creator");
    expect(exported.products).toHaveLength(3);
    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain("SECRET_RAZORPAY_KEY");
    expect(serialized).not.toContain("SECRET_WA_TOKEN");
    expect(serialized).not.toContain("SECRET_WEBHOOK_HASH");
    expect(serialized).not.toContain("SECRET_MCP_HASH");

    await expect(exportWorkspaceJson(db, "u_stranger", workspace.id)).rejects.toThrow(/forbidden/i);
  });
});
