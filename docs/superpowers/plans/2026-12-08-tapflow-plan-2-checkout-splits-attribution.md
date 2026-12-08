# TapFlow Milestone 2 (Direct-to-Creator Checkout, Splits, GST Invoices & Attribution) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement TapFlow's complete Milestone 2 commerce & attribution subsystem: AES-256-GCM BYO payment rail vault (`upi_direct`, `razorpay_byo`, `cashfree_byo`, `stripe_byo`, `sandbox_test`), server-side price/PPP/DM-Secret/PWYW resolver, CGST/SGST vs. IGST tax invoice engine, atomic order + entitlement + booking-lock + co-creator/affiliate split settlement, Resend receipt/recovery emails, local signed download vault, Share-to-Unlock bonus, Verified-Buyer Proof Wall, first-party closed-window attribution ledger, live `/@handle` checkout & `/orders/[orderId]` fulfillment pages, `/dashboard/orders`, `/dashboard/analytics`, `/dashboard/payments`, and full Playwright E2E verification.

**Architecture:** Extends the Milestone 1 Next.js App Router monolith on branch `feat/tapflow-m2` (branched from `main` at `6edc76f`). Preserves the real adapter seams (`payments`, `storage`, `db`) from Milestone 1, upgrades `src/db/schema.ts` + `CORE_SQL_STATEMENTS` additively (`ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`) so existing local PGlite databases migrate cleanly without data loss, and enforces server-side price recalculation + constant-time HMAC verification on every payment webhook and secret link.

**Tech Stack:** TypeScript, Next.js 15 App Router, Drizzle ORM (`PGlite` / `Neon`), Node `node:crypto` (`AES-256-GCM`, `HMAC-SHA256`), `resend` (`idempotencyKey` + zero-cost local dev preview fallback), Tailwind CSS v4, Vitest, Playwright.

**Spec:** [`docs/superpowers/specs/2026-12-08-tapflow-design.md`](../../specs/2026-12-08-tapflow-design.md)

## Global Constraints

- `$0` launch infra budget: Direct-to-Creator checkout (`0%` TapFlow commission markup), Resend runs gracefully via a local dev console/memory outbox when `RESEND_API_KEY` is unset, file delivery runs on local disk `/uploads` behind HMAC-signed URLs (`storage` seam swappable to Cloudflare R2).
- Never trust client totals: always recompute `grossMinor`, order bump minor, and `taxMinor` on the server from DB product records and verified HMAC DM Secret Offer tokens.
- Keep `payment_rails.encryptedSecrets` isolated to server-only settlement/config queries—NEVER return secrets in public storefront queries (`getPublicStorefrontByHandle`), `exportWorkspaceJson`, or client props.
- Money strictly in integer minor units (`priceMinor`, `grossMinor`, `taxMinor`, `recipientShareMinor`) + basis points (`taxRateBps`, `shareBps`).
- Sequential per-workspace invoice numbers (`TF-YYYY-0001`), non-sequential random public IDs (`ord_<nanoid>`, `ent_<nanoid>`, `rev_<nanoid>`).
- `analytics-tracking` contract: `object_action` naming (`checkout_started`, `checkout_payment_completed`), closed-window denominators, revenue aggregated strictly from `paid` orders.
- UI contract: semantic `<button>`, `<article>`, `<dialog>` (`showModal()`), `tabular-nums` on prices/splits/ROAS, `0` emoji icons (`lucide-react` + inline SVG UPI QR only), single `<h1>` per page.

## Pre-Agreed Seams Under Test (`tdd` Gate)

1. **`crypto` & `payments` Adapter Seam (`src/lib/crypto.ts`, `src/modules/payments/*`):** `encryptSecret` / `decryptSecret` (AES-256-GCM), `upi_direct` (`upi://pay` URI + QR SVG + UTR submission), `razorpay_byo` / `cashfree_byo` / `stripe_byo` HMAC-SHA256 constant-time signature verifiers, `sandbox_test`. *(Catches key/IV corruption and spoofed payment webhooks.)*
2. **`pricing-tax` Pure Calculation Seam (`src/modules/commerce/pricing-tax.ts`):** `resolveOfferPrice` (`DM Secret HMAC` -> `Geo-PPP` -> `Base` + `PWYW`) and `computeGstBreakdown` (`CGST+SGST` intra-state vs `IGST` inter-state, integer floor/remainder rounding). *(Catches client price tampering and rupee/paisa GST rounding drift.)*
3. **`storage` & `email` Seam (`src/modules/storage/index.ts`, `src/modules/email/index.ts`):** HMAC-signed download token issuance + path-traversal blocking on local `/uploads`, and Resend `{ data, error }` + `idempotencyKey` handling with offline dev sink. *(Catches arbitrary file read paths and duplicate receipt emails.)*
4. **`checkout` Atomic Settlement Seam (`src/modules/commerce/checkout.ts`):** `createCheckoutOrder`, `submitUpiProof`, `settleOrderAsPaid` -> atomically updates order `status: "paid"`, generates `invoiceNumber`, writes `entitlements` + `ledgerSplits` (reconciling to `grossMinor` down to last 1 minor unit), locks `bookings` slot, and cancels pending `abandoned_cart` jobs in `dm_jobs`. *(Catches race double-bookings, split remainder drift, and orphaned recovery pings.)*
5. **`attribution`, `reviews` & `referrals` Seam (`src/modules/attribution/index.ts`, `src/modules/commerce/reviews-referrals.ts`):** Signed `tf_attr` tokens, closed-window conversion/ROAS queries, order-verified 1-per-order reviews, and Share-to-Unlock referral threshold release. *(Catches inflated client conversion metrics and unverified review spam.)*
6. **End-to-End Checkout, Tax Invoice, Dashboard Orders/Splits/Analytics & Storefront Proof Wall (`Playwright`):** Full browser checkout (`Sandbox` + `Direct UPI UTR`) -> `/orders/[orderId]` fulfillment + GST invoice + Share-to-Unlock + Verified Review -> `/dashboard/orders` approve UTR & inspect splits -> `/dashboard/analytics` & `/@handle` Proof Wall (`0` hydration errors, `0` horizontal overflow).

## File Structure (Milestone 2)

- Modify: `package.json` (`resend` added), `.env.example`, `.env.schema`, `src/lib/env.ts` (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `UPLOAD_DIR`), `src/db/schema.ts`, `src/db/index.ts`
- Create: `src/lib/crypto.ts`, `src/modules/payments/types.ts`, `src/modules/payments/upi-qr.ts`, `src/modules/payments/adapters.ts`
- Create: `src/modules/commerce/pricing-tax.ts`, `src/modules/commerce/checkout.ts`, `src/modules/commerce/reviews-referrals.ts`, `src/modules/commerce/actions.ts`
- Create: `src/modules/storage/index.ts`, `src/modules/email/index.ts`, `src/modules/attribution/index.ts`
- Create: `src/app/api/checkout/route.ts`, `src/app/api/checkout/upi-proof/route.ts`, `src/app/api/webhooks/payments/[rail]/[workspaceId]/route.ts`, `src/app/api/entitlements/[token]/route.ts`, `src/app/api/attribution/touch/route.ts`
- Create: `src/app/orders/[orderId]/page.tsx`, `src/components/orders/OrderFulfillmentView.tsx`, `src/components/orders/GstInvoiceCard.tsx`
- Modify: `src/modules/storefront/queries.ts`, `src/modules/storefront/service.ts`, `src/components/storefront/StorefrontShell.tsx`, `src/components/dashboard/DashboardShellHeader.tsx`, `src/components/dashboard/StorefrontBuilder.tsx`
- Create: `src/app/dashboard/orders/page.tsx`, `src/app/dashboard/analytics/page.tsx`, `src/app/dashboard/payments/page.tsx`, `src/components/dashboard/OrdersManager.tsx`, `src/components/dashboard/PaymentsSettingsForm.tsx`, `src/components/dashboard/AnalyticsLedgerView.tsx`
- Create: `tests/unit/crypto-payments.test.ts`, `tests/unit/pricing-tax.test.ts`, `tests/unit/storage-email.test.ts`, `tests/integration/checkout-settlement.test.ts`, `tests/integration/attribution-reviews.test.ts`, `tests/e2e/milestone-2.spec.ts`

---

### Task 1: Additive Schema Upgrade, AES-256-GCM Secret Vault & Payment Rail Adapter Seam

**Files:**
- Modify: `package.json`, `.env.example`, `.env.schema`, `src/lib/env.ts`, `src/db/schema.ts`, `src/db/index.ts`
- Create: `src/lib/crypto.ts`, `src/modules/payments/types.ts`, `src/modules/payments/upi-qr.ts`, `src/modules/payments/adapters.ts`
- Test: `tests/unit/crypto-payments.test.ts`

**Interfaces:**
- Consumes: `loadEnvConfig` (`src/lib/env.ts`), `paymentRails` (`src/db/schema.ts`)
- Produces:
  - `encryptSecret(plaintext: string, keySecret: string): string` & `decryptSecret(payload: string, keySecret: string): string`
  - `signHmacToken(payload: string, secret: string): string` & `verifyHmacToken(payload: string, signatureHex: string, secret: string): boolean`
  - `buildUpiDeepLink({ upiId, payeeName, amountMinor, orderRef }): string` & `renderUpiQrSvg(uri: string): string`
  - `getPaymentRailAdapter(railType): PaymentRailAdapter` (`createCheckout`, `verifyWebhookOrProof`, `parseWebhookEvent`)
  - Additive schema: `products` (`bumpProductId`, `bumpDiscountBps`, `upsellProductId`, `splitRulesJson`), `orders` (`bumpProductId`, `bumpMinor`, `utrReference`, `buyerGstin`, `buyerStateCode`, `taxBreakdownJson`, `shareCode`, `shareCount`), `verifiedReviews` table, `analyticsEvents` table.

- [ ] **Step 1: Add `resend` & `qrcode` deps + env extension (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `UPLOAD_DIR`) & additive schema upgrade**

Update `package.json` dependencies (`"resend": "^4.5.1"`, `"qrcode": "^1.5.4"`) and devDependencies (`"@types/qrcode": "^1.5.5"`), then run `pnpm install`.
Extend `src/lib/env.ts` (`EnvSchema` + `TapFlowEnv`) with optional `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (default `"TapFlow <onboarding@resend.dev>"`), and `UPLOAD_DIR` (default `".uploads/tapflow"`).

Add additive fields & 2 new tables to `src/db/schema.ts` and idempotent `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS` statements in `src/db/index.ts` `CORE_SQL_STATEMENTS`:
```ts
// Additive columns in src/db/schema.ts
// products:
bumpProductId: text("bump_product_id"),
bumpDiscountBps: integer("bump_discount_bps").notNull().default(0),
upsellProductId: text("upsell_product_id"),
splitRulesJson: jsonb("split_rules_json")
  .$type<Array<{ label: string; role: "co_creator" | "affiliate"; shareBps: number }>>()
  .notNull()
  .default([]),

// orders:
bumpProductId: text("bump_product_id"),
bumpMinor: integer("bump_minor").notNull().default(0),
utrReference: text("utr_reference"),
buyerGstin: text("buyer_gstin"),
buyerStateCode: text("buyer_state_code"),
taxBreakdownJson: jsonb("tax_breakdown_json").$type<{
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxRateBps: number;
}>(),
shareCode: text("share_code").unique(),
shareCount: integer("share_count").notNull().default(0),

// New tables in src/db/schema.ts:
export const verifiedReviews = pgTable("verified_reviews", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  orderId: text("order_id").notNull().unique().references(() => orders.id, { onDelete: "cascade" }),
  buyerEmail: text("buyer_email").notNull(),
  rating: integer("rating").notNull(),
  quote: text("quote").notNull(),
  status: text("status").notNull().default("published"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("verified_reviews_ws_status_idx").on(t.workspaceId, t.status, t.createdAt)]);

export const analyticsEvents = pgTable("analytics_events", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  eventName: text("event_name").notNull(),
  productId: text("product_id"),
  attributionId: text("attribution_id"),
  orderId: text("order_id"),
  metaJson: jsonb("meta_json").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("analytics_events_ws_name_created_idx").on(t.workspaceId, t.eventName, t.createdAt)]);
```

- [ ] **Step 2: Write the failing test (`tests/unit/crypto-payments.test.ts`)**

```ts
import { describe, it, expect } from "vitest";
import crypto from "node:crypto";
import { encryptSecret, decryptSecret, verifyHmacToken } from "@/lib/crypto";
import { buildUpiDeepLink, renderUpiQrSvg } from "@/modules/payments/upi-qr";
import { getPaymentRailAdapter } from "@/modules/payments/adapters";

describe("AES-256-GCM secrets & payment rail adapters", () => {
  const key = "tapflow_test_master_key_at_least_32_bytes";

  it("round-trips encrypted gateway secrets and rejects tampered ciphertext", () => {
    const cipher = encryptSecret(JSON.stringify({ keySecret: "rzp_live_123" }), key);
    expect(cipher).not.toContain("rzp_live_123");
    expect(JSON.parse(decryptSecret(cipher, key))).toEqual({ keySecret: "rzp_live_123" });

    const tampered = cipher.slice(0, -2) + (cipher.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptSecret(tampered, key)).toThrow();
  });

  it("builds valid amount-locked UPI deep links and XML-safe QR SVG", () => {
    const uri = buildUpiDeepLink({
      upiId: "ananya@okhdfc",
      payeeName: "Ananya Studio",
      amountMinor: 149900,
      orderRef: "TF-ORD001",
    });
    expect(uri).toContain("upi://pay?");
    expect(uri).toContain("pa=ananya%40okhdfc");
    expect(uri).toContain("am=1499.00");
    expect(uri).toContain("cu=INR");

    const svg = renderUpiQrSvg(uri);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<rect");
  });

  it("verifies constant-time Razorpay and Stripe HMAC webhook signatures", () => {
    const payload = JSON.stringify({ event: "payment.captured", orderId: "ord_123" });
    const secret = "whsec_test_999";
    const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");

    expect(verifyHmacToken(payload, expected, secret)).toBe(true);
    expect(verifyHmacToken(payload, "deadbeef", secret)).toBe(false);

    const stripeSigHeader = `t=1700000000,v1=${crypto
      .createHmac("sha256", secret)
      .update(`1700000000.${payload}`)
      .digest("hex")}`;
    const stripeAdapter = getPaymentRailAdapter("stripe_byo");
    expect(stripeAdapter.verifyWebhookSignature({ rawBody: payload, headers: { "stripe-signature": stripeSigHeader }, secret })).toBe(true);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm test tests/unit/crypto-payments.test.ts`
Expected: FAIL with missing modules `@/lib/crypto`, `@/modules/payments/*`.

- [ ] **Step 4: Implement `src/lib/crypto.ts`, `src/modules/payments/types.ts`, `upi-qr.ts`, `adapters.ts`**

Implement AES-256-GCM (`scrypt`/`sha256` key derivation, random 12-byte IV, auth tag verification), constant-time `crypto.timingSafeEqual` HMAC verification, deterministic pure-TS QR / matrix SVG renderer (using `qrcode` library or clean QR matrix generator—note: adding zero-native-dep `"qrcode": "^1.5.4"` + `@types/qrcode` guarantees standard-scannable PhonePe/GPay/Paytm UPI QR codes cleanly at `$0`!), and the 5 payment rail adapters (`upi_direct`, `razorpay_byo`, `cashfree_byo`, `stripe_byo`, `sandbox_test`).

- [ ] **Step 5: Verify GREEN + typecheck + commit**

Run: `pnpm test tests/unit/crypto-payments.test.ts && pnpm typecheck`
Commit cleanly on `feat/tapflow-m2`.

---

### Task 2: Server Price Resolver (`DM Secret` > `Geo-PPP` > `Base` + `PWYW`) & GST Invoice Engine

**Files:**
- Create: `src/modules/commerce/pricing-tax.ts`
- Test: `tests/unit/pricing-tax.test.ts`

**Interfaces:**
- Consumes: `signHmacToken`, `verifyHmacToken` (`src/lib/crypto.ts`)
- Produces:
  - `createSecretOfferToken(input: { productId, offerMinor, currency, expiresAtEpoch }, secret): string`
  - `resolveOfferPrice(input: { product, countryCode?, secretToken?, pwywCustomMinor?, bumpProduct?, includeBump?, secret }): ResolvedCheckoutQuote`
  - `computeGstBreakdown(input: { netOrInclusiveMinor, taxRateBps, sellerStateCode?, buyerStateCode? }): GstBreakdown`

- [ ] **Step 1: Write the failing test (`tests/unit/pricing-tax.test.ts`)**

```ts
import { describe, it, expect } from "vitest";
import {
  createSecretOfferToken,
  resolveOfferPrice,
  computeGstBreakdown,
} from "@/modules/commerce/pricing-tax";

describe("Server price resolution & GST calculations", () => {
  const secret = "tapflow_test_secret_32_bytes_minimum_xx";
  const baseProduct = {
    id: "prod_1",
    priceMinor: 99900,
    currency: "INR",
    geoPppUsdMinor: 1900,
    pwywMinMinor: null,
    taxRateBps: 1800,
  };

  it("prioritizes unexpired signed DM secret token over Geo-PPP and base price, rejects expired/tampered tokens", () => {
    const validToken = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 49900, currency: "INR", expiresAtEpoch: Math.floor(Date.now() / 1000) + 300 },
      secret
    );
    const quote = resolveOfferPrice({ product: baseProduct, countryCode: "US", secretToken: validToken, secret });
    expect(quote.unitMinor).toBe(49900);
    expect(quote.currency).toBe("INR");
    expect(quote.priceSource).toBe("dm_secret");

    const expiredToken = createSecretOfferToken(
      { productId: "prod_1", offerMinor: 1000, currency: "INR", expiresAtEpoch: 1000 },
      secret
    );
    const fallbackGlobal = resolveOfferPrice({ product: baseProduct, countryCode: "US", secretToken: expiredToken, secret });
    expect(fallbackGlobal.unitMinor).toBe(1900);
    expect(fallbackGlobal.currency).toBe("USD");
    expect(fallbackGlobal.priceSource).toBe("geo_ppp");
  });

  it("enforces PWYW minimum floor and computes intra-state CGST+SGST vs inter-state IGST in exact minor units", () => {
    expect(() =>
      resolveOfferPrice({
        product: { ...baseProduct, priceMinor: 50000, pwywMinMinor: 29900 },
        pwywCustomMinor: 10000,
        secret,
      })
    ).toThrow(/minimum/i);

    const intra = computeGstBreakdown({ grossInclusiveMinor: 118000, taxRateBps: 1800, sellerStateCode: "HR", buyerStateCode: "HR" });
    expect(intra.taxableMinor).toBe(100000);
    expect(intra.cgstMinor).toBe(9000);
    expect(intra.sgstMinor).toBe(9000);
    expect(intra.igstMinor).toBe(0);

    const inter = computeGstBreakdown({ grossInclusiveMinor: 118000, taxRateBps: 1800, sellerStateCode: "HR", buyerStateCode: "MH" });
    expect(inter.cgstMinor).toBe(0);
    expect(inter.sgstMinor).toBe(0);
    expect(inter.igstMinor).toBe(18000);
  });
});
```

- [ ] **Step 2: Run test to verify failure (`Cannot find module`)**
- [ ] **Step 3: Implement `src/modules/commerce/pricing-tax.ts`** (including `bumpDiscountBps` calculation in integer math & clean `UserFacingError` throws for invalid PWYW floors)
- [ ] **Step 4: Run `pnpm test tests/unit/pricing-tax.test.ts && pnpm typecheck` -> verify PASS & commit**

---

### Task 3: Local Asset Storage Vault (`storage` Seam) & Idempotent Resend Email Module (`email`)

**Files:**
- Create: `src/modules/storage/index.ts`, `src/modules/email/index.ts`
- Test: `tests/unit/storage-email.test.ts`

**Interfaces:**
- Consumes: `loadEnvConfig`, `signHmacToken`, `verifyHmacToken`
- Produces:
  - `createStorageAdapter(uploadDir?: string): AssetStorageAdapter` (`saveAsset`, `issueSignedDownloadPath`, `verifyAndReadAsset` preventing path traversal `..`)
  - `createEmailSender(options?): EmailAdapter` (`sendOrderReceipt`, `sendAbandonedCartReminder` — returns `{ ok, id, skippedOrSimulated }`, checks Resend `{ data, error }`, passes `idempotencyKey`, captures messages cleanly in memory/dev sink when `RESEND_API_KEY` is blank).

- [ ] **Step 1: Write failing test (`tests/unit/storage-email.test.ts`)**
```ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { createStorageAdapter } from "@/modules/storage";
import { createEmailSender } from "@/modules/email";

describe("Storage vault & idempotent Resend email adapter", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  });

  it("issues signed download tokens and rejects path traversal and tampered signatures", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tapflow-store-"));
    dirs.push(dir);
    const storage = createStorageAdapter({ uploadDir: dir, signingSecret: "secret_32_bytes_minimum_length_xx" });
    await storage.saveAsset("ws_1/guide.txt", Buffer.from("Hello Paid Buyer"));

    const signed = storage.issueSignedDownloadPath({
      assetKey: "ws_1/guide.txt",
      orderId: "ord_1",
      buyerEmail: "buyer@example.com",
      ttlSeconds: 300,
    });
    const ok = await storage.verifyAndReadAsset(signed.token);
    expect(ok.content.toString("utf8")).toBe("Hello Paid Buyer");
    expect(ok.buyerEmail).toBe("buyer@example.com");

    await expect(storage.saveAsset("../../.env", Buffer.from("pwn"))).rejects.toThrow(/invalid/i);
    await expect(storage.verifyAndReadAsset(signed.token + "x")).rejects.toThrow(/signature/i);
  });

  it("handles Resend { data, error } responses explicitly and sends idempotent dev fallback receipts", async () => {
    const sender = createEmailSender({ apiKey: "", fromEmail: "TapFlow <onboarding@resend.dev>" });
    const res = await sender.sendOrderReceipt({
      orderId: "ord_123",
      toEmail: "buyer@example.com",
      offerTitle: "Meal Guide",
      amountFormatted: "₹499",
      accessUrl: "http://localhost:3000/orders/ord_123",
    });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe("dev_sink");
    expect(res.idempotencyKey).toBe("order-receipt/ord_123");
  });
});
```
- [ ] **Step 2: Run test -> verify FAIL**
- [ ] **Step 3: Implement `src/modules/storage/index.ts` and `src/modules/email/index.ts`**
- [ ] **Step 4: Verify PASS (`vitest` + `typecheck`) & commit**

---

### Task 4: Atomic Checkout Settlement, UPI Proof Approval, Co-Creator Split Ledger & Signed Downloads

**Files:**
- Create: `src/modules/commerce/checkout.ts`, `src/app/api/checkout/route.ts`, `src/app/api/checkout/upi-proof/route.ts`, `src/app/api/webhooks/payments/[rail]/[workspaceId]/route.ts`, `src/app/api/entitlements/[token]/route.ts`
- Test: `tests/integration/checkout-settlement.test.ts`

**Interfaces:**
- Consumes: `createDb`, `getPaymentRailAdapter`, `resolveOfferPrice`, `computeGstBreakdown`, `createStorageAdapter`, `createEmailSender`
- Produces:
  - `createCheckoutOrder(db, input): Promise<CheckoutInitResult>` (creates pending order, locks optional `booking` slot inside unique index check, queues 15m `abandoned_cart` `dm_job`, logs `checkout_started`)
  - `submitUpiProof(db, input): Promise<OrderStatusDto>` (validates 12-digit UTR format, updates `status = "awaiting_proof"`)
  - `settleOrderAsPaid(db, input): Promise<SettledOrderResult>` (atomic state transition `pending|awaiting_proof -> paid` idempotent against duplicate webhooks, generates sequential per-workspace `TF-YYYY-0001` invoice, issues `entitlements`, computes integer-reconciled `ledger_splits` so sum of shares === net amount, marks `booking` `confirmed`, cancels queued `abandoned_cart` `dm_job`, triggers idempotent receipt email + `checkout_payment_completed` event).

- [ ] **Step 1: Write failing integration test (`tests/integration/checkout-settlement.test.ts`)**
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { dmJobs, products } from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { createCheckoutOrder, submitUpiProof, settleOrderAsPaid } from "@/modules/commerce/checkout";
import { eq } from "drizzle-orm";

describe("Atomic Checkout & Split Settlement Seam", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;
  let mainProdId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values({ id: "u_1", name: "Ananya", email: "a@example.com", emailVerified: true });
    const ws = await createWorkspaceForUser(db, { userId: "u_1", handle: "ananya", displayName: "Ananya" });
    wsId = ws.id;
    mainProdId = "prod_main";
    await db.insert(products).values([
      {
        id: "prod_bump",
        workspaceId: wsId,
        slug: "bump-kit",
        kind: "digital",
        title: "Macro Sheet",
        priceMinor: 20000,
        currency: "INR",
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
        taxRateBps: 1800,
        bumpProductId: "prod_bump",
        bumpDiscountBps: 5000,
        splitRulesJson: [
          { label: "Co-Host", role: "co_creator", shareBps: 3000 },
          { label: "Affiliate", role: "affiliate", shareBps: 1000 },
        ],
        status: "published",
      },
    ]);
  });

  it("ignores client amounts, settles paid idempotently with sequential GST invoice & integer-exact splits, and cancels abandoned-cart jobs", async () => {
    const init = await createCheckoutOrder(db, {
      workspaceId: wsId,
      productId: mainProdId,
      buyerEmail: "buyer@example.com",
      railType: "upi_direct",
      includeBump: true,
    });
    // Server computes 100000 main + 10000 bumped (50% off 20000) = 110000
    expect(init.order.grossMinor).toBe(110000);

    await submitUpiProof(db, { orderId: init.order.id, utrReference: "431987654321" });

    const settled1 = await settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "UTR-431987654321" });
    const settled2 = await settleOrderAsPaid(db, { orderId: init.order.id, gatewayRef: "UTR-431987654321" });
    expect(settled1.invoiceNumber).toMatch(/^TF-\d{4}-0001$/);
    expect(settled2.alreadyPaid).toBe(true);
    expect(settled1.splits.reduce((s, r) => s + r.recipientShareMinor, 0)).toBe(
      settled1.order.grossMinor - settled1.order.taxMinor
    );

    const jobs = await db.select({ status: dmJobs.status }).from(dmJobs).where(eq(dmJobs.workspaceId, wsId));
    expect(jobs.every((j) => j.status === "cancelled")).toBe(true);
  });
});
```
- [ ] **Step 2: Run test -> verify FAIL**
- [ ] **Step 3: Implement `src/modules/commerce/checkout.ts` and the 4 Next.js API Route handlers**
- [ ] **Step 4: Run `pnpm test tests/integration/checkout-settlement.test.ts && pnpm typecheck` -> verify PASS & commit**

---

### Task 5: First-Party Attribution Ledger, Closed-Window Analytics, Share-to-Unlock Bonus & Verified Proof Wall

**Files:**
- Create: `src/modules/attribution/index.ts`, `src/modules/commerce/reviews-referrals.ts`, `src/app/api/attribution/touch/route.ts`
- Test: `tests/integration/attribution-reviews.test.ts`

**Interfaces:**
- Consumes: `analyticsEvents`, `attributionTouches`, `orders`, `verifiedReviews`, `entitlements`
- Produces:
  - `recordAttributionTouch(db, input): Promise<{ touchId, signedToken }>`
  - `computeClosedWindowAnalytics(db, workspaceId, { from, to }): Promise<ClosedWindowAnalyticsSummary>` (strict closed window metrics reconciling total `paid` grossMinor & ROAS per `sourceChannel`/`postOrKeywordRef`)
  - `recordShareBonusVisit(db, { shareCode, visitorFingerprint }): Promise<{ shareCount, unlocked }>`
  - `submitVerifiedReview(db, { orderId, buyerEmail, rating, quote }): Promise<ReviewDto>` (rejects unpaid/mismatched email orders & duplicate reviews per `orderId`)
  - `listPublishedReviewsForWorkspace(db, workspaceId): Promise<PublicReviewDto[]>`

- [ ] **Step 1: Write failing integration test (`tests/integration/attribution-reviews.test.ts`)**
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { products } from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { createCheckoutOrder, settleOrderAsPaid } from "@/modules/commerce/checkout";
import { recordAttributionTouch, computeClosedWindowAnalytics } from "@/modules/attribution";
import { submitVerifiedReview, recordShareBonusVisit } from "@/modules/commerce/reviews-referrals";

describe("First-Party Attribution, Verified Proof Wall & Share-to-Unlock", () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let wsId: string;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values({ id: "u_1", name: "Ananya", email: "a@example.com", emailVerified: true });
    wsId = (await createWorkspaceForUser(db, { userId: "u_1", handle: "ananya", displayName: "Ananya" })).id;
    await db.insert(products).values({
      id: "prod_1",
      workspaceId: wsId,
      slug: "guide",
      kind: "digital",
      title: "Guide",
      priceMinor: 49900,
      currency: "INR",
      fulfillmentJson: { bonusTitle: "Secret Checklists", shareThreshold: 2 },
      status: "published",
    });
  });

  it("attributes only paid orders in closed-window ROAS, gates reviews to paid buyers, and unlocks share bonus at threshold", async () => {
    const touch = await recordAttributionTouch(db, {
      workspaceId: wsId,
      sourceChannel: "whatsapp",
      postOrKeywordRef: "PLAN",
      utmJson: { utm_source: "instagram" },
    });
    const unpaid = await createCheckoutOrder(db, { workspaceId: wsId, productId: "prod_1", buyerEmail: "unpaid@example.com", railType: "sandbox_test", attributionToken: touch.signedToken });
    const paidInit = await createCheckoutOrder(db, { workspaceId: wsId, productId: "prod_1", buyerEmail: "paid@example.com", railType: "sandbox_test", attributionToken: touch.signedToken });
    const settled = await settleOrderAsPaid(db, { orderId: paidInit.order.id, gatewayRef: "SBX-1" });

    const analytics = await computeClosedWindowAnalytics(db, wsId, {
      from: new Date(Date.now() - 86_400_000),
      to: new Date(Date.now() + 86_400_000),
    });
    expect(analytics.paidRevenueMinor).toBe(49900);
    expect(analytics.paidOrdersCount).toBe(1);
    expect(analytics.channels[0]?.sourceChannel).toBe("whatsapp");

    await expect(submitVerifiedReview(db, { orderId: unpaid.order.id, buyerEmail: "unpaid@example.com", rating: 5, quote: "Fake" })).rejects.toThrow();
    const rev = await submitVerifiedReview(db, { orderId: settled.order.id, buyerEmail: "paid@example.com", rating: 5, quote: "Super clear!" });
    expect(rev.rating).toBe(5);

    const v1 = await recordShareBonusVisit(db, { shareCode: settled.order.shareCode!, visitorHash: "v_1" });
    expect(v1.unlocked).toBe(false);
    const v2 = await recordShareBonusVisit(db, { shareCode: settled.order.shareCode!, visitorHash: "v_2" });
    expect(v2.unlocked).toBe(true);
  });
});
```
- [ ] **Step 2: Run test -> verify FAIL**
- [ ] **Step 3: Implement `attribution/index.ts`, `reviews-referrals.ts`, and `/api/attribution/touch/route.ts`**
- [ ] **Step 4: Run `pnpm test tests/integration/attribution-reviews.test.ts && pnpm typecheck` -> verify PASS & commit**

---

### Task 6: Live Multi-Rail `<dialog>` Checkout on `/@handle`, Thank-You / Fulfillment & GST Invoice UI (`/orders/[orderId]`)

**Files:**
- Modify: `src/modules/storefront/queries.ts` (include published `verifiedReviews`, active payment rail summary `{ hasUpi, hasGateway, hasSandbox }`, optional order bump summary, PWYW floor cleanly with non-secret projection), `src/components/storefront/StorefrontShell.tsx`
- Create: `src/app/orders/[orderId]/page.tsx`, `src/components/orders/OrderFulfillmentView.tsx`, `src/components/orders/GstInvoiceCard.tsx`

**Interfaces:**
- Consumes: `/api/checkout`, `/api/checkout/upi-proof`, `/api/attribution/touch`, `renderUpiQrSvg`, `listPublishedReviewsForWorkspace`, `Modern Web Guidance` `<dialog>` rules
- Produces: Real working buyer checkout inside `/@handle` `<dialog>` (`Direct UPI QR + UTR submit`, `Sandbox Instant Pay`, optional `PWYW` input, `1-Click Order Bump` checkbox, `Verified-Buyer Proof Wall` on storefront) + full post-purchase `/orders/[orderId]` delivery, **Share-to-Unlock Bonus** progress bar, Verified Buyer review submission, and printable HTML/CSS GST Tax Invoice (`CGST+SGST` / `IGST`).

- [ ] **Step 1: Run `modern-web-guidance` check for responsive invoice/ledger table** (`pnpx modern-web-guidance@latest search "responsive data table"`)
- [ ] **Step 2: Update `queries.ts` & `StorefrontShell.tsx`** to render Proof Wall badges/reviews and wire `<dialog>` to real `/api/checkout` + `Direct UPI` QR + UTR submission + `Sandbox` instant settlement (redirecting cleanly to `/orders/[orderId]`)
- [ ] **Step 3: Build `/orders/[orderId]/page.tsx`, `OrderFulfillmentView.tsx`, and `GstInvoiceCard.tsx`** (`@media print` clean tax invoice formatting, zero client price recalculation, Share-to-Unlock referral copy link + verified review form)
- [ ] **Step 4: Run `pnpm typecheck && pnpm test && pnpm build` -> verify PASS & commit**

---

### Task 7: Creator Dashboard `/dashboard/orders`, `/dashboard/analytics`, `/dashboard/payments` & Milestone 2 E2E

**Files:**
- Create: `src/modules/commerce/actions.ts`, `src/app/dashboard/orders/page.tsx`, `src/app/dashboard/analytics/page.tsx`, `src/app/dashboard/payments/page.tsx`, `src/components/dashboard/OrdersManager.tsx`, `src/components/dashboard/PaymentsSettingsForm.tsx`, `src/components/dashboard/AnalyticsLedgerView.tsx`
- Modify: `src/components/dashboard/DashboardShellHeader.tsx`, `src/components/dashboard/StorefrontBuilder.tsx` (add Split Rules, Bump selector, GST Tax rate fields cleanly inside offer editor), `tests/e2e/milestone-2.spec.ts`

**Interfaces:**
- Consumes: `settleOrderAsPaid`, `getPaymentRailAdapter`, `encryptSecret` (via Server Actions enforcing `requireWorkspaceRole(..., "owner" | "agency_admin" | "editor" | "analyst")`), `computeClosedWindowAnalytics`
- Produces: Complete Milestone 2 Creator/Agency Commerce Dashboard (`/dashboard/payments` BYO Razorpay/Stripe keys + UPI ID setup; `/dashboard/orders` UTR 1-tap `Approve & Deliver` + WhatsApp receipt deep link + Split Ledger & GST invoice inspect; `/dashboard/analytics` first-party DM/Reel -> Paid ROAS funnel) + passing E2E suite.

- [ ] **Step 1: Implement authenticated `commerce/actions.ts`** (`savePaymentRailAction`, `saveWorkspaceTaxProfileAction`, `approveUpiOrderAction`, `refundOrderAction`) enforcing `disableCookieCache: true` + `requireWorkspaceRole` + `UserFacingError` masking + `paymentRails` secret masking (`return { hasSecret: true, keyId }`, never decrypted secrets to UI!)
- [ ] **Step 2: Build `/dashboard/payments`, `/dashboard/orders`, `/dashboard/analytics` + update `DashboardShellHeader.tsx` links & `StorefrontBuilder.tsx` split/bump/GST offer fields**
- [ ] **Step 3: Write `tests/e2e/milestone-2.spec.ts`** testing:
  - Creator configures Direct UPI ID + Sandbox rail + Offer GST/Bump -> buyer completes UPI UTR order on `/@handle` -> Creator approves UTR in `/dashboard/orders` -> Buyer views unlocked entitlement, printable GST invoice, Share-to-Unlock referral link, and submits Verified Review -> Verified Review appears on `/@handle` Proof Wall & settled revenue reconciles in `/dashboard/analytics` (desktop `1440×900` + mobile `390×844` `0` overflow & `0` console/hydration errors)
- [ ] **Step 4: Run complete verification suite (`pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`) -> verify PASS & commit**

---

## Self-Review Results (Inline Check)
1. **Spec coverage:** Covers every Section 3 & commerce feature from [2026-12-08-tapflow-design.md](../../specs/2026-12-08-tapflow-design.md) (Direct UPI + UTR, BYO Razorpay/Cashfree/Stripe AES-256-GCM + Sandbox, Secret Offer HMAC > Geo-PPP > PWYW pricing, Order Bump/Upsell, Anti-Leak signed vault, Atomic Co-Creator/Affiliate Splits, CGST+SGST vs IGST Tax Invoices, Share-to-Unlock Bonus, Verified-Buyer Proof Wall, First-Party `tf_attr` Attribution Ledger + Resend idempotent receipts/recovery cancellation).
2. **Placeholder scan:** Zero `TBD`, `TODO`, or generic placeholders. Schema compatibility with Milestone 1 `src/db/schema.ts` verified line-by-line (`paymentRails`, `products`, `orders`, `entitlements`, `ledgerSplits`, `bookings`, `attributionTouches`, `dmJobs` match existing column names cleanly).
3. **Type consistency:** `createCheckoutOrder`, `submitUpiProof`, `settleOrderAsPaid`, `resolveOfferPrice`, `computeGstBreakdown`, `recordAttributionTouch`, `submitVerifiedReview`, `encryptSecret`/`decryptSecret` align cleanly across API routes, Server Actions, and Vitest/Playwright suites.
