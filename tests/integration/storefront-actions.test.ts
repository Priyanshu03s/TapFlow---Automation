import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import * as authModule from "@/lib/auth";
import { session, user } from "@/db/auth-schema";
import {
  channelConnections,
  mcpTokens,
  paymentRails,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import {
  createStarterWorkspaceAction,
  exportWorkspaceJsonAction,
} from "@/modules/storefront/actions";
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

  it("blocks Free tier from hiding TapFlow attribution while letting Pro white-label and preserve hideBrandBadge", async () => {
    const { workspace } = await createStarterWorkspace(db, "u_owner", {
      handle: "brand-guard",
      displayName: "Brand Guard",
    });

    await expect(
      updateStorefrontTheme(db, "u_owner", workspace.id, {
        hideBrandBadge: true,
      })
    ).rejects.toThrow(/pro and agency/i);

    await db
      .update(workspaces)
      .set({ planTier: "pro" })
      .where(eq(workspaces.id, workspace.id));

    const whiteLabeled = await updateStorefrontTheme(db, "u_owner", workspace.id, {
      hideBrandBadge: true,
    });
    expect(whiteLabeled.workspace.themeConfigJson).toEqual({
      preset: "studio_paper",
      layout: "list",
      hideBrandBadge: true,
    });

    const themeSwitched = await updateStorefrontTheme(db, "u_owner", workspace.id, {
      preset: "sandstone_warm",
    });
    expect(themeSwitched.workspace.themeConfigJson).toEqual({
      preset: "sandstone_warm",
      layout: "list",
      hideBrandBadge: true,
    });
  });

  it("assigns non-colliding sortOrder values when generateStarterStore runs after existing custom products", async () => {
    const { workspace } = await createStarterWorkspace(db, "u_owner", {
      handle: "existing-custom",
      displayName: "Existing Custom",
    });

    await upsertProduct(db, "u_owner", workspace.id, {
      title: "Custom Offer One",
      description: "First",
      kind: "digital",
      priceMinor: 49900,
      currency: "INR",
      status: "published",
    });
    await upsertProduct(db, "u_owner", workspace.id, {
      title: "Custom Offer Two",
      description: "Second",
      kind: "digital",
      priceMinor: 79900,
      currency: "INR",
      status: "published",
    });

    const gen = await generateStarterStore(db, "u_owner", workspace.id, { niche: "fitness" });
    expect(gen.products).toHaveLength(5);
    expect(gen.products.map((p) => p.sortOrder)).toEqual([0, 1, 2, 3, 4]);
    expect(gen.products.slice(0, 2).map((p) => p.title)).toEqual([
      "Custom Offer One",
      "Custom Offer Two",
    ]);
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

  it("maps 23505 unique handle race violations and enforces the 5 free-plan owned workspace cap while keeping agency memberships unlimited", async () => {
    await createStarterWorkspace(db, "u_owner", {
      handle: "race-handle",
      displayName: "First Owner",
    });

    // Direct createWorkspaceForUser bypasses pre-check and hits Postgres 23505 on workspaces_handle_lower_idx.
    await expect(
      createWorkspaceForUser(db, {
        userId: "u_agency",
        handle: "RACE-HANDLE",
        displayName: "Second Owner",
      })
    ).rejects.toThrow("That handle is already taken — please choose another.");

    // Seed 6 other-owner workspaces and grant u_agency agency_admin memberships on all 6.
    for (let i = 1; i <= 6; i++) {
      const clientWs = await createWorkspaceForUser(db, {
        userId: i <= 5 ? "u_stranger" : "u_analyst",
        handle: `client-ws-${i}`,
        displayName: `Client ${i}`,
      });
      await db.insert(workspaceMembers).values({
        id: `wm_agency_cap_${i}`,
        workspaceId: clientWs.id,
        userId: "u_agency",
        role: "agency_admin",
        invitedBy: clientWs.id,
      });
    }

    // Despite having 6 agency memberships, u_agency can still own up to 5 free workspaces.
    for (let i = 1; i <= 5; i++) {
      const created = await createStarterWorkspace(db, "u_agency", {
        handle: `agency-own-${i}`,
        displayName: `Agency Own ${i}`,
      });
      expect(created.workspace.handle).toBe(`agency-own-${i}`);
    }

    // The 6th owned free workspace hits the cap of 5.
    await expect(
      createStarterWorkspace(db, "u_agency", {
        handle: "agency-own-6",
        displayName: "Agency Own 6",
      })
    ).rejects.toThrow(/workspace limit reached/i);
  });
});

describe("Server Action Error Masking & Friendly Errors (actions.ts)", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Rohan Sharma", email: "rohan@example.com", emailVerified: true },
      { id: "u_other", name: "Other User", email: "other@example.com", emailVerified: true },
    ]);
    await db.insert(session).values({
      id: "sess_owner",
      token: "tok_owner",
      userId: "u_owner",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);
    vi.mocked(authModule.getAuth).mockResolvedValue({
      api: {
        getSession: vi.fn().mockResolvedValue({
          user: { id: "u_owner", name: "Rohan Sharma" },
          session: { id: "sess_owner" },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof authModule.getAuth>>);
  }, 20_000);

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns friendly UserFacingError / ZodError messages and masks unexpected internal DB errors", async () => {
    const first = await createStarterWorkspaceAction({
      handle: "rohan-live",
      displayName: "Rohan Live",
    });
    expect(first.ok).toBe(true);

    // Duplicate handle via Server Action returns friendly message.
    const dupRes = await createStarterWorkspaceAction({
      handle: "rohan-live",
      displayName: "Duplicate Rohan",
    });
    expect(dupRes).toEqual({
      ok: false,
      error: "That handle is already taken — please choose another.",
    });

    // > 5 owned workspace cap through Server Action returns friendly cap message.
    for (let i = 2; i <= 5; i++) {
      const created = await createStarterWorkspaceAction({
        handle: `rohan-ws-${i}`,
        displayName: `Rohan ${i}`,
      });
      expect(created.ok).toBe(true);
    }
    const overCapRes = await createStarterWorkspaceAction({
      handle: "rohan-ws-6",
      displayName: "Rohan 6",
    });
    expect(overCapRes.ok).toBe(false);
    if (!overCapRes.ok) {
      expect(overCapRes.error).toMatch(/workspace limit reached/i);
    }

    // Zod validation error surfaces clean Zod issue message.
    const zodRes = await createStarterWorkspaceAction({
      handle: "a".repeat(80),
      displayName: "Too Long",
    });
    expect(zodRes.ok).toBe(false);
    if (!zodRes.ok) {
      expect(zodRes.error).toContain("64");
    }

    // Unexpected internal DB error must NEVER leak raw connection/SQL details.
    const failingDb = {
      select: () => {
        throw new Error('ECONNREFUSED postgres://admin:supersecret@db.internal:5432/prod relation "workspaces"');
      },
    } as unknown as Awaited<ReturnType<typeof createDb>>;
    vi.mocked(dbModule.getInitializedDb).mockResolvedValueOnce(failingDb);

    const maskedRes = await exportWorkspaceJsonAction("ws_any");
    expect(maskedRes).toEqual({
      ok: false,
      error: "Something went wrong. Please try again.",
    });
  });
});
