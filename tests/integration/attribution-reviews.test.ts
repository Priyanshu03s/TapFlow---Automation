import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { analyticsEvents, attributionTouches, orders, products } from "@/db/schema";
import { verifyHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { createCheckoutOrder, settleOrderAsPaid } from "@/modules/commerce/checkout";
import {
  computeClosedWindowAnalytics,
  recordAttributionTouch,
} from "@/modules/attribution";
import {
  getShareBonusProgressForOrder,
  listPublishedReviewsForWorkspace,
  recordShareBonusVisit,
  submitVerifiedReview,
} from "@/modules/commerce/reviews-referrals";
import { POST as postAttributionTouchRoute } from "@/app/api/attribution/touch/route";

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

describe("Task 5: First-Party Attribution, Closed-Window Analytics, Share-to-Unlock & Verified Proof Wall", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_1", name: "Ananya", email: "ananya@example.com", emailVerified: true },
      { id: "u_2", name: "Vikram", email: "vikram@example.com", emailVerified: true },
    ]);

    wsId = (
      await createWorkspaceForUser(db, {
        userId: "u_1",
        handle: "ananya",
        displayName: "Ananya Studio",
      })
    ).id;

    otherWsId = (
      await createWorkspaceForUser(db, {
        userId: "u_2",
        handle: "vikram",
        displayName: "Vikram Hub",
      })
    ).id;

    await db.insert(products).values([
      {
        id: "prod_guide",
        workspaceId: wsId,
        slug: "strength-guide",
        kind: "digital",
        title: "Strength Guide",
        priceMinor: 49900,
        taxRateBps: 1800,
        currency: "INR",
        geoPppUsdMinor: 1200,
        fulfillmentJson: {
          bonusTitle: "Secret Warmup Checklists",
          shareThreshold: 2,
          targetUrl: "https://vault.example.com/secret-bonus-pack",
        },
        status: "published",
      },
      {
        id: "prod_default_threshold",
        workspaceId: wsId,
        slug: "macro-sheet",
        kind: "digital",
        title: "Macro Sheet",
        priceMinor: 19900,
        taxRateBps: 0,
        currency: "INR",
        fulfillmentJson: {
          bonusTitle: "Bonus Templates",
          targetUrl: "https://vault.example.com/macro-bonus",
        },
        status: "published",
      },
    ]);
  }, 20_000);

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("records HMAC-signed attribution touches, validates/normalizes inputs, and handles POST /api/attribution/touch", async () => {
    await expect(
      recordAttributionTouch(db, {
        workspaceId: "ws_missing",
        sourceChannel: "whatsapp",
      })
    ).rejects.toThrow("Workspace not found");

    await expect(
      recordAttributionTouch(db, {
        workspaceId: wsId,
        sourceChannel: "bad channel!",
      })
    ).rejects.toThrow(UserFacingError);

    const manyUtms: Record<string, string> = {};
    for (let i = 1; i <= 14; i++) {
      manyUtms[`utm_k${i}`] = `v_${i}_${"x".repeat(140)}`;
    }

    const touch = await recordAttributionTouch(db, {
      workspaceId: wsId,
      sourceChannel: "  WhatsApp ",
      postOrKeywordRef: `  ${"PLAN_".repeat(25)}  `,
      utmJson: manyUtms,
    });

    expect(touch.touchId).toMatch(/^atr_/);
    expect(touch.sourceChannel).toBe("whatsapp");
    expect(touch.signedToken.startsWith(`attr1.${touch.touchId}.`)).toBe(true);

    const sig = touch.signedToken.split(".")[2] ?? "";
    expect(verifyHmacToken(touch.touchId, sig, loadEnvConfig().authSecret)).toBe(true);

    const [stored] = await db
      .select()
      .from(attributionTouches)
      .where(eq(attributionTouches.id, touch.touchId));
    expect(stored?.postOrKeywordRef?.length).toBe(80);
    expect(Object.keys(stored?.utmJson ?? {})).toHaveLength(10);
    expect(Object.values(stored?.utmJson ?? {}).every((v) => v.length <= 120)).toBe(true);

    // HTTP route validation & cookie setting
    const badJsonRes = await postAttributionTouchRoute(
      new Request("http://localhost:3000/api/attribution/touch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      })
    );
    expect(badJsonRes.status).toBe(400);

    const missingWsRes = await postAttributionTouchRoute(
      new Request("http://localhost:3000/api/attribution/touch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId: "ws_does_not_exist", sourceChannel: "instagram" }),
      })
    );
    expect([400, 404]).toContain(missingWsRes.status);

    const okRes = await postAttributionTouchRoute(
      new Request("http://localhost:3000/api/attribution/touch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          sourceChannel: "instagram",
          postOrKeywordRef: "REEL_42",
          utmJson: { utm_source: "ig", utm_medium: "dm" },
        }),
      })
    );
    expect(okRes.status).toBe(201);
    const okBody = await okRes.json();
    expect(okBody.ok).toBe(true);
    expect(okBody.touchId).toMatch(/^atr_/);
    expect(okBody.signedToken).toContain(`attr1.${okBody.touchId}.`);

    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("tf_attr");
    expect(setCookie).toContain(okBody.signedToken);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie).toContain("Path=/");
  });

  it("computes closed-window analytics strictly within [from, to], excludes unpaid/refunded orders, and reconciles channels + direct + mixed currencies", async () => {
    const t0 = new Date("2026-12-01T00:00:00.000Z");
    const tFrom = new Date("2026-12-05T00:00:00.000Z");
    const tIn1 = new Date("2026-12-06T12:00:00.000Z");
    const tIn2 = new Date("2026-12-07T12:00:00.000Z");
    const tTo = new Date("2026-12-10T23:59:59.000Z");
    const tAfter = new Date("2026-12-12T00:00:00.000Z");

    await expect(
      computeClosedWindowAnalytics(db, wsId, { from: tTo, to: tFrom })
    ).rejects.toThrow(UserFacingError);

    // Empty window returns zeroed funnel & metrics
    const emptyAnalytics = await computeClosedWindowAnalytics(db, wsId, {
      from: t0,
      to: new Date("2026-12-02T00:00:00.000Z"),
    });
    expect(emptyAnalytics.paidRevenueMinor).toBe(0);
    expect(emptyAnalytics.paidOrdersCount).toBe(0);
    expect(emptyAnalytics.funnel).toEqual({
      checkoutStartedCount: 0,
      checkoutCompletedCount: 0,
      conversionRateBps: 0,
    });

    const waTouch = await recordAttributionTouch(db, {
      workspaceId: wsId,
      sourceChannel: "whatsapp",
      postOrKeywordRef: "PLAN",
      utmJson: { utm_source: "whatsapp" },
    });
    const igTouch = await recordAttributionTouch(db, {
      workspaceId: wsId,
      sourceChannel: "instagram",
      postOrKeywordRef: "REEL_1",
    });
    const outOfWindowTouch = await recordAttributionTouch(db, {
      workspaceId: wsId,
      sourceChannel: "telegram",
      postOrKeywordRef: "OLD_POST",
    });
    await db
      .update(attributionTouches)
      .set({ createdAt: t0 })
      .where(eq(attributionTouches.id, outOfWindowTouch.touchId));
    await db
      .update(attributionTouches)
      .set({ createdAt: tIn1 })
      .where(eq(attributionTouches.id, waTouch.touchId));
    await db
      .update(attributionTouches)
      .set({ createdAt: tIn1 })
      .where(eq(attributionTouches.id, igTouch.touchId));

    // Unpaid order inside window (must NOT count in revenue/paid conversion)
    const unpaidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "unpaid@example.com",
      railType: "sandbox_test",
      attributionToken: waTouch.signedToken,
    });

    // Refunded order inside window (must NOT count in revenue/paid conversion)
    const refundedInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "refunded@example.com",
      railType: "sandbox_test",
      attributionToken: waTouch.signedToken,
    });
    await settleOrderAsPaid(db, { orderId: refundedInit.order.id, gatewayRef: "SBX-REF" });
    await db
      .update(orders)
      .set({ status: "refunded", createdAt: tIn1 })
      .where(eq(orders.id, refundedInit.order.id));

    // Paid order attributed to WhatsApp inside window (49900 INR)
    const waPaidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "wa-paid@example.com",
      railType: "sandbox_test",
      attributionToken: waTouch.signedToken,
    });
    await settleOrderAsPaid(db, { orderId: waPaidInit.order.id, gatewayRef: "SBX-WA-1" });

    // Direct (unattributed) paid order inside window (19900 INR)
    const directPaidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_default_threshold",
      buyerEmail: "direct-paid@example.com",
      railType: "sandbox_test",
    });
    await settleOrderAsPaid(db, { orderId: directPaidInit.order.id, gatewayRef: "SBX-DIR-1" });

    // Mixed-currency USD paid order attributed to Instagram inside window (1200 USD)
    const usdPaidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "usd-paid@example.com",
      railType: "sandbox_test",
      countryCode: "US",
      attributionToken: igTouch.signedToken,
    });
    await settleOrderAsPaid(db, { orderId: usdPaidInit.order.id, gatewayRef: "SBX-IG-USD" });

    // Outside-window paid order (before `from` and after `to`) — MUST be ignored
    const beforeInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "before@example.com",
      railType: "sandbox_test",
      attributionToken: waTouch.signedToken,
    });
    await settleOrderAsPaid(db, { orderId: beforeInit.order.id, gatewayRef: "SBX-OLD" });

    const afterInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "after@example.com",
      railType: "sandbox_test",
    });
    await settleOrderAsPaid(db, { orderId: afterInit.order.id, gatewayRef: "SBX-NEW" });

    // Stamp exact timestamps on orders & analyticsEvents
    for (const id of [unpaidInit.order.id, waPaidInit.order.id, directPaidInit.order.id]) {
      await db.update(orders).set({ createdAt: tIn1 }).where(eq(orders.id, id));
      await db.update(analyticsEvents).set({ createdAt: tIn1 }).where(eq(analyticsEvents.orderId, id));
    }
    await db.update(orders).set({ createdAt: tIn2 }).where(eq(orders.id, usdPaidInit.order.id));
    await db
      .update(analyticsEvents)
      .set({ createdAt: tIn2 })
      .where(eq(analyticsEvents.orderId, usdPaidInit.order.id));
    await db
      .update(analyticsEvents)
      .set({ createdAt: tIn1 })
      .where(eq(analyticsEvents.orderId, refundedInit.order.id));

    await db.update(orders).set({ createdAt: t0 }).where(eq(orders.id, beforeInit.order.id));
    await db.update(analyticsEvents).set({ createdAt: t0 }).where(eq(analyticsEvents.orderId, beforeInit.order.id));
    await db.update(orders).set({ createdAt: tAfter }).where(eq(orders.id, afterInit.order.id));
    await db
      .update(analyticsEvents)
      .set({ createdAt: tAfter })
      .where(eq(analyticsEvents.orderId, afterInit.order.id));

    // Also create a paid order in another workspace inside window — must NOT leak into wsId
    await db.insert(products).values({
      id: "prod_other",
      workspaceId: otherWsId,
      slug: "other",
      kind: "digital",
      title: "Other",
      priceMinor: 99900,
      currency: "INR",
      status: "published",
    });
    const otherInit = await createCheckoutOrder(db, {
      workspaceId: otherWsId,
      productId: "prod_other",
      buyerEmail: "other@example.com",
      railType: "sandbox_test",
    });
    await settleOrderAsPaid(db, { orderId: otherInit.order.id, gatewayRef: "SBX-OTHER" });
    await db.update(orders).set({ createdAt: tIn1 }).where(eq(orders.id, otherInit.order.id));
    await db
      .update(analyticsEvents)
      .set({ createdAt: tIn1 })
      .where(eq(analyticsEvents.orderId, otherInit.order.id));

    const analytics = await computeClosedWindowAnalytics(db, wsId, { from: tFrom, to: tTo });

    // Paid orders inside window: waPaid (49900 INR) + directPaid (19900 INR) + usdPaid (1200 USD) = 71000
    expect(analytics.paidOrdersCount).toBe(3);
    expect(analytics.paidRevenueMinor).toBe(49900 + 19900 + 1200);
    expect(analytics.directOrdersCount).toBe(1);
    expect(analytics.directRevenueMinor).toBe(19900);

    // Channel + direct sums reconcile strictly
    const channelRevSum = analytics.channels.reduce((s, c) => s + c.paidRevenueMinor, 0);
    const channelOrdersSum = analytics.channels.reduce((s, c) => s + c.paidOrdersCount, 0);
    expect(channelRevSum + analytics.directRevenueMinor).toBe(analytics.paidRevenueMinor);
    expect(channelOrdersSum + analytics.directOrdersCount).toBe(analytics.paidOrdersCount);

    // Out-of-window telegram touch excluded
    expect(analytics.channels.some((c) => c.sourceChannel === "telegram")).toBe(false);
    expect(analytics.channels[0]).toMatchObject({
      sourceChannel: "whatsapp",
      postOrKeywordRef: "PLAN",
      touchesCount: 1,
      paidOrdersCount: 1,
      paidRevenueMinor: 49900,
      currency: "INR",
    });
    expect(analytics.channels[1]).toMatchObject({
      sourceChannel: "instagram",
      postOrKeywordRef: "REEL_1",
      touchesCount: 1,
      paidOrdersCount: 1,
      paidRevenueMinor: 1200,
      currency: "USD",
    });

    // Funnel inside window: 5 checkout_started (unpaid, refunded, waPaid, directPaid, usdPaid), 3 completed paid
    expect(analytics.funnel.checkoutStartedCount).toBe(5);
    expect(analytics.funnel.checkoutCompletedCount).toBe(3);
    expect(analytics.funnel.conversionRateBps).toBe(6000);

    // Currency breakdown cleanly separates INR and USD
    expect(analytics.currencyBreakdown).toEqual([
      {
        currency: "INR",
        paidRevenueMinor: 69800,
        paidTaxMinor: waPaidInit.order.taxMinor + directPaidInit.order.taxMinor,
        paidOrdersCount: 2,
        directRevenueMinor: 19900,
        directOrdersCount: 1,
      },
      {
        currency: "USD",
        paidRevenueMinor: 1200,
        paidTaxMinor: usdPaidInit.order.taxMinor,
        paidOrdersCount: 1,
        directRevenueMinor: 0,
        directOrdersCount: 0,
      },
    ]);
  });

  it("gates verified reviews strictly to paid buyers, blocks duplicates, and masks buyer emails on the Proof Wall", async () => {
    const unpaid = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "unpaid@example.com",
      railType: "sandbox_test",
    });
    const paidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "Priyanshu@Example.com",
      railType: "sandbox_test",
    });
    const settled = await settleOrderAsPaid(db, { orderId: paidInit.order.id, gatewayRef: "SBX-REV-1" });

    // Reject unpaid order
    await expect(
      submitVerifiedReview(db, {
        orderId: unpaid.order.id,
        buyerEmail: "unpaid@example.com",
        rating: 5,
        quote: "Fake review on unpaid order",
      })
    ).rejects.toThrow(UserFacingError);

    // Reject wrong buyer email
    await expect(
      submitVerifiedReview(db, {
        orderId: settled.order.id,
        buyerEmail: "attacker@example.com",
        rating: 5,
        quote: "Impersonating buyer",
      })
    ).rejects.toThrow(UserFacingError);

    // Reject invalid ratings (0, 6, non-integer) and short/long quotes
    for (const badRating of [0, 6, 4.5]) {
      await expect(
        submitVerifiedReview(db, {
          orderId: settled.order.id,
          buyerEmail: "priyanshu@example.com",
          rating: badRating,
          quote: "Valid quote text",
        })
      ).rejects.toThrow(UserFacingError);
    }
    await expect(
      submitVerifiedReview(db, {
        orderId: settled.order.id,
        buyerEmail: "priyanshu@example.com",
        rating: 5,
        quote: "ok",
      })
    ).rejects.toThrow(UserFacingError);

    // Valid verified review succeeds (case-insensitive email)
    const rev = await submitVerifiedReview(db, {
      orderId: settled.order.id,
      buyerEmail: "priyanshu@example.com",
      rating: 5,
      quote: "  Super clear and practical guide!  ",
    });
    expect(rev.rating).toBe(5);
    expect(rev.quote).toBe("Super clear and practical guide!");

    // Duplicate review for the same orderId rejected cleanly
    await expect(
      submitVerifiedReview(db, {
        orderId: settled.order.id,
        buyerEmail: "priyanshu@example.com",
        rating: 4,
        quote: "Trying to review twice",
      })
    ).rejects.toThrow("A review has already been submitted for this order");

    // Public Proof Wall list masks buyerEmail (zero PII leak)
    const proofWall = await listPublishedReviewsForWorkspace(db, wsId);
    expect(proofWall).toHaveLength(1);
    expect(proofWall[0]).toMatchObject({
      productId: "prod_guide",
      productTitle: "Strength Guide",
      productSlug: "strength-guide",
      maskedBuyer: "P***@Example.com",
      rating: 5,
      quote: "Super clear and practical guide!",
    });
    expect("buyerEmail" in (proofWall[0] ?? {})).toBe(false);
    expect(JSON.stringify(proofWall)).not.toContain("Priyanshu@Example.com");
    expect(JSON.stringify(proofWall)).not.toContain("priyanshu@example.com");
  });

  it("deduplicates Share-to-Unlock visits, keeps bonusTargetUrl hidden until threshold, and rejects unpaid/invalid shareCodes", async () => {
    const unpaid = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "unpaid-share@example.com",
      railType: "sandbox_test",
    });
    await db
      .update(orders)
      .set({ shareCode: "sh_unpaid_fake" })
      .where(eq(orders.id, unpaid.order.id));

    await expect(
      recordShareBonusVisit(db, { shareCode: "sh_unpaid_fake", visitorHash: "v_1" })
    ).rejects.toThrow(UserFacingError);

    await expect(
      recordShareBonusVisit(db, { shareCode: "sh_does_not_exist", visitorHash: "v_1" })
    ).rejects.toThrow(UserFacingError);

    const paidInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_guide",
      buyerEmail: "share-buyer@example.com",
      railType: "sandbox_test",
    });
    const settled = await settleOrderAsPaid(db, {
      orderId: paidInit.order.id,
      gatewayRef: "SBX-SHARE-1",
    });
    const shareCode = settled.order.shareCode!;

    const beforeProgress = await getShareBonusProgressForOrder(db, settled.order.id);
    expect(beforeProgress).toEqual({
      shareCode,
      shareCount: 0,
      shareThreshold: 2,
      unlocked: false,
      bonusTitle: "Secret Warmup Checklists",
      bonusTargetUrl: null,
    });

    // First distinct visitor -> shareCount = 1, still locked, bonusTargetUrl MUST be null
    const v1 = await recordShareBonusVisit(db, { shareCode, visitorHash: "v_1" });
    expect(v1).toEqual({
      orderId: settled.order.id,
      shareCount: 1,
      shareThreshold: 2,
      unlocked: false,
      bonusTitle: "Secret Warmup Checklists",
      bonusTargetUrl: null,
    });

    // Repeat visit from same visitorHash -> idempotent deduplication, still shareCount = 1
    const v1Repeat = await recordShareBonusVisit(db, { shareCode, visitorHash: "v_1" });
    expect(v1Repeat.shareCount).toBe(1);
    expect(v1Repeat.unlocked).toBe(false);
    expect(v1Repeat.bonusTargetUrl).toBeNull();

    // Second distinct visitor -> shareCount = 2, unlocked = true, bonusTargetUrl revealed
    const v2 = await recordShareBonusVisit(db, { shareCode, visitorHash: "v_2" });
    expect(v2).toEqual({
      orderId: settled.order.id,
      shareCount: 2,
      shareThreshold: 2,
      unlocked: true,
      bonusTitle: "Secret Warmup Checklists",
      bonusTargetUrl: "https://vault.example.com/secret-bonus-pack",
    });

    const afterProgress = await getShareBonusProgressForOrder(db, settled.order.id);
    expect(afterProgress.unlocked).toBe(true);
    expect(afterProgress.bonusTargetUrl).toBe("https://vault.example.com/secret-bonus-pack");

    // Product without explicit shareThreshold defaults to 3
    const defaultThresholdInit = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: "prod_default_threshold",
      buyerEmail: "default-thresh@example.com",
      railType: "sandbox_test",
    });
    const defaultSettled = await settleOrderAsPaid(db, {
      orderId: defaultThresholdInit.order.id,
      gatewayRef: "SBX-DEF-3",
    });
    const defProgress = await getShareBonusProgressForOrder(db, defaultSettled.order.id);
    expect(defProgress.shareThreshold).toBe(3);
    expect(defProgress.unlocked).toBe(false);
    expect(defProgress.bonusTargetUrl).toBeNull();
  });
});
