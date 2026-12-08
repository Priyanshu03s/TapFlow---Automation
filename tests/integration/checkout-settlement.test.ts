import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import {
  analyticsEvents,
  attributionTouches,
  bookings,
  dmJobs,
  entitlements,
  ledgerSplits,
  orders,
  paymentRails,
  products,
  workspaces,
} from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { clearDevEmailOutbox, getDevEmailOutbox } from "@/modules/email";
import { createStorageAdapter } from "@/modules/storage";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import {
  createCheckoutOrder,
  settleOrderAsPaid,
  submitUpiProof,
} from "@/modules/commerce/checkout";
import { POST as postCheckoutRoute } from "@/app/api/checkout/route";
import { POST as postUpiProofRoute } from "@/app/api/checkout/upi-proof/route";
import { POST as postPaymentWebhookRoute } from "@/app/api/webhooks/payments/[rail]/[workspaceId]/route";
import { GET as getEntitlementRoute } from "@/app/api/entitlements/[token]/route";

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

describe("Task 4: Atomic Checkout Settlement, UPI Proof, Split Ledger & API Routes", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;
  let mainProdId: string;
  let bumpProdId: string;
  let bookingProdId: string;
  const tempDirs: string[] = [];
  const origUploadDir = process.env.UPLOAD_DIR;
  const origNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    clearDevEmailOutbox();
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_1", name: "Ananya", email: "ananya@example.com", emailVerified: true },
      { id: "u_2", name: "Vikram", email: "vikram@example.com", emailVerified: true },
    ]);

    const ws = await createWorkspaceForUser(db, {
      userId: "u_1",
      handle: "ananya",
      displayName: "Ananya Studio",
    });
    wsId = ws.id;

    await db
      .update(workspaces)
      .set({
        taxProfileJson: {
          gstin: "06AABCA1234F1Z5",
          stateCode: "HR",
          legalName: "Ananya Studio LLP",
        },
      })
      .where(eq(workspaces.id, wsId));

    const otherWs = await createWorkspaceForUser(db, {
      userId: "u_2",
      handle: "vikram",
      displayName: "Vikram Hub",
    });
    otherWsId = otherWs.id;

    bumpProdId = "prod_bump";
    mainProdId = "prod_main";
    bookingProdId = "prod_booking";

    await db.insert(products).values([
      {
        id: bumpProdId,
        workspaceId: wsId,
        slug: "bump-kit",
        kind: "digital",
        title: "Macro Sheet",
        priceMinor: 20000,
        currency: "INR",
        geoPppUsdMinor: 400,
        status: "published",
      },
      {
        id: mainProdId,
        workspaceId: wsId,
        slug: "strength-plan",
        kind: "digital",
        title: "Strength Plan",
        priceMinor: 100000,
        currency: "INR",
        geoPppUsdMinor: 1900,
        taxRateBps: 1800,
        bumpProductId: bumpProdId,
        bumpDiscountBps: 5000,
        splitRulesJson: [
          { label: "Co-Host", role: "co_creator", shareBps: 3000 },
          { label: "Affiliate", role: "affiliate", shareBps: 1000 },
        ],
        fulfillmentJson: { fileKey: `${wsId}/strength-plan.txt` },
        status: "published",
      },
      {
        id: bookingProdId,
        workspaceId: wsId,
        slug: "coaching-call",
        kind: "booking_1on1",
        title: "1:1 Form Audit",
        priceMinor: 149900,
        currency: "INR",
        taxRateBps: 1800,
        status: "published",
      },
      {
        id: "prod_draft",
        workspaceId: wsId,
        slug: "draft-only",
        kind: "digital",
        title: "Unpublished Guide",
        priceMinor: 50000,
        currency: "INR",
        status: "draft",
      },
    ]);

    const env = loadEnvConfig();
    await db.insert(paymentRails).values([
      {
        id: "rail_upi_1",
        workspaceId: wsId,
        railType: "upi_direct",
        label: "Direct UPI",
        publicConfigJson: { upiId: "ananya@okhdfc", upiName: "Ananya Fit" },
        isDefault: true,
        isLive: true,
      },
      {
        id: "rail_rzp_1",
        workspaceId: wsId,
        railType: "razorpay_byo",
        label: "Razorpay BYO",
        publicConfigJson: { keyId: "rzp_test_123" },
        encryptedSecrets: encryptSecret(
          JSON.stringify({ keySecret: "rzp_key_sec", webhookSecret: "whsec_rzp_test_secret" }),
          env.encryptionKey
        ),
        isDefault: false,
        isLive: true,
      },
    ]);
  }, 20_000);

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    if (origUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = origUploadDir;
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("ignores client amounts, validates UPI UTR, settles idempotently with sequential GST invoice & integer-exact splits, and cancels abandoned-cart jobs", async () => {
    await db.insert(attributionTouches).values({
      id: "attr_1",
      workspaceId: wsId,
      signedToken: "tf_attr_valid_token",
      sourceChannel: "whatsapp",
      postOrKeywordRef: "STRENGTH",
    });

    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "Buyer@Example.com",
      railType: "upi_direct",
      includeBump: true,
      buyerStateCode: " hr ",
      attributionToken: "tf_attr_valid_token",
    });

    // Server computes 100000 main + 10000 bumped (50% off 20000) = 110000
    expect(init.order.grossMinor).toBe(110000);
    expect(init.order.bumpMinor).toBe(10000);
    expect(init.order.bumpProductId).toBe(bumpProdId);
    expect(init.order.buyerStateCode).toBe("HR");
    expect(init.order.attributionId).toBe("attr_1");
    expect(init.order.taxBreakdownJson?.cgstMinor).toBeGreaterThan(0);
    expect(init.order.taxBreakdownJson?.sgstMinor).toBeGreaterThan(0);
    expect(init.order.taxBreakdownJson?.igstMinor).toBe(0);
    expect(init.paymentInit.mode).toBe("upi_qr");
    expect(init.paymentInit.upiUri).toContain("pa=ananya%40okhdfc");
    expect(init.paymentInit.upiUri).toContain("am=1100.00");
    expect(init.paymentInit.upiQrSvg).toContain("<svg");

    await expect(
      submitUpiProof(db, { orderId: init.order.id, utrReference: "short" })
    ).rejects.toThrow(UserFacingError);

    await expect(
      submitUpiProof(db, {
        orderId: init.order.id,
        utrReference: "431987654321",
        buyerEmail: "wrong@example.com",
      })
    ).rejects.toThrow(UserFacingError);

    const proofed = await submitUpiProof(db, {
      orderId: init.order.id,
      utrReference: "431987654321",
      buyerEmail: "buyer@example.com",
    });
    expect(proofed.status).toBe("awaiting_proof");

    // Reject mismatched expected amount BEFORE claiming
    await expect(
      settleOrderAsPaid(db, {
        orderId: init.order.id,
        gatewayRef: "UTR-431987654321",
        expectedAmountMinor: 1000,
      })
    ).rejects.toThrow(/mismatch/i);

    const settled1 = await settleOrderAsPaid(db, {
      orderId: init.order.id,
      gatewayRef: "UTR-431987654321",
      expectedAmountMinor: 110000,
    });
    const settled2 = await settleOrderAsPaid(db, {
      orderId: init.order.id,
      gatewayRef: "UTR-431987654321",
      expectedAmountMinor: 110000,
    });

    expect(settled1.alreadyPaid).toBe(false);
    expect(settled1.invoiceNumber).toMatch(/^TF-\d{4}-0001$/);
    expect(settled1.order.shareCode).toMatch(/^sh_/);
    expect(settled2.alreadyPaid).toBe(true);
    expect(settled2.invoiceNumber).toBe(settled1.invoiceNumber);

    // Exact integer split sum === grossMinor - taxMinor
    const netMinor = settled1.order.grossMinor - settled1.order.taxMinor;
    expect(settled1.splits.reduce((s, r) => s + r.recipientShareMinor, 0)).toBe(netMinor);
    expect(settled1.splits.reduce((s, r) => s + r.shareBps, 0)).toBe(10_000);
    expect(settled1.splits.find((s) => s.recipientRole === "owner")?.shareBps).toBe(6000);

    // Main + bump entitlements issued
    expect(settled1.entitlements).toHaveLength(2);
    expect(settled1.entitlements.every((e) => /^[0-9a-f]{64}$/.test(e.accessTokenHash))).toBe(true);

    // Abandoned-cart job cancelled
    const jobs = await db.select({ status: dmJobs.status }).from(dmJobs).where(eq(dmJobs.workspaceId, wsId));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.status).toBe("cancelled");

    // Attribution touch convertedOrderId linked
    const [touch] = await db
      .select({ convertedOrderId: attributionTouches.convertedOrderId })
      .from(attributionTouches)
      .where(eq(attributionTouches.id, "attr_1"));
    expect(touch?.convertedOrderId).toBe(init.order.id);

    // Analytics events logged
    const events = await db
      .select({ eventName: analyticsEvents.eventName })
      .from(analyticsEvents)
      .where(eq(analyticsEvents.orderId, init.order.id));
    expect(events.map((e) => e.eventName)).toEqual([
      "checkout_started",
      "checkout_payment_completed",
    ]);

    // Exactly 1 receipt email dispatched
    const outbox = getDevEmailOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.idempotencyKey).toBe(`order-receipt/${init.order.id}`);

    // Second order gets sequential TF-YYYY-0002 invoice
    const secondInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "buyer2@example.com",
      railType: "sandbox_test",
    });
    const secondSettled = await settleOrderAsPaid(db, {
      orderId: secondInit.order.id,
      gatewayRef: "SBX-2",
    });
    expect(secondSettled.invoiceNumber).toMatch(/^TF-\d{4}-0002$/);
  });

  it("reconciles odd-paisa remainders to creator owner so splits always sum exactly to grossMinor - taxMinor", async () => {
    await db.insert(products).values({
      id: "prod_odd",
      workspaceId: wsId,
      slug: "odd-paisa",
      kind: "digital",
      title: "Odd Paisa Offer",
      priceMinor: 10001,
      currency: "INR",
      taxRateBps: 0,
      splitRulesJson: [
        { label: "Co-Creator A", role: "co_creator", shareBps: 3333 },
        { label: "Affiliate B", role: "affiliate", shareBps: 3333 },
      ],
      status: "published",
    });

    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_odd",
      buyerEmail: "odd@example.com",
      railType: "sandbox_test",
    });
    const settled = await settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "SBX-ODD" });

    // Math.floor(10001 * 3333 / 10000) = 3333 each; remainder 3335 goes to owner
    expect(settled.splits.find((s) => s.recipientLabel === "Co-Creator A")?.recipientShareMinor).toBe(3333);
    expect(settled.splits.find((s) => s.recipientLabel === "Affiliate B")?.recipientShareMinor).toBe(3333);
    expect(settled.splits.find((s) => s.recipientRole === "owner")?.recipientShareMinor).toBe(3335);
    expect(settled.splits.reduce((s, r) => s + r.recipientShareMinor, 0)).toBe(10001);
  });

  it("prevents slot double-booking on booking_1on1 and confirms booking upon settlement", async () => {
    const slotStart = new Date("2026-12-20T10:00:00Z");

    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: bookingProdId,
      buyerEmail: "slot1@example.com",
      railType: "sandbox_test",
      bookingStartsAt: slotStart,
      bookingDurationMinutes: 45,
    });

    await expect(
      createCheckoutOrder(db, {
        workspaceId: wsId,
        productId: bookingProdId,
        buyerEmail: "slot2@example.com",
        railType: "sandbox_test",
        bookingStartsAt: slotStart,
      })
    ).rejects.toThrow("This time slot is already reserved.");

    // Ensure failed slot lock left zero orphan orders
    const allOrders = await db.select({ id: orders.id }).from(orders).where(eq(orders.workspaceId, wsId));
    expect(allOrders).toHaveLength(1);

    await settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "SBX-BOOK" });
    const [confirmedBooking] = await db
      .select({ status: bookings.status, endsAt: bookings.endsAt })
      .from(bookings)
      .where(eq(bookings.orderId, init.order.id));
    expect(confirmedBooking?.status).toBe("confirmed");
    expect(confirmedBooking?.endsAt.getTime() - slotStart.getTime()).toBe(45 * 60_000);
  });

  it("blocks draft offers, cross-workspace attribution tokens, unconfigured rails, and production sandbox without active rail", async () => {
    await expect(
      createCheckoutOrder(db, {
        workspaceId: wsId,
        productId: "prod_draft",
        buyerEmail: "buyer@example.com",
        railType: "sandbox_test",
      })
    ).rejects.toThrow(UserFacingError);

    await expect(
      createCheckoutOrder(db, {
        workspaceId: otherWsId,
        productId: mainProdId,
        buyerEmail: "buyer@example.com",
        railType: "sandbox_test",
      })
    ).rejects.toThrow(UserFacingError);

    await expect(
      createCheckoutOrder(db, {
        workspaceId: wsId,
        productId: mainProdId,
        buyerEmail: "buyer@example.com",
        railType: "stripe_byo",
      })
    ).rejects.toThrow(UserFacingError);

    // Cross-workspace attribution token is ignored cleanly (attributionId = null)
    await db.insert(attributionTouches).values({
      id: "attr_other",
      workspaceId: otherWsId,
      signedToken: "tf_attr_other_ws",
      sourceChannel: "instagram",
    });
    const orderWithForeignAttr = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "buyer@example.com",
      railType: "sandbox_test",
      attributionToken: "tf_attr_other_ws",
    });
    expect(orderWithForeignAttr.order.attributionId).toBeNull();

    // Production disables sandbox_test unless an active sandbox_test rail row is configured
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_SECRET", "prod_auth_secret_at_least_32_characters_long");
    vi.stubEnv("APP_ENCRYPTION_KEY", "prod_enc_key_at_least_32_characters_long_xx");
    await expect(
      createCheckoutOrder(db, {
        workspaceId: wsId,
        productId: mainProdId,
        buyerEmail: "buyer@example.com",
        railType: "sandbox_test",
      })
    ).rejects.toThrow(UserFacingError);

    // Active sandbox_test rail row explicitly enables sandbox_test even in production
    await db.insert(paymentRails).values({
      id: "rail_sbx_prod",
      workspaceId: wsId,
      railType: "sandbox_test",
      label: "Configured Sandbox",
      isLive: true,
    });
    const prodSbxOrder = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "buyer@example.com",
      railType: "sandbox_test",
    });
    expect(prodSbxOrder.paymentInit.mode).toBe("sandbox_instant");

    // upi_direct falls back to workspace.displayName when upiName is omitted in publicConfigJson
    await db.insert(products).values({
      id: "prod_other_upi",
      workspaceId: otherWsId,
      slug: "vikram-kit",
      kind: "digital",
      title: "Vikram Kit",
      priceMinor: 25000,
      currency: "INR",
      status: "published",
    });
    await db.insert(paymentRails).values({
      id: "rail_upi_other",
      workspaceId: otherWsId,
      railType: "upi_direct",
      label: "Vikram UPI",
      publicConfigJson: { upiId: "vikram@okicici" },
      isLive: true,
    });
    const upiFallbackOrder = await createCheckoutOrder(db, {
      workspaceId: otherWsId,
      productId: "prod_other_upi",
      buyerEmail: "buyer@example.com",
      railType: "upi_direct",
    });
    expect(upiFallbackOrder.paymentInit.upiUri).toContain("pn=Vikram%20Hub");
  });

  it("handles concurrent settleOrderAsPaid safely and blocks UPI proof submission after paid settlement", async () => {
    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "race@example.com",
      railType: "upi_direct",
    });

    const [resA, resB] = await Promise.all([
      settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "UTR-RACE-1" }),
      settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "UTR-RACE-2" }),
    ]);

    expect([resA.alreadyPaid, resB.alreadyPaid].sort()).toEqual([false, true]);
    expect(resA.invoiceNumber).toBe(resB.invoiceNumber);
    expect(resA.splits).toHaveLength(3);
    expect(resB.splits).toHaveLength(3);
    expect(resA.entitlements).toHaveLength(1);
    expect(resB.entitlements).toHaveLength(1);

    await expect(
      submitUpiProof(db, {
        orderId: init.order.id,
        utrReference: "431987654329",
        buyerEmail: "race@example.com",
      })
    ).rejects.toThrow(UserFacingError);
  });

  it("handles API route handlers end-to-end (checkout tampering strip, UPI proof buyerEmail boundary, webhook HMAC 401/200, and signed entitlement download)", async () => {
    // 1. POST /api/checkout strips tampered client totals and reads x-vercel-ip-country header
    const checkoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-ip-country": "US",
        },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "api-buyer@example.com",
          railType: "razorpay_byo",
          includeBump: true,
          grossMinor: 1,
          taxMinor: 0,
        }),
      })
    );
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = await checkoutRes.json();
    // US Geo-PPP: main 1900 USD cents + bump 50% off 400 = 200 USD cents => 2100 USD cents
    expect(checkoutBody.order.currency).toBe("USD");
    expect(checkoutBody.order.grossMinor).toBe(2100);
    expect(checkoutBody.paymentInit.mode).toBe("gateway_redirect");

    // 2. POST /api/checkout/upi-proof requires buyerEmail at HTTP boundary
    const upiCheckoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "upi-buyer@example.com",
          railType: "upi_direct",
        }),
      })
    );
    expect(upiCheckoutRes.status).toBe(201);
    const upiCheckoutBody = await upiCheckoutRes.json();

    const missingEmailRes = await postUpiProofRoute(
      new Request("http://localhost:3000/api/checkout/upi-proof", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderId: upiCheckoutBody.order.id,
          utrReference: "512345678901",
        }),
      })
    );
    expect(missingEmailRes.status).toBe(400);

    const validProofRes = await postUpiProofRoute(
      new Request("http://localhost:3000/api/checkout/upi-proof", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          orderId: upiCheckoutBody.order.id,
          buyerEmail: "UPI-BUYER@example.com",
          utrReference: "512345678901",
        }),
      })
    );
    expect(validProofRes.status).toBe(200);
    const proofBody = await validProofRes.json();
    expect(proofBody.status).toBe("awaiting_proof");

    // 3. POST /api/webhooks/payments/razorpay_byo/[wsId] validates HMAC and settles idempotently
    const webhookPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_999",
            amount: 2100,
            currency: "USD",
            notes: { orderId: checkoutBody.order.id },
          },
        },
      },
    });

    const badSigRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": "0".repeat(64),
        },
        body: webhookPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(badSigRes.status).toBe(401);

    const validSig = crypto
      .createHmac("sha256", "whsec_rzp_test_secret")
      .update(webhookPayload)
      .digest("hex");

    const okWebhookRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": validSig,
        },
        body: webhookPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(okWebhookRes.status).toBe(200);
    expect(await okWebhookRes.json()).toEqual({ ok: true, alreadyPaid: false });

    const replayWebhookRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": validSig,
        },
        body: webhookPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(replayWebhookRes.status).toBe(200);
    expect(await replayWebhookRes.json()).toEqual({ ok: true, alreadyPaid: true });

    // Cross-workspace order spoof rejected
    const foreignOrderPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_foreign",
            amount: 2100,
            currency: "USD",
            notes: { orderId: checkoutBody.order.id },
          },
        },
      },
    });
    await db.insert(paymentRails).values({
      id: "rail_rzp_other",
      workspaceId: otherWsId,
      railType: "razorpay_byo",
      label: "Other Razorpay",
      encryptedSecrets: encryptSecret(
        JSON.stringify({ webhookSecret: "other_whsec" }),
        loadEnvConfig().encryptionKey
      ),
      isLive: true,
    });
    const otherSig = crypto
      .createHmac("sha256", "other_whsec")
      .update(foreignOrderPayload)
      .digest("hex");
    const crossWsRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${otherWsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": otherSig,
        },
        body: foreignOrderPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: otherWsId }) }
    );
    expect(crossWsRes.status).toBe(404);

    // Ignored / non-paid webhook event returns 200 { ok: true, ignored: true }
    const failedWebhookPayload = JSON.stringify({
      event: "payment.failed",
      payload: {
        payment: { entity: { id: "pay_rzp_fail", notes: { orderId: checkoutBody.order.id } } },
      },
    });
    const failedSig = crypto
      .createHmac("sha256", "whsec_rzp_test_secret")
      .update(failedWebhookPayload)
      .digest("hex");
    const ignoredRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-razorpay-signature": failedSig },
        body: failedWebhookPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(ignoredRes.status).toBe(200);
    expect(await ignoredRes.json()).toEqual({ ok: true, ignored: true, alreadyPaid: false });

    // Mismatched webhook amount returns 400
    const mismatchPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_bad_amt",
            amount: 100,
            currency: "USD",
            notes: { orderId: checkoutBody.order.id },
          },
        },
      },
    });
    const mismatchSig = crypto
      .createHmac("sha256", "whsec_rzp_test_secret")
      .update(mismatchPayload)
      .digest("hex");
    const mismatchRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-razorpay-signature": mismatchSig },
        body: mismatchPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(mismatchRes.status).toBe(400);

    // 4. GET /api/entitlements/[token] signed download + tampered 403 + missing 404
    const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "tapflow-dl-"));
    tempDirs.push(uploadDir);
    process.env.UPLOAD_DIR = uploadDir;

    const storage = createStorageAdapter();
    await storage.saveAsset(`${wsId}/strength-plan.txt`, Buffer.from("Paid Strength PDF Bytes"));
    const signed = storage.issueSignedDownloadPath({
      assetKey: `${wsId}/strength-plan.txt`,
      orderId: checkoutBody.order.id,
      buyerEmail: "api-buyer@example.com",
      ttlSeconds: 300,
    });

    const dlRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${signed.downloadPath}`),
      { params: Promise.resolve({ token: encodeURIComponent(signed.token) }) }
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(dlRes.headers.get("cache-control")).toBe("private, no-store");
    expect(dlRes.headers.get("content-disposition")).toBe('attachment; filename="strength-plan.txt"');
    expect(Buffer.from(await dlRes.arrayBuffer()).toString("utf8")).toBe("Paid Strength PDF Bytes");

    const tamperedRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${signed.downloadPath}x`),
      { params: Promise.resolve({ token: `${signed.token}x` }) }
    );
    expect(tamperedRes.status).toBe(403);

    const missingSigned = storage.issueSignedDownloadPath({
      assetKey: `${wsId}/missing-asset.pdf`,
      orderId: checkoutBody.order.id,
      buyerEmail: "api-buyer@example.com",
      ttlSeconds: 300,
    });
    const missingRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${missingSigned.downloadPath}`),
      { params: Promise.resolve({ token: encodeURIComponent(missingSigned.token) }) }
    );
    expect(missingRes.status).toBe(404);
  });

  it("serializes concurrent Promise.all settlement of two distinct orders in the same workspace into sequential TF-YYYY-0001 & TF-YYYY-0002 invoices and resumes settling idempotently", async () => {
    const orderOne = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "parallel1@example.com",
      railType: "sandbox_test",
    });
    const orderTwo = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "parallel2@example.com",
      railType: "sandbox_test",
    });

    const [settledOne, settledTwo] = await Promise.all([
      settleOrderAsPaid(db, { orderId: orderOne.order.id, gatewayRef: "SBX-PAR-1" }),
      settleOrderAsPaid(db, { orderId: orderTwo.order.id, gatewayRef: "SBX-PAR-2" }),
    ]);

    const invoices = [settledOne.invoiceNumber, settledTwo.invoiceNumber].sort();
    expect(invoices).toEqual([
      expect.stringMatching(/^TF-\d{4}-0001$/),
      expect.stringMatching(/^TF-\d{4}-0002$/),
    ]);
    expect(new Set(invoices).size).toBe(2);

    // Partial unique index prevents duplicate non-null invoice numbers within the same workspace
    const orderThree = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "resume@example.com",
      railType: "sandbox_test",
    });
    await expect(
      db
        .update(orders)
        .set({ invoiceNumber: settledOne.invoiceNumber })
        .where(eq(orders.id, orderThree.order.id))
    ).rejects.toThrow();

    // Resuming an interrupted 'settling' order with existing splits/entitlements does not duplicate rows
    await db.update(orders).set({ status: "settling" }).where(eq(orders.id, orderThree.order.id));
    await db.insert(ledgerSplits).values({
      id: "spl_preexisting",
      orderId: orderThree.order.id,
      workspaceId: wsId,
      recipientLabel: "Ananya Studio",
      recipientRole: "owner",
      shareBps: 10000,
      recipientShareMinor: orderThree.order.grossMinor - orderThree.order.taxMinor,
      currency: orderThree.order.currency,
      settlementStatus: "pending",
    });
    await db.insert(entitlements).values({
      id: "ent_preexisting",
      orderId: orderThree.order.id,
      workspaceId: wsId,
      buyerEmail: orderThree.order.buyerEmail,
      productId: mainProdId,
      grantType: "file",
      accessTokenHash: "a".repeat(64),
    });

    const resumed = await settleOrderAsPaid(db, {
      orderId: orderThree.order.id,
      gatewayRef: "SBX-RESUMED",
    });
    expect(resumed.alreadyPaid).toBe(false);
    expect(resumed.order.status).toBe("paid");
    expect(resumed.invoiceNumber).toMatch(/^TF-\d{4}-0003$/);
    expect(resumed.splits).toHaveLength(1);
    expect(resumed.entitlements).toHaveLength(1);
  });

  it("rejects webhooks missing integer amountMinor (400) or targeting a mismatched railType (400)", async () => {
    const rzpOrder = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "missing-amt@example.com",
      railType: "razorpay_byo",
    });

    const missingAmountPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_no_amt",
            currency: "INR",
            notes: { orderId: rzpOrder.order.id },
          },
        },
      },
    });
    const missingAmtSig = crypto
      .createHmac("sha256", "whsec_rzp_test_secret")
      .update(missingAmountPayload)
      .digest("hex");

    const missingAmtRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": missingAmtSig,
        },
        body: missingAmountPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(missingAmtRes.status).toBe(400);
    const missingAmtBody = await missingAmtRes.json();
    expect(missingAmtBody).toEqual({
      ok: false,
      error: "Webhook payload missing integer amount",
    });

    // Order created on upi_direct cannot be settled via a signed razorpay_byo webhook
    const upiOrder = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "rail-mismatch@example.com",
      railType: "upi_direct",
    });
    const mismatchRailPayload = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_rzp_wrong_rail",
            amount: upiOrder.order.grossMinor,
            currency: upiOrder.order.currency,
            notes: { orderId: upiOrder.order.id },
          },
        },
      },
    });
    const mismatchRailSig = crypto
      .createHmac("sha256", "whsec_rzp_test_secret")
      .update(mismatchRailPayload)
      .digest("hex");

    const mismatchRailRes = await postPaymentWebhookRoute(
      new Request(`http://localhost:3000/api/webhooks/payments/razorpay_byo/${wsId}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-signature": mismatchRailSig,
        },
        body: mismatchRailPayload,
      }),
      { params: Promise.resolve({ rail: "razorpay_byo", workspaceId: wsId }) }
    );
    expect(mismatchRailRes.status).toBe(400);
    const [stillPending] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, upiOrder.order.id));
    expect(stillPending?.status).toBe("pending");
  });

  it("gives trusted geo headers precedence over body countryCode in POST /api/checkout", async () => {
    const res = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-ip-country": "US",
        },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "geo-override@example.com",
          railType: "razorpay_byo",
          countryCode: "IN",
        }),
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.order.currency).toBe("USD");
    expect(body.order.grossMinor).toBe(1900);

    const cfRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-ipcountry": "US",
        },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "cf-geo@example.com",
          railType: "razorpay_byo",
          countryCode: "IN",
        }),
      })
    );
    expect(cfRes.status).toBe(201);
    const cfBody = await cfRes.json();
    expect(cfBody.order.currency).toBe("USD");
    expect(cfBody.order.grossMinor).toBe(1900);

    // Production ignores client body countryCode when trusted geo headers are absent
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_SECRET", "prod_auth_secret_at_least_32_characters_long");
    vi.stubEnv("APP_ENCRYPTION_KEY", "prod_enc_key_at_least_32_characters_long_xx");
    const prodBodySpoofRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "prod-spoof@example.com",
          railType: "razorpay_byo",
          countryCode: "US",
        }),
      })
    );
    expect(prodBodySpoofRes.status).toBe(201);
    const prodSpoofBody = await prodBodySpoofRes.json();
    expect(prodSpoofBody.order.currency).toBe("INR");
    expect(prodSpoofBody.order.grossMinor).toBe(100000);
  });

  it("enforces order paid status and active unrevoked entitlement in GET /api/entitlements/[token]", async () => {
    const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "tapflow-ent-authz-"));
    tempDirs.push(uploadDir);
    process.env.UPLOAD_DIR = uploadDir;

    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "ent-buyer@example.com",
      railType: "sandbox_test",
    });
    await settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "SBX-ENT" });

    const storage = createStorageAdapter();
    await storage.saveAsset(`${wsId}/strength-plan.txt`, Buffer.from("Entitled File Bytes"));
    const signed = storage.issueSignedDownloadPath({
      assetKey: `${wsId}/strength-plan.txt`,
      orderId: init.order.id,
      buyerEmail: "ent-buyer@example.com",
      ttlSeconds: 300,
    });

    // 1. Paid & active entitlement -> 200
    const okRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${signed.downloadPath}`),
      { params: Promise.resolve({ token: encodeURIComponent(signed.token) }) }
    );
    expect(okRes.status).toBe(200);

    // 2. Entitlement revoked -> 403
    await db
      .update(entitlements)
      .set({ revokedAt: new Date() })
      .where(eq(entitlements.orderId, init.order.id));
    const revokedRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${signed.downloadPath}`),
      { params: Promise.resolve({ token: encodeURIComponent(signed.token) }) }
    );
    expect(revokedRes.status).toBe(403);
    expect(await revokedRes.json()).toEqual({
      ok: false,
      error: "Download access revoked or order not paid",
    });

    // 3. Unrevoke entitlement, then mark order refunded -> 403
    await db
      .update(entitlements)
      .set({ revokedAt: null })
      .where(eq(entitlements.orderId, init.order.id));
    await db
      .update(orders)
      .set({ status: "refunded" })
      .where(eq(orders.id, init.order.id));
    const refundedRes = await getEntitlementRoute(
      new Request(`http://localhost:3000${signed.downloadPath}`),
      { params: Promise.resolve({ token: encodeURIComponent(signed.token) }) }
    );
    expect(refundedRes.status).toBe(403);
    expect(await refundedRes.json()).toEqual({
      ok: false,
      error: "Download access revoked or order not paid",
    });
  });
});
