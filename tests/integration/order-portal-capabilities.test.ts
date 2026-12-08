import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as dbModule from "@/db";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { orders, paymentRails, products, workspaces } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { createStorageAdapter } from "@/modules/storage";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { getAuthorizedOrderDetails } from "@/modules/commerce/order-queries";
import { POST as postAttributionTouchRoute } from "@/app/api/attribution/touch/route";
import { POST as postCheckoutRoute } from "@/app/api/checkout/route";
import { POST as postSandboxConfirmRoute } from "@/app/api/checkout/sandbox-confirm/route";
import { POST as postOrderReviewRoute } from "@/app/api/orders/[orderId]/review/route";
import { POST as postShareVisitRoute } from "@/app/api/orders/share-visit/route";

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getInitializedDb: vi.fn(actual.getInitializedDb),
  };
});

function extractCookiePair(setCookieHeader: string | null, namePrefix: string): string {
  expect(setCookieHeader).toBeTruthy();
  const segments = (setCookieHeader ?? "").split(/,(?=[^;]+=[^;]+)/);
  for (const segment of segments) {
    const firstPart = segment.split(";")[0]?.trim() ?? "";
    if (firstPart.startsWith(namePrefix)) {
      return firstPart;
    }
  }
  throw new Error(`Cookie with prefix ${namePrefix} not found in Set-Cookie: ${setCookieHeader}`);
}

describe("Task 6: Order Portal Capabilities, Sandbox Confirm, Cookie Attribution & Public Storefront Capabilities", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let otherWsId: string;
  let mainProdId: string;
  let bumpProdId: string;
  const tempDirs: string[] = [];
  const origUploadDir = process.env.UPLOAD_DIR;

  beforeEach(async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tapflow-t6-"));
    tempDirs.push(tmpDir);
    process.env.UPLOAD_DIR = tmpDir;

    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    vi.mocked(dbModule.getInitializedDb).mockResolvedValue(db);

    await db.insert(user).values([
      { id: "u_owner", name: "Ananya", email: "ananya@example.com", emailVerified: true },
      { id: "u_other", name: "Vikram", email: "vikram@example.com", emailVerified: true },
    ]);

    wsId = (
      await createWorkspaceForUser(db, {
        userId: "u_owner",
        handle: "ananya",
        displayName: "Ananya Studio",
      })
    ).id;

    otherWsId = (
      await createWorkspaceForUser(db, {
        userId: "u_other",
        handle: "vikram",
        displayName: "Vikram Hub",
      })
    ).id;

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

    const env = loadEnvConfig();
    await db.insert(paymentRails).values([
      {
        id: "pr_upi",
        workspaceId: wsId,
        railType: "upi_direct",
        label: "Direct UPI",
        publicConfigJson: { upiId: "ananya@okhdfcbank", upiName: "Ananya Studio" },
        encryptedSecrets: encryptSecret(JSON.stringify({ internalNote: "TOP_SECRET_UPI" }), env.encryptionKey),
        isDefault: true,
        isLive: true,
      },
      {
        id: "pr_rzp",
        workspaceId: wsId,
        railType: "razorpay_byo",
        label: "Razorpay",
        publicConfigJson: { keyId: "rzp_live_pub" },
        encryptedSecrets: encryptSecret(JSON.stringify({ webhookSecret: "TOP_SECRET_RZP" }), env.encryptionKey),
        isDefault: false,
        isLive: true,
      },
      {
        id: "pr_sbx",
        workspaceId: wsId,
        railType: "sandbox_test",
        label: "Sandbox Test",
        publicConfigJson: {},
        encryptedSecrets: "TOP_SECRET_SANDBOX_NEVER_LEAK",
        isDefault: false,
        isLive: true,
      },
    ]);

    const storage = createStorageAdapter({ uploadDir: tmpDir });
    await storage.saveAsset("guides/strength-pack.pdf", Buffer.from("%PDF-1.4\nhello", "utf8"));

    bumpProdId = "prod_bump_t6";
    mainProdId = "prod_main_t6";

    await db.insert(products).values([
      {
        id: bumpProdId,
        workspaceId: wsId,
        slug: "macro-cheat-sheet",
        kind: "digital",
        title: "Macro Cheat Sheet",
        description: "Quick macro reference",
        priceMinor: 20000,
        currency: "INR",
        status: "published",
        sortOrder: 2,
      },
      {
        id: mainProdId,
        workspaceId: wsId,
        slug: "strength-blueprint",
        kind: "digital",
        title: "Strength Blueprint",
        description: "Complete 8-week lifting guide",
        priceMinor: 100000,
        currency: "INR",
        geoPppUsdMinor: 1900,
        pwywMinMinor: 50000,
        taxRateBps: 1800,
        bumpProductId: bumpProdId,
        bumpDiscountBps: 5000,
        fulfillmentJson: {
          fileKey: "guides/strength-pack.pdf",
          targetUrl: "https://vault.example.com/secret-unlocked-bonus",
          bonusTitle: "Private Warmup Vault",
          shareThreshold: 2,
        },
        status: "published",
        sortOrder: 1,
      },
    ]);
  }, 25_000);

  afterEach(() => {
    vi.clearAllMocks();
    process.env.UPLOAD_DIR = origUploadDir;
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("captures HttpOnly attribution cookie fallback on POST /api/checkout and issues order capability cookie + token", async () => {
    const touchRes = await postAttributionTouchRoute(
      new Request("http://localhost:3000/api/attribution/touch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          sourceChannel: "instagram",
          postOrKeywordRef: "STRENGTH",
          utmJson: { utm_source: "instagram", utm_medium: "dm" },
        }),
      })
    );
    expect(touchRes.status).toBe(201);
    const touchData = await touchRes.json();
    const attrCookie = extractCookiePair(touchRes.headers.get("set-cookie"), `tf_attr_${wsId}=`);

    const checkoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: attrCookie,
        },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "priya@example.com",
          railType: "sandbox_test",
          includeBump: true,
          buyerStateCode: "KA",
        }),
      })
    );

    expect(checkoutRes.status).toBe(201);
    const checkoutData = await checkoutRes.json();
    expect(checkoutData.order.attributionId).toBe(touchData.touchId);
    expect(typeof checkoutData.accessToken).toBe("string");
    expect(checkoutData.accessToken.length).toBeGreaterThan(20);

    const ordSetCookie = checkoutRes.headers.get("set-cookie") ?? "";
    expect(ordSetCookie).toContain(`tf_ord_${checkoutData.order.id}=`);
    expect(ordSetCookie).toContain("HttpOnly");
  });

  it("restricts POST /api/checkout/sandbox-confirm to valid capability and sandbox_test rail only", async () => {
    // 1. Create a Direct UPI order
    const upiCheckoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "upi.buyer@example.com",
          railType: "upi_direct",
        }),
      })
    );
    expect(upiCheckoutRes.status).toBe(201);
    const upiData = await upiCheckoutRes.json();

    // Missing capability -> 403
    const missingCapRes = await postSandboxConfirmRoute(
      new Request("http://localhost:3000/api/checkout/sandbox-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: upiData.order.id }),
      })
    );
    expect(missingCapRes.status).toBe(403);

    // Valid capability on upi_direct order -> strictly rejected with 403
    const wrongRailRes = await postSandboxConfirmRoute(
      new Request("http://localhost:3000/api/checkout/sandbox-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: upiData.order.id, accessToken: upiData.accessToken }),
      })
    );
    expect(wrongRailRes.status).toBe(403);

    // 2. Create a sandbox_test order
    const sbxCheckoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "sbx.buyer@example.com",
          railType: "sandbox_test",
          buyerStateCode: "HR",
        }),
      })
    );
    expect(sbxCheckoutRes.status).toBe(201);
    const sbxData = await sbxCheckoutRes.json();
    const ordCookie = extractCookiePair(
      sbxCheckoutRes.headers.get("set-cookie"),
      `tf_ord_${sbxData.order.id}=`
    );

    const confirmRes = await postSandboxConfirmRoute(
      new Request("http://localhost:3000/api/checkout/sandbox-confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: ordCookie,
        },
        body: JSON.stringify({ orderId: sbxData.order.id }),
      })
    );
    expect(confirmRes.status).toBe(200);
    const confirmData = await confirmRes.json();
    expect(confirmData.ok).toBe(true);
    expect(confirmData.order.status).toBe("paid");
    expect(confirmData.invoiceNumber).toMatch(/^TF-\d{4}-0001$/);
  });

  it("enforces order capability gate on getAuthorizedOrderDetails, issues signed downloads, and drives share-visit + verified review routes", async () => {
    const checkoutRes = await postCheckoutRoute(
      new Request("http://localhost:3000/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          productId: mainProdId,
          buyerEmail: "priya.kapoor@example.com",
          railType: "sandbox_test",
          buyerStateCode: "KA",
        }),
      })
    );
    const checkoutData = await checkoutRes.json();
    const orderId = checkoutData.order.id as string;
    const accessToken = checkoutData.accessToken as string;

    await postSandboxConfirmRoute(
      new Request("http://localhost:3000/api/checkout/sandbox-confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, accessToken }),
      })
    );

    // Unauthorized access -> null
    expect(await getAuthorizedOrderDetails(db, { orderId })).toBeNull();
    expect(
      await getAuthorizedOrderDetails(db, { orderId, accessToken: "0".repeat(64) })
    ).toBeNull();
    expect(
      await getAuthorizedOrderDetails(db, { orderId, viewerUserId: "u_other" })
    ).toBeNull();

    // Authorized via workspace member RBAC -> allowed
    const ownerDetails = await getAuthorizedOrderDetails(db, {
      orderId,
      viewerUserId: "u_owner",
    });
    expect(ownerDetails).not.toBeNull();

    // Authorized via buyer capability token -> allowed
    const details = await getAuthorizedOrderDetails(db, { orderId, accessToken });
    expect(details).not.toBeNull();
    expect(details!.order.status).toBe("paid");
    expect(details!.entitlements[0]?.downloadPath).toMatch(/^\/api\/entitlements\//);
    expect(details!.shareProgress.unlocked).toBe(false);
    expect(details!.shareProgress.bonusTargetUrl).toBeNull();
    expect(JSON.stringify(details)).not.toContain("TOP_SECRET_");

    // Share-to-Unlock visits via POST /api/orders/share-visit
    const shareCode = details!.shareProgress.shareCode!;
    expect(shareCode).toMatch(/^sh_/);

    const visit1Res = await postShareVisitRoute(
      new Request("http://localhost:3000/api/orders/share-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareCode }),
      })
    );
    expect(visit1Res.status).toBe(200);
    const visit1Data = await visit1Res.json();
    expect(visit1Data.shareCount).toBe(1);
    expect(visit1Data.unlocked).toBe(false);
    expect(visit1Data.bonusTargetUrl).toBeNull();

    const visit2Res = await postShareVisitRoute(
      new Request("http://localhost:3000/api/orders/share-visit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shareCode, visitorHash: "visitor_two" }),
      })
    );
    expect(visit2Res.status).toBe(200);
    const visit2Data = await visit2Res.json();
    expect(visit2Data.shareCount).toBe(2);
    expect(visit2Data.unlocked).toBe(true);
    expect(visit2Data.bonusTargetUrl).toBe("https://vault.example.com/secret-unlocked-bonus");

    // Verified buyer review via POST /api/orders/[orderId]/review
    const reviewRes = await postOrderReviewRoute(
      new Request(`http://localhost:3000/api/orders/${orderId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerEmail: "priya.kapoor@example.com",
          rating: 5,
          quote: "Crystal clear 8-week progression, zero fluff!",
          accessToken,
        }),
      }),
      { params: Promise.resolve({ orderId }) }
    );
    expect(reviewRes.status).toBe(201);
    const reviewData = await reviewRes.json();
    expect(reviewData.review.maskedBuyer).toBe("p***@example.com");

    // Public storefront projection includes capabilities, sanitized fulfillment, and masked Proof Wall
    const storefront = await getPublicStorefrontByHandle(db, "@ananya");
    expect(storefront).not.toBeNull();
    expect(storefront!.paymentCapabilities).toEqual({
      hasUpi: true,
      hasGateway: true,
      gatewayRailType: "razorpay_byo",
      hasSandbox: true,
    });
    const mainPub = storefront!.products.find((p) => p.id === mainProdId)!;
    expect(mainPub.geoPppUsdMinor).toBe(1900);
    expect(mainPub.pwywMinMinor).toBe(50000);
    expect(mainPub.taxRateBps).toBe(1800);
    expect(mainPub.bumpProductId).toBe(bumpProdId);
    expect(mainPub.bumpDiscountBps).toBe(5000);
    expect(mainPub.fulfillmentJson).toEqual({
      bonusTitle: "Private Warmup Vault",
      shareThreshold: 2,
    });
    expect(storefront!.reviews).toHaveLength(1);
    expect(storefront!.reviews[0]?.maskedBuyer).toBe("p***@example.com");
    const serializedStore = JSON.stringify(storefront);
    expect(serializedStore).not.toContain("TOP_SECRET_");
    expect(serializedStore).not.toContain("secret-unlocked-bonus");
    expect(serializedStore).not.toContain("strength-pack.pdf");
    expect(serializedStore).not.toContain("priya.kapoor@example.com");
  });
});
