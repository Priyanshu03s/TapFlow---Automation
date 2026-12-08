import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { session, user } from "@/db/auth-schema";
import {
  bookings,
  entitlements,
  ledgerSplits,
  orders,
  paymentRails,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import * as authModule from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { createCheckoutOrder, submitUpiProof } from "@/modules/commerce/checkout";
import {
  approveUpiOrderAction,
  refundOrderAction,
  savePaymentRailAction,
  saveWorkspaceTaxProfileAction,
} from "@/modules/commerce/actions";
import {
  getDashboardAnalyticsState,
  getDashboardOrdersList,
  getDashboardPaymentsState,
} from "@/modules/commerce/dashboard-queries";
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

describe("Task 7: Commerce Actions, Offer Extensions & Dashboard Queries", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Owner Creator", email: "owner@example.com", emailVerified: true },
      { id: "u_admin", name: "Agency Admin", email: "admin@example.com", emailVerified: true },
      { id: "u_editor", name: "Team Editor", email: "editor@example.com", emailVerified: true },
      { id: "u_analyst", name: "Team Analyst", email: "analyst@example.com", emailVerified: true },
      { id: "u_stranger", name: "Stranger User", email: "stranger@example.com", emailVerified: true },
    ]);

    await db.insert(session).values([
      {
        id: "sess_u_owner",
        token: "tok_owner",
        userId: "u_owner",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: "sess_u_admin",
        token: "tok_admin",
        userId: "u_admin",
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
      handle: "commerce-studio",
      displayName: "Commerce Studio",
    });
    wsId = ws.id;

    await db.insert(workspaceMembers).values([
      {
        id: "wm_admin",
        workspaceId: wsId,
        userId: "u_admin",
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

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_stranger",
      handle: "other-studio",
      displayName: "Other Studio",
    });
    otherWsId = otherWs.id;

    mockAuthUser("u_owner", "Owner Creator");
  }, 20_000);

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("extends upsertProduct with GST, bump, PWYW, Geo-PPP, split rules, and share bonus while keeping defaults backwards-compatible", async () => {
    const bumpRes = await upsertProduct(db, "u_owner", wsId, {
      title: "Macro Cheat Sheet",
      description: "Quick PDF",
      kind: "digital",
      priceMinor: 20000,
      currency: "INR",
      status: "published",
    });
    expect(bumpRes.product.taxRateBps).toBe(0);
    expect(bumpRes.product.bumpProductId).toBeNull();
    expect(bumpRes.product.bumpDiscountBps).toBe(0);
    expect(bumpRes.product.pwywMinMinor).toBeNull();
    expect(bumpRes.product.geoPppUsdMinor).toBeNull();
    expect(bumpRes.product.splitRulesJson).toEqual([]);

    const mainRes = await upsertProduct(db, "u_owner", wsId, {
      title: "Pro Coaching System",
      description: "Full plan",
      kind: "digital",
      priceMinor: 100000,
      currency: "INR",
      status: "published",
      taxRateBps: 1800,
      bumpProductId: bumpRes.product.id,
      bumpDiscountBps: 5000,
      pwywMinMinor: 50000,
      geoPppUsdMinor: 1500,
      splitRulesJson: [{ label: "Co-Creator Maya", role: "co_creator", shareBps: 2500 }],
      fulfillmentJson: {
        bonusTitle: "Bonus Tracker",
        shareThreshold: 2,
        targetUrl: "https://example.com/bonus",
      },
    });

    expect(mainRes.product.taxRateBps).toBe(1800);
    expect(mainRes.product.bumpProductId).toBe(bumpRes.product.id);
    expect(mainRes.product.bumpDiscountBps).toBe(5000);
    expect(mainRes.product.pwywMinMinor).toBe(50000);
    expect(mainRes.product.geoPppUsdMinor).toBe(1500);
    expect(mainRes.product.splitRulesJson).toEqual([
      { label: "Co-Creator Maya", role: "co_creator", shareBps: 2500 },
    ]);
    expect(mainRes.product.fulfillmentJson).toEqual({
      bonusTitle: "Bonus Tracker",
      shareThreshold: 2,
      targetUrl: "https://example.com/bonus",
    });

    // Reject self-referential bump
    await expect(
      upsertProduct(db, "u_owner", wsId, {
        id: mainRes.product.id,
        title: "Pro Coaching System",
        kind: "digital",
        priceMinor: 100000,
        currency: "INR",
        status: "published",
        bumpProductId: mainRes.product.id,
      })
    ).rejects.toThrow(/itself/i);

    // Reject cross-workspace bump
    const foreignProd = await upsertProduct(db, "u_stranger", otherWsId, {
      title: "Foreign Product",
      kind: "digital",
      priceMinor: 10000,
      currency: "INR",
      status: "published",
    });
    await expect(
      upsertProduct(db, "u_owner", wsId, {
        title: "Cross-WS Bump",
        kind: "digital",
        priceMinor: 50000,
        currency: "INR",
        status: "published",
        bumpProductId: foreignProd.product.id,
      })
    ).rejects.toThrow(/not found in this workspace/i);

    // Reject split > 10000 bps
    await expect(
      upsertProduct(db, "u_owner", wsId, {
        title: "Invalid Splits",
        kind: "digital",
        priceMinor: 50000,
        currency: "INR",
        status: "published",
        splitRulesJson: [
          { label: "A", role: "co_creator", shareBps: 6000 },
          { label: "B", role: "affiliate", shareBps: 5000 },
        ],
      })
    ).rejects.toThrow(/100%|10000/i);
  });

  it("enforces agency_admin RBAC on savePaymentRailAction & saveWorkspaceTaxProfileAction, encrypts secrets, and never leaks secrets", async () => {
    // Analyst & Editor are blocked
    mockAuthUser("u_analyst", "Team Analyst");
    const analystRailRes = await savePaymentRailAction(wsId, {
      railType: "upi_direct",
      upiId: "creator@okaxis",
      upiName: "Commerce Studio",
      isDefault: true,
      isLive: true,
    });
    expect(analystRailRes.ok).toBe(false);
    if (!analystRailRes.ok) expect(analystRailRes.error).toMatch(/forbidden/i);

    mockAuthUser("u_editor", "Team Editor");
    const editorRailRes = await savePaymentRailAction(wsId, {
      railType: "upi_direct",
      upiId: "creator@okaxis",
      upiName: "Commerce Studio",
      isDefault: true,
      isLive: true,
    });
    expect(editorRailRes.ok).toBe(false);
    if (!editorRailRes.ok) expect(editorRailRes.error).toMatch(/forbidden/i);

    const editorTaxRes = await saveWorkspaceTaxProfileAction(wsId, {
      legalName: "Commerce Studio LLP",
      gstin: "29ABCDE1234F1Z5",
      stateCode: "ka",
    });
    expect(editorTaxRes.ok).toBe(false);
    if (!editorTaxRes.ok) expect(editorTaxRes.error).toMatch(/forbidden/i);

    // Agency admin CAN save Direct UPI, BYO Gateway (encrypted), and Tax Profile
    mockAuthUser("u_admin", "Agency Admin");
    const upiRes = await savePaymentRailAction(wsId, {
      railType: "upi_direct",
      upiId: "commerce@okicici",
      upiName: "Commerce Studio",
      isDefault: true,
      isLive: true,
    });
    expect(upiRes.ok).toBe(true);
    if (upiRes.ok) {
      expect(upiRes.data.railType).toBe("upi_direct");
      expect(upiRes.data.hasSecret).toBe(false);
      expect(upiRes.data.publicConfigJson.upiId).toBe("commerce@okicici");
    }

    const rawSecret = "rzp_live_secret_super_sensitive_999";
    const webhookSecret = "whsec_live_webhook_secret_123";
    const rzpRes = await savePaymentRailAction(wsId, {
      railType: "razorpay_byo",
      label: "Razorpay Live",
      keyId: "rzp_live_public_abc",
      secret: rawSecret,
      webhookSecret,
      isDefault: false,
      isLive: true,
    });
    expect(rzpRes.ok).toBe(true);
    if (rzpRes.ok) {
      expect(rzpRes.data.hasSecret).toBe(true);
      expect(JSON.stringify(rzpRes.data)).not.toContain(rawSecret);
      expect(JSON.stringify(rzpRes.data)).not.toContain(webhookSecret);
      expect("encryptedSecrets" in rzpRes.data).toBe(false);
    }

    // Verify encrypted at rest in DB
    const [dbRzp] = await db
      .select()
      .from(paymentRails)
      .where(eq(paymentRails.workspaceId, wsId))
      .then((rows) => rows.filter((r) => r.railType === "razorpay_byo"));
    expect(dbRzp?.encryptedSecrets).toBeTruthy();
    expect(dbRzp?.encryptedSecrets).not.toContain(rawSecret);
    const decrypted = decryptSecret(dbRzp!.encryptedSecrets!, loadEnvConfig().encryptionKey);
    expect(decrypted).toContain(webhookSecret);
    expect(decrypted).toContain(rawSecret);

    // Tax profile validation & save
    const badGstinRes = await saveWorkspaceTaxProfileAction(wsId, {
      legalName: "Commerce Studio LLP",
      gstin: "BADGSTIN",
      stateCode: "KA",
    });
    expect(badGstinRes.ok).toBe(false);

    const taxRes = await saveWorkspaceTaxProfileAction(wsId, {
      legalName: "Commerce Studio LLP",
      gstin: "29abcde1234f1z5",
      stateCode: "ka",
    });
    expect(taxRes.ok).toBe(true);
    if (taxRes.ok) {
      expect(taxRes.data.taxProfileJson).toEqual({
        legalName: "Commerce Studio LLP",
        gstin: "29ABCDE1234F1Z5",
        stateCode: "KA",
      });
    }

    // Analyst query helper returns masked rails + tax profile without secrets
    const payState = await getDashboardPaymentsState(db, "u_analyst", wsId);
    expect(payState.workspace.taxProfileJson?.stateCode).toBe("KA");
    expect(payState.rails).toHaveLength(2);
    const serializedPayState = JSON.stringify(payState);
    expect(serializedPayState).not.toContain(rawSecret);
    expect(serializedPayState).not.toContain(webhookSecret);
    expect(serializedPayState).not.toContain("encryptedSecrets");

    // Stranger query is blocked
    await expect(getDashboardPaymentsState(db, "u_stranger", wsId)).rejects.toThrow(/forbidden/i);
  });

  it("approves UPI orders for editor+ (issuing invoice & splits) and refunds/revokes orders for agency_admin+", async () => {
    // Configure UPI + Tax Profile as owner
    mockAuthUser("u_owner", "Owner Creator");
    await savePaymentRailAction(wsId, {
      railType: "upi_direct",
      upiId: "studio@okaxis",
      upiName: "Commerce Studio",
      isDefault: true,
      isLive: true,
    });
    await saveWorkspaceTaxProfileAction(wsId, {
      legalName: "Commerce Studio LLP",
      gstin: "29ABCDE1234F1Z5",
      stateCode: "KA",
    });

    const bump = await upsertProduct(db, "u_owner", wsId, {
      title: "Quick Guide",
      kind: "digital",
      priceMinor: 20000,
      currency: "INR",
      status: "published",
      fulfillmentJson: { fileKey: "guide.pdf" },
    });
    const bookingOffer = await upsertProduct(db, "u_owner", wsId, {
      title: "1:1 Strategy Call",
      kind: "booking_1on1",
      priceMinor: 100000,
      currency: "INR",
      status: "published",
      taxRateBps: 1800,
      bumpProductId: bump.product.id,
      bumpDiscountBps: 5000,
      splitRulesJson: [{ label: "Partner Arjun", role: "co_creator", shareBps: 2000 }],
    });

    const checkout = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: bookingOffer.product.id,
      buyerEmail: "buyer@example.com",
      railType: "upi_direct",
      includeBump: true,
      buyerStateCode: "KA",
      bookingStartsAt: new Date("2026-12-20T10:00:00.000Z"),
      bookingDurationMinutes: 30,
    });

    await submitUpiProof(db, {
      orderId: checkout.order.id,
      buyerEmail: "buyer@example.com",
      utrReference: "431987654321",
    });

    // Analyst CANNOT approve UPI order
    mockAuthUser("u_analyst", "Team Analyst");
    const analystApprove = await approveUpiOrderAction(wsId, checkout.order.id);
    expect(analystApprove.ok).toBe(false);
    if (!analystApprove.ok) expect(analystApprove.error).toMatch(/forbidden/i);

    // Editor CAN approve UPI order
    mockAuthUser("u_editor", "Team Editor");
    const approveRes = await approveUpiOrderAction(wsId, checkout.order.id);
    expect(approveRes.ok).toBe(true);
    if (approveRes.ok) {
      expect(approveRes.data.order.status).toBe("paid");
      expect(approveRes.data.invoiceNumber).toMatch(/^TF-\d{4}-0001$/);
      expect(approveRes.data.splits).toHaveLength(2);
      const sumSplitMinor = approveRes.data.splits.reduce(
        (acc, s) => acc + s.recipientShareMinor,
        0
      );
      expect(sumSplitMinor).toBe(
        approveRes.data.order.grossMinor - approveRes.data.order.taxMinor
      );
    }

    // Orders list query shows the paid order and splits
    const ordersList = await getDashboardOrdersList(db, "u_analyst", wsId, 50);
    expect(ordersList.orders).toHaveLength(1);
    expect(ordersList.orders[0]?.status).toBe("paid");
    expect(ordersList.orders[0]?.splits).toHaveLength(2);

    // Analytics before refund shows 1 paid order
    const analyticsBefore = await getDashboardAnalyticsState(db, "u_analyst", wsId, 30);
    expect(analyticsBefore.paidOrdersCount).toBe(1);
    expect(analyticsBefore.paidRevenueMinor).toBe(checkout.order.grossMinor);

    // Editor CANNOT refund; agency_admin CAN refund
    mockAuthUser("u_editor", "Team Editor");
    const editorRefund = await refundOrderAction(wsId, checkout.order.id);
    expect(editorRefund.ok).toBe(false);
    if (!editorRefund.ok) expect(editorRefund.error).toMatch(/forbidden/i);

    mockAuthUser("u_admin", "Agency Admin");
    const refundRes = await refundOrderAction(wsId, checkout.order.id);
    expect(refundRes.ok).toBe(true);
    if (refundRes.ok) {
      expect(refundRes.data.order.status).toBe("refunded");
    }

    // Verify entitlements revoked, bookings cancelled, splits reversed
    const entRows = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.orderId, checkout.order.id));
    expect(entRows.length).toBeGreaterThanOrEqual(1);
    expect(entRows.every((e) => e.revokedAt !== null)).toBe(true);

    const bookingRows = await db
      .select()
      .from(bookings)
      .where(eq(bookings.orderId, checkout.order.id));
    expect(bookingRows[0]?.status).toBe("cancelled");

    const splitRows = await db
      .select()
      .from(ledgerSplits)
      .where(eq(ledgerSplits.orderId, checkout.order.id));
    expect(splitRows.every((s) => s.settlementStatus === "reversed")).toBe(true);

    // Refunded order is excluded from closed-window analytics
    const analyticsAfter = await getDashboardAnalyticsState(db, "u_analyst", wsId, 30);
    expect(analyticsAfter.paidOrdersCount).toBe(0);
    expect(analyticsAfter.paidRevenueMinor).toBe(0);

    // Cross-workspace isolation check
    const crossApprove = await approveUpiOrderAction(otherWsId, checkout.order.id);
    expect(crossApprove.ok).toBe(false);
  });

  it("preserves existing secretKey or webhookSecret when rotating only one BYO gateway secret", async () => {
    mockAuthUser("u_owner", "Owner Creator");

    // 1. Initial save of razorpay_byo with both secret and webhookSecret
    const initialRes = await savePaymentRailAction(wsId, {
      railType: "razorpay_byo",
      label: "Razorpay Vault",
      keyId: "rzp_live_vault_1",
      secret: "rzp_secret_v1",
      webhookSecret: "whsec_v1",
      isDefault: true,
      isLive: true,
    });
    expect(initialRes.ok).toBe(true);
    if (initialRes.ok) {
      expect(initialRes.data.hasSecret).toBe(true);
      expect(JSON.stringify(initialRes.data)).not.toContain("rzp_secret_v1");
      expect(JSON.stringify(initialRes.data)).not.toContain("whsec_v1");
    }

    const encKey = loadEnvConfig().encryptionKey;
    const readDecryptedGateway = async () => {
      const [row] = await db
        .select({ encryptedSecrets: paymentRails.encryptedSecrets })
        .from(paymentRails)
        .where(eq(paymentRails.workspaceId, wsId))
        .then((rows) => rows.filter((r) => r.encryptedSecrets !== null));
      expect(row?.encryptedSecrets).toBeTruthy();
      return JSON.parse(decryptSecret(row!.encryptedSecrets!, encKey)) as Record<string, string>;
    };

    expect(await readDecryptedGateway()).toEqual({
      secretKey: "rzp_secret_v1",
      webhookSecret: "whsec_v1",
    });

    // 2. Subsequent update passing ONLY a new secret (webhookSecret blank) preserves original webhookSecret
    const rotateApiKeyRes = await savePaymentRailAction(wsId, {
      railType: "razorpay_byo",
      keyId: "rzp_live_vault_1",
      secret: "rzp_secret_v2",
      webhookSecret: "",
      isDefault: true,
      isLive: true,
    });
    expect(rotateApiKeyRes.ok).toBe(true);
    if (rotateApiKeyRes.ok) {
      expect(rotateApiKeyRes.data.hasSecret).toBe(true);
      expect(JSON.stringify(rotateApiKeyRes.data)).not.toContain("rzp_secret_v2");
      expect(JSON.stringify(rotateApiKeyRes.data)).not.toContain("whsec_v1");
    }
    expect(await readDecryptedGateway()).toEqual({
      secretKey: "rzp_secret_v2",
      webhookSecret: "whsec_v1",
    });

    // 3. Subsequent update passing ONLY a new webhookSecret preserves updated secretKey
    const rotateWebhookRes = await savePaymentRailAction(wsId, {
      railType: "razorpay_byo",
      keyId: "rzp_live_vault_1",
      webhookSecret: "whsec_v2",
      isDefault: true,
      isLive: true,
    });
    expect(rotateWebhookRes.ok).toBe(true);
    if (rotateWebhookRes.ok) {
      expect(rotateWebhookRes.data.hasSecret).toBe(true);
      expect(JSON.stringify(rotateWebhookRes.data)).not.toContain("rzp_secret_v2");
      expect(JSON.stringify(rotateWebhookRes.data)).not.toContain("whsec_v2");
    }
    expect(await readDecryptedGateway()).toEqual({
      secretKey: "rzp_secret_v2",
      webhookSecret: "whsec_v2",
    });
  });

  it("masks unexpected internal DB errors in commerce server actions", async () => {
    const failingDb = {
      select: () => {
        throw new Error('ECONNREFUSED postgres://secret@internal:5432/db');
      },
    } as unknown as Awaited<ReturnType<typeof createDb>>;
    vi.mocked(dbModule.getInitializedDb).mockResolvedValueOnce(failingDb);

    const res = await saveWorkspaceTaxProfileAction(wsId, {
      legalName: "Test",
      stateCode: "KA",
    });
    expect(res).toEqual({
      ok: false,
      error: "Something went wrong. Please try again.",
    });
  });
});
