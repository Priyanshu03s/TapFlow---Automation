import crypto from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  analyticsEvents,
  attributionTouches,
  bookingConfigs,
  bookings,
  coupons,
  dmJobs,
  entitlements,
  ledgerSplits,
  orders,
  paymentRails,
  products,
  workspaces,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import { formatMinorCurrency } from "@/lib/pricing";
import { evaluateCouponForCheckout, type EvaluatedCouponQuote } from "@/modules/audience/service";
import { computeGstBreakdown, resolveOfferPrice } from "@/modules/commerce/pricing-tax";
import { provisionCommunityAccessForOrder } from "@/modules/communities/service";
import { createEmailSender } from "@/modules/email";
import { getPaymentRailAdapter } from "@/modules/payments/adapters";
import type { CheckoutSessionResult, PaymentRailType } from "@/modules/payments/types";

export const PAYMENT_RAIL_TYPES = [
  "upi_direct",
  "razorpay_byo",
  "cashfree_byo",
  "stripe_byo",
  "sandbox_test",
] as const satisfies readonly PaymentRailType[];

const BPS_SCALE = 10_000;
const ABANDONED_CART_DELAY_MS = 15 * 60_000;
const DEFAULT_BOOKING_DURATION_MINUTES = 30;
const MAX_INVOICE_ATTEMPTS = 5;
const UTR_REGEX = /^[A-Za-z0-9]{12,22}$/;
const STATE_CODE_REGEX = /^[A-Z]{2}$/;
const GSTIN_REGEX = /^[0-9A-Z]{15}$/;
const EmailSchema = z.string().trim().email().max(254);

const WORKSPACE_CHECKOUT_COLUMNS = {
  id: workspaces.id,
  handle: workspaces.handle,
  displayName: workspaces.displayName,
  currencyDefault: workspaces.currencyDefault,
  taxProfileJson: workspaces.taxProfileJson,
};

const PRODUCT_CHECKOUT_COLUMNS = {
  id: products.id,
  workspaceId: products.workspaceId,
  slug: products.slug,
  kind: products.kind,
  title: products.title,
  priceMinor: products.priceMinor,
  currency: products.currency,
  geoPppUsdMinor: products.geoPppUsdMinor,
  pwywMinMinor: products.pwywMinMinor,
  taxRateBps: products.taxRateBps,
  bumpProductId: products.bumpProductId,
  bumpDiscountBps: products.bumpDiscountBps,
  upsellProductId: products.upsellProductId,
  splitRulesJson: products.splitRulesJson,
  fulfillmentJson: products.fulfillmentJson,
  status: products.status,
};

const PAYMENT_RAIL_PUBLIC_COLUMNS = {
  id: paymentRails.id,
  railType: paymentRails.railType,
  label: paymentRails.label,
  publicConfigJson: paymentRails.publicConfigJson,
  isDefault: paymentRails.isDefault,
  isLive: paymentRails.isLive,
};

const ORDER_COLUMNS = {
  id: orders.id,
  workspaceId: orders.workspaceId,
  productId: orders.productId,
  buyerEmail: orders.buyerEmail,
  buyerPhone: orders.buyerPhone,
  buyerUserId: orders.buyerUserId,
  railType: orders.railType,
  grossMinor: orders.grossMinor,
  taxMinor: orders.taxMinor,
  currency: orders.currency,
  status: orders.status,
  gatewayRef: orders.gatewayRef,
  invoiceNumber: orders.invoiceNumber,
  attributionId: orders.attributionId,
  bumpProductId: orders.bumpProductId,
  bumpMinor: orders.bumpMinor,
  utrReference: orders.utrReference,
  buyerGstin: orders.buyerGstin,
  buyerStateCode: orders.buyerStateCode,
  taxBreakdownJson: orders.taxBreakdownJson,
  shareCode: orders.shareCode,
  shareCount: orders.shareCount,
  couponId: orders.couponId,
  couponCode: orders.couponCode,
  discountMinor: orders.discountMinor,
  createdAt: orders.createdAt,
};

const LEDGER_SPLIT_COLUMNS = {
  id: ledgerSplits.id,
  orderId: ledgerSplits.orderId,
  workspaceId: ledgerSplits.workspaceId,
  recipientLabel: ledgerSplits.recipientLabel,
  recipientRole: ledgerSplits.recipientRole,
  shareBps: ledgerSplits.shareBps,
  recipientShareMinor: ledgerSplits.recipientShareMinor,
  currency: ledgerSplits.currency,
  settlementStatus: ledgerSplits.settlementStatus,
  createdAt: ledgerSplits.createdAt,
};

const ENTITLEMENT_COLUMNS = {
  id: entitlements.id,
  orderId: entitlements.orderId,
  workspaceId: entitlements.workspaceId,
  buyerEmail: entitlements.buyerEmail,
  productId: entitlements.productId,
  grantType: entitlements.grantType,
  accessTokenHash: entitlements.accessTokenHash,
  expiresAt: entitlements.expiresAt,
  revokedAt: entitlements.revokedAt,
  createdAt: entitlements.createdAt,
};

export type CheckoutOrderDto = {
  id: string;
  workspaceId: string;
  productId: string;
  buyerEmail: string;
  buyerPhone: string | null;
  buyerUserId: string | null;
  railType: string;
  grossMinor: number;
  taxMinor: number;
  currency: string;
  status: string;
  gatewayRef: string | null;
  invoiceNumber: string | null;
  attributionId: string | null;
  bumpProductId: string | null;
  bumpMinor: number;
  utrReference: string | null;
  buyerGstin: string | null;
  buyerStateCode: string | null;
  taxBreakdownJson: {
    taxableMinor: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    taxRateBps: number;
  } | null;
  shareCode: string | null;
  shareCount: number;
  couponId: string | null;
  couponCode: string | null;
  discountMinor: number;
  createdAt: Date;
};

export type CheckoutProductDto = {
  id: string;
  workspaceId: string;
  slug: string;
  kind: string;
  title: string;
  priceMinor: number;
  currency: string;
  taxRateBps: number;
  bumpProductId: string | null;
  bumpDiscountBps: number;
  upsellProductId: string | null;
  fulfillmentJson: {
    fileKey?: string;
    targetUrl?: string;
    bonusTitle?: string;
    shareThreshold?: number;
  };
  status: string;
};

export type LedgerSplitDto = {
  id: string;
  orderId: string;
  workspaceId: string;
  recipientLabel: string;
  recipientRole: string;
  shareBps: number;
  recipientShareMinor: number;
  currency: string;
  settlementStatus: string;
  createdAt: Date;
};

export type EntitlementDto = {
  id: string;
  orderId: string;
  workspaceId: string;
  buyerEmail: string;
  productId: string;
  grantType: string;
  accessTokenHash: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export interface CreateCheckoutOrderInput {
  workspaceId: string;
  productId: string;
  buyerEmail: string;
  buyerPhone?: string | null;
  buyerUserId?: string | null;
  railType: PaymentRailType;
  includeBump?: boolean;
  countryCode?: string | null;
  secretToken?: string | null;
  pwywCustomMinor?: number | null;
  buyerGstin?: string | null;
  buyerStateCode?: string | null;
  attributionToken?: string | null;
  bookingStartsAt?: Date | string | null;
  bookingDurationMinutes?: number | null;
  couponCode?: string | null;
}

export interface CheckoutInitResult {
  order: CheckoutOrderDto;
  product: CheckoutProductDto;
  paymentInit: CheckoutSessionResult;
  autoSettled?: boolean;
  appliedCoupon?: {
    code: string;
    discountMinor: number;
    discountLabel: string;
  } | null;
}

export interface SubmitUpiProofInput {
  orderId: string;
  utrReference: string;
  buyerEmail?: string;
}

export interface OrderStatusDto {
  id: string;
  orderId: string;
  workspaceId: string;
  status: string;
  railType: string;
  utrReference: string | null;
  grossMinor: number;
  currency: string;
}

export interface SettleOrderAsPaidInput {
  orderId: string;
  gatewayRef?: string;
  expectedAmountMinor?: number;
}

export interface SettledOrderResult {
  alreadyPaid: boolean;
  order: CheckoutOrderDto;
  invoiceNumber: string;
  splits: LedgerSplitDto[];
  entitlements: EntitlementDto[];
}

type SplitRule = { label: string; role: "co_creator" | "affiliate"; shareBps: number };

const settlementLocks = new WeakMap<object, Map<string, Promise<unknown>>>();

async function withWorkspaceSettlementLock<T>(
  db: TapFlowDb,
  workspaceId: string,
  fn: () => Promise<T>
): Promise<T> {
  let dbMap = settlementLocks.get(db as object);
  if (!dbMap) {
    dbMap = new Map();
    settlementLocks.set(db as object, dbMap);
  }

  const prev = dbMap.get(workspaceId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = prev.then(() => gate);
  dbMap.set(workspaceId, queued);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (dbMap.get(workspaceId) === queued) {
      dbMap.delete(workspaceId);
    }
  }
}

/**
 * Type guard checking whether a string matches one of TapFlow's supported payment rail identifiers.
 */
export function isPaymentRailType(value: string): value is PaymentRailType {
  return (PAYMENT_RAIL_TYPES as readonly string[]).includes(value);
}

function assertNonEmptyId(value: string, label: string): string {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) {
    throw new UserFacingError(`${label} is required`);
  }
  return clean;
}

function validateBuyerEmail(raw: string): string {
  const parsed = EmailSchema.safeParse(raw);
  if (!parsed.success) {
    throw new UserFacingError("A valid buyer email address is required");
  }
  return parsed.data;
}

function normalizeBuyerStateCode(raw?: string | null): string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  if (!STATE_CODE_REGEX.test(upper)) {
    throw new UserFacingError("Buyer state code must be a 2-letter state code");
  }
  return upper;
}

function normalizeBuyerGstin(raw?: string | null): string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const upper = trimmed.toUpperCase();
  if (!GSTIN_REGEX.test(upper)) {
    throw new UserFacingError("Buyer GSTIN must be a 15-character alphanumeric code");
  }
  return upper;
}

function normalizeOptionalString(raw?: string | null, maxLen = 64): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function parseBookingStartsAt(raw?: Date | string | null): Date | null {
  if (raw == null || raw === "") return null;
  const date = raw instanceof Date ? new Date(raw.getTime()) : new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new UserFacingError("Invalid booking start time");
  }
  return date;
}

function validateBookingDuration(raw?: number | null): number | null {
  if (raw == null) return null;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 5 || raw > 480) {
    throw new UserFacingError("Booking duration must be an integer between 5 and 480 minutes");
  }
  return raw;
}

function mapProductKindToGrantType(kind: string): "file" | "telegram" | "booking" | "course" {
  switch (kind) {
    case "booking_1on1":
      return "booking";
    case "course":
      return "course";
    case "community":
      return "telegram";
    default:
      return "file";
  }
}

function createSha256TokenHash(orderId: string, productId: string): string {
  const rawToken = `${orderId}:${productId}:${crypto.randomUUID()}`;
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function validateSplitRules(splitRules: SplitRule[]): { sumOtherBps: number } {
  let sumOtherBps = 0;
  for (const rule of splitRules) {
    if (!Number.isInteger(rule.shareBps) || rule.shareBps < 0 || rule.shareBps > BPS_SCALE) {
      throw new UserFacingError("Invalid split share basis points");
    }
    if (!rule.label?.trim()) {
      throw new UserFacingError("Split recipient label is required");
    }
    sumOtherBps += rule.shareBps;
  }
  if (sumOtherBps > BPS_SCALE) {
    throw new UserFacingError("Product split rules cannot exceed 10000 bps (100%)");
  }
  return { sumOtherBps };
}

async function getNextInvoiceSequence(
  db: TapFlowDb,
  workspaceId: string
): Promise<{ prefix: string; nextSeq: number }> {
  const year = new Date().getUTCFullYear();
  const prefix = `TF-${year}-`;
  const pattern = `^TF-${year}-[0-9]+$`;

  const [latest] = await db
    .select({ invoiceNumber: orders.invoiceNumber })
    .from(orders)
    .where(and(eq(orders.workspaceId, workspaceId), sql`${orders.invoiceNumber} ~ ${pattern}`))
    .orderBy(sql`length(${orders.invoiceNumber}) DESC`, desc(orders.invoiceNumber))
    .limit(1);

  let nextSeq = 1;
  if (latest?.invoiceNumber) {
    const parsed = Number.parseInt(latest.invoiceNumber.slice(prefix.length), 10);
    if (Number.isInteger(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }
  return { prefix, nextSeq };
}

async function fetchOrderSplits(db: TapFlowDb, orderId: string): Promise<LedgerSplitDto[]> {
  return db.select(LEDGER_SPLIT_COLUMNS).from(ledgerSplits).where(eq(ledgerSplits.orderId, orderId));
}

async function fetchOrderEntitlements(db: TapFlowDb, orderId: string): Promise<EntitlementDto[]> {
  return db.select(ENTITLEMENT_COLUMNS).from(entitlements).where(eq(entitlements.orderId, orderId));
}

async function resolveAttributionId(
  db: TapFlowDb,
  workspaceId: string,
  attributionToken?: string | null
): Promise<string | null> {
  const cleanToken = attributionToken?.trim();
  if (!cleanToken) return null;

  const [touch] = await db
    .select({ id: attributionTouches.id })
    .from(attributionTouches)
    .where(
      and(
        eq(attributionTouches.signedToken, cleanToken),
        eq(attributionTouches.workspaceId, workspaceId)
      )
    )
    .limit(1);
  return touch?.id ?? null;
}

async function reserveBookingSlot(
  db: TapFlowDb,
  params: {
    workspaceId: string;
    productId: string;
    orderId: string;
    buyerEmail: string;
    startsAt: Date;
    requestedDuration: number | null;
  }
): Promise<string> {
  let durationMinutes = params.requestedDuration;
  if (durationMinutes == null) {
    const [cfg] = await db
      .select({ durationMinutes: bookingConfigs.durationMinutes })
      .from(bookingConfigs)
      .where(
        and(
          eq(bookingConfigs.productId, params.productId),
          eq(bookingConfigs.workspaceId, params.workspaceId)
        )
      )
      .limit(1);
    durationMinutes = cfg?.durationMinutes ?? DEFAULT_BOOKING_DURATION_MINUTES;
  }

  const bookingId = `bk_${nanoid(16)}`;
  const endsAt = new Date(params.startsAt.getTime() + durationMinutes * 60_000);
  try {
    await db.insert(bookings).values({
      id: bookingId,
      workspaceId: params.workspaceId,
      productId: params.productId,
      orderId: params.orderId,
      buyerEmail: params.buyerEmail,
      startsAt: params.startsAt,
      endsAt,
      status: "pending_payment",
    });
    return bookingId;
  } catch (error) {
    if (isUniqueConstraintViolation(error, "bookings_active_slot_lock_idx")) {
      throw new UserFacingError("This time slot is already reserved.");
    }
    throw error;
  }
}

function buildLedgerSplitValues(
  order: CheckoutOrderDto,
  workspaceDisplayName: string,
  splitRules: SplitRule[],
  sumOtherBps: number
): Array<typeof ledgerSplits.$inferInsert> {
  const netMinor = order.grossMinor - order.taxMinor;
  const splitValues: Array<typeof ledgerSplits.$inferInsert> = [];
  let sumOtherShares = 0;

  for (const rule of splitRules) {
    const shareMinor = Math.floor((netMinor * rule.shareBps) / BPS_SCALE);
    sumOtherShares += shareMinor;
    splitValues.push({
      id: `spl_${nanoid(16)}`,
      orderId: order.id,
      workspaceId: order.workspaceId,
      recipientLabel: rule.label.trim(),
      recipientRole: rule.role,
      shareBps: rule.shareBps,
      recipientShareMinor: shareMinor,
      currency: order.currency,
      settlementStatus: "pending",
    });
  }

  const ownerShareBps = BPS_SCALE - sumOtherBps;
  const ownerShareMinor = netMinor - sumOtherShares;
  if (ownerShareBps > 0 || ownerShareMinor > 0 || splitValues.length === 0) {
    splitValues.push({
      id: `spl_${nanoid(16)}`,
      orderId: order.id,
      workspaceId: order.workspaceId,
      recipientLabel: workspaceDisplayName,
      recipientRole: "owner",
      shareBps: ownerShareBps,
      recipientShareMinor: ownerShareMinor,
      currency: order.currency,
      settlementStatus: "pending",
    });
  }

  return splitValues;
}

async function grantOrderEntitlements(
  db: TapFlowDb,
  order: CheckoutOrderDto,
  product: { id: string; kind: string }
): Promise<EntitlementDto[]> {
  const values: Array<typeof entitlements.$inferInsert> = [
    {
      id: `ent_${nanoid(16)}`,
      orderId: order.id,
      workspaceId: order.workspaceId,
      buyerEmail: order.buyerEmail,
      productId: product.id,
      grantType: mapProductKindToGrantType(product.kind),
      accessTokenHash: createSha256TokenHash(order.id, product.id),
    },
  ];

  if (order.bumpProductId) {
    const [bumpRow] = await db
      .select({ id: products.id, kind: products.kind })
      .from(products)
      .where(
        and(eq(products.id, order.bumpProductId), eq(products.workspaceId, order.workspaceId))
      )
      .limit(1);

    if (bumpRow) {
      values.push({
        id: `ent_${nanoid(16)}`,
        orderId: order.id,
        workspaceId: order.workspaceId,
        buyerEmail: order.buyerEmail,
        productId: bumpRow.id,
        grantType: mapProductKindToGrantType(bumpRow.kind),
        accessTokenHash: createSha256TokenHash(order.id, bumpRow.id),
      });
    }
  }

  return db.insert(entitlements).values(values).returning();
}

async function applySettledSideEffects(db: TapFlowDb, order: CheckoutOrderDto): Promise<void> {
  await db
    .update(bookings)
    .set({ status: "confirmed" })
    .where(
      and(
        eq(bookings.orderId, order.id),
        eq(bookings.workspaceId, order.workspaceId),
        eq(bookings.status, "pending_payment")
      )
    );

  await db
    .update(dmJobs)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(dmJobs.idempotencyKey, `abandoned_cart/${order.id}`),
        eq(dmJobs.status, "queued")
      )
    );

  if (order.attributionId) {
    await db
      .update(attributionTouches)
      .set({ convertedOrderId: order.id })
      .where(
        and(
          eq(attributionTouches.id, order.attributionId),
          eq(attributionTouches.workspaceId, order.workspaceId)
        )
      );
  }

  const [existingCompletedEvent] = await db
    .select({ id: analyticsEvents.id })
    .from(analyticsEvents)
    .where(
      and(
        eq(analyticsEvents.orderId, order.id),
        eq(analyticsEvents.eventName, "checkout_payment_completed")
      )
    )
    .limit(1);

  if (!existingCompletedEvent) {
    await db.insert(analyticsEvents).values({
      id: `evt_${nanoid(16)}`,
      workspaceId: order.workspaceId,
      eventName: "checkout_payment_completed",
      productId: order.productId,
      attributionId: order.attributionId,
      orderId: order.id,
      metaJson: {
        grossMinor: order.grossMinor,
        taxMinor: order.taxMinor,
        bumpMinor: order.bumpMinor,
        currency: order.currency,
        railType: order.railType,
      },
    });
  }
}

async function sendPaidReceiptEmail(order: CheckoutOrderDto, offerTitle: string): Promise<void> {
  try {
    const env = loadEnvConfig();
    const sender = createEmailSender({
      apiKey: env.resendApiKey,
      fromEmail: env.resendFromEmail,
    });
    await sender.sendOrderReceipt({
      orderId: order.id,
      toEmail: order.buyerEmail,
      offerTitle,
      amountFormatted: formatMinorCurrency(order.grossMinor, order.currency),
      accessUrl: `${env.appUrl.replace(/\/+$/, "")}/orders/${order.id}`,
      invoiceNumber: order.invoiceNumber ?? undefined,
    });
  } catch {
    // Receipt email failures must not roll back an already settled paid order.
  }
}

/**
 * Creates a pending checkout order using authoritative DB pricing, active payment rail configuration,
 * GST tax breakdown, optional 1:1 booking slot lock, first-party attribution binding, and 15m abandoned-cart job.
 */
export async function createCheckoutOrder(
  db: TapFlowDb,
  input: CreateCheckoutOrderInput
): Promise<CheckoutInitResult> {
  const workspaceId = assertNonEmptyId(input.workspaceId, "Workspace ID");
  const productId = assertNonEmptyId(input.productId, "Product ID");
  const buyerEmail = validateBuyerEmail(input.buyerEmail);
  if (!isPaymentRailType(input.railType)) {
    throw new UserFacingError(`Unsupported payment rail: ${String(input.railType)}`);
  }

  const buyerGstin = normalizeBuyerGstin(input.buyerGstin);
  const buyerStateCode = normalizeBuyerStateCode(input.buyerStateCode);
  const buyerPhone = normalizeOptionalString(input.buyerPhone, 32);
  const buyerUserId = normalizeOptionalString(input.buyerUserId, 128);
  const bookingStartsAt = parseBookingStartsAt(input.bookingStartsAt);
  const requestedDuration = validateBookingDuration(input.bookingDurationMinutes);
  const env = loadEnvConfig();

  const [workspace] = await db
    .select(WORKSPACE_CHECKOUT_COLUMNS)
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!workspace) {
    throw new UserFacingError("Storefront workspace not found");
  }

  const [product] = await db
    .select(PRODUCT_CHECKOUT_COLUMNS)
    .from(products)
    .where(and(eq(products.id, productId), eq(products.workspaceId, workspace.id)))
    .limit(1);
  if (!product || product.status !== "published") {
    throw new UserFacingError("Selected offer is unavailable for checkout");
  }

  let bumpProduct: typeof product | null = null;
  if (input.includeBump && product.bumpProductId) {
    const [foundBump] = await db
      .select(PRODUCT_CHECKOUT_COLUMNS)
      .from(products)
      .where(
        and(
          eq(products.id, product.bumpProductId),
          eq(products.workspaceId, workspace.id),
          eq(products.status, "published")
        )
      )
      .limit(1);
    bumpProduct = foundBump ?? null;
  }

  const quote = resolveOfferPrice({
    product,
    countryCode: input.countryCode,
    secretToken: input.secretToken,
    pwywCustomMinor: input.pwywCustomMinor,
    bumpProduct,
    includeBump: Boolean(input.includeBump),
    secret: env.authSecret,
  });

  let appliedCoupon: EvaluatedCouponQuote | null = null;
  if (input.couponCode?.trim()) {
    appliedCoupon = await evaluateCouponForCheckout(db, {
      workspaceId: workspace.id,
      productId: product.id,
      code: input.couponCode,
      subtotalMinor: quote.grossMinor,
      currency: quote.currency,
    });
  }

  const finalGrossMinor = appliedCoupon ? appliedCoupon.finalMinor : quote.grossMinor;

  const gst = computeGstBreakdown({
    grossInclusiveMinor: finalGrossMinor,
    taxRateBps: product.taxRateBps,
    sellerStateCode: workspace.taxProfileJson?.stateCode,
    buyerStateCode,
  });

  const [rail] = await db
    .select(PAYMENT_RAIL_PUBLIC_COLUMNS)
    .from(paymentRails)
    .where(
      and(
        eq(paymentRails.workspaceId, workspace.id),
        eq(paymentRails.railType, input.railType),
        eq(paymentRails.isLive, true)
      )
    )
    .orderBy(desc(paymentRails.isDefault))
    .limit(1);

  if (
    finalGrossMinor > 0 &&
    !rail &&
    (input.railType !== "sandbox_test" || env.nodeEnv === "production")
  ) {
    throw new UserFacingError("Selected payment method is not configured or active");
  }

  const orderId = `ord_${nanoid(16)}`;
  const paymentInit: CheckoutSessionResult =
    finalGrossMinor === 0
      ? {
          railType: input.railType,
          mode: "sandbox_instant",
          externalSessionId: `free_${orderId}`,
        }
      : getPaymentRailAdapter(input.railType).createCheckout({
          orderId,
          workspaceId: workspace.id,
          productTitle: product.title,
          amountMinor: finalGrossMinor,
          currency: quote.currency,
          buyerEmail,
          publicConfig: {
            ...rail?.publicConfigJson,
            upiName: rail?.publicConfigJson?.upiName?.trim() || workspace.displayName,
          },
          appUrl: env.appUrl,
        });

  const attributionId = await resolveAttributionId(db, workspace.id, input.attributionToken);

  let createdBookingId: string | null = null;
  if (product.kind === "booking_1on1" && bookingStartsAt) {
    createdBookingId = await reserveBookingSlot(db, {
      workspaceId: workspace.id,
      productId: product.id,
      orderId,
      buyerEmail,
      startsAt: bookingStartsAt,
      requestedDuration,
    });
  }

  let insertedOrder: CheckoutOrderDto;
  try {
    const [row] = await db
      .insert(orders)
      .values({
        id: orderId,
        workspaceId: workspace.id,
        productId: product.id,
        buyerEmail,
        buyerPhone,
        buyerUserId,
        railType: input.railType,
        grossMinor: finalGrossMinor,
        taxMinor: gst.taxMinor,
        currency: quote.currency,
        status: "pending",
        attributionId,
        bumpProductId: bumpProduct ? bumpProduct.id : null,
        bumpMinor: quote.bumpMinor,
        couponId: appliedCoupon?.couponId ?? null,
        couponCode: appliedCoupon?.code ?? null,
        discountMinor: appliedCoupon?.discountMinor ?? 0,
        buyerGstin: buyerGstin ?? null,
        buyerStateCode: buyerStateCode ?? null,
        taxBreakdownJson: {
          taxableMinor: gst.taxableMinor,
          cgstMinor: gst.cgstMinor,
          sgstMinor: gst.sgstMinor,
          igstMinor: gst.igstMinor,
          taxRateBps: gst.taxRateBps,
        },
      })
      .returning();

    if (!row) {
      throw new Error("Failed to insert checkout order");
    }
    insertedOrder = row;
  } catch (error) {
    if (createdBookingId) {
      await db.delete(bookings).where(eq(bookings.id, createdBookingId)).catch(() => undefined);
    }
    throw error;
  }

  await db.insert(dmJobs).values({
    id: `dmj_${nanoid(16)}`,
    workspaceId: workspace.id,
    jobType: "abandoned_cart",
    payloadJson: {
      orderId,
      productId: product.id,
      buyerEmail,
      offerTitle: product.title,
      grossMinor: finalGrossMinor,
      currency: quote.currency,
    },
    runAt: new Date(Date.now() + ABANDONED_CART_DELAY_MS),
    status: "queued",
    idempotencyKey: `abandoned_cart/${orderId}`,
  });

  await db.insert(analyticsEvents).values({
    id: `evt_${nanoid(16)}`,
    workspaceId: workspace.id,
    eventName: "checkout_started",
    productId: product.id,
    attributionId,
    orderId,
    metaJson: {
      railType: input.railType,
      grossMinor: finalGrossMinor,
      discountMinor: appliedCoupon?.discountMinor ?? 0,
      couponCode: appliedCoupon?.code ?? null,
      taxMinor: gst.taxMinor,
      bumpMinor: quote.bumpMinor,
      currency: quote.currency,
      priceSource: quote.priceSource,
    },
  });

  let finalOrder = insertedOrder;
  let autoSettled = false;
  if (finalGrossMinor === 0) {
    const settled = await settleOrderAsPaid(db, {
      orderId,
      gatewayRef: appliedCoupon ? `FREE_COUPON_${appliedCoupon.code}` : `FREE_OFFER_${orderId}`,
      expectedAmountMinor: 0,
    });
    finalOrder = settled.order;
    autoSettled = true;
  }

  return {
    order: finalOrder,
    product: {
      id: product.id,
      workspaceId: product.workspaceId,
      slug: product.slug,
      kind: product.kind,
      title: product.title,
      priceMinor: product.priceMinor,
      currency: product.currency,
      taxRateBps: product.taxRateBps,
      bumpProductId: product.bumpProductId,
      bumpDiscountBps: product.bumpDiscountBps,
      upsellProductId: product.upsellProductId,
      fulfillmentJson: product.fulfillmentJson,
      status: product.status,
    },
    paymentInit,
    autoSettled,
    appliedCoupon: appliedCoupon
      ? {
          code: appliedCoupon.code,
          discountMinor: appliedCoupon.discountMinor,
          discountLabel: appliedCoupon.discountLabel,
        }
      : null,
  };
}

/**
 * Records a buyer-submitted 12–22 character alphanumeric UPI UTR proof on a pending Direct UPI order.
 */
export async function submitUpiProof(
  db: TapFlowDb,
  input: SubmitUpiProofInput
): Promise<OrderStatusDto> {
  const orderId = assertNonEmptyId(input.orderId, "Order ID");
  const utrReference = typeof input.utrReference === "string" ? input.utrReference.trim() : "";
  if (!UTR_REGEX.test(utrReference)) {
    throw new UserFacingError("UTR reference must be 12 to 22 alphanumeric characters");
  }

  const [existing] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      buyerEmail: orders.buyerEmail,
      railType: orders.railType,
      status: orders.status,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!existing) {
    throw new UserFacingError("Order not found or buyer email does not match");
  }

  if (input.buyerEmail !== undefined) {
    const cleanInputEmail = input.buyerEmail.trim().toLowerCase();
    if (!cleanInputEmail || cleanInputEmail !== existing.buyerEmail.trim().toLowerCase()) {
      throw new UserFacingError("Order not found or buyer email does not match");
    }
  }

  if (existing.railType !== "upi_direct") {
    throw new UserFacingError("UTR proof submission is only supported for Direct UPI orders");
  }

  if (existing.status !== "pending" && existing.status !== "awaiting_proof") {
    throw new UserFacingError(`Cannot submit UPI proof for order in status "${existing.status}"`);
  }

  const [updated] = await db
    .update(orders)
    .set({
      status: "awaiting_proof",
      utrReference,
    })
    .where(and(eq(orders.id, existing.id), inArray(orders.status, ["pending", "awaiting_proof"])))
    .returning();

  if (!updated) {
    throw new UserFacingError("Order has already been settled or closed");
  }

  return {
    id: updated.id,
    orderId: updated.id,
    workspaceId: updated.workspaceId,
    status: updated.status,
    railType: updated.railType,
    utrReference: updated.utrReference,
    grossMinor: updated.grossMinor,
    currency: updated.currency,
  };
}

async function buildPaidResult(
  db: TapFlowDb,
  order: CheckoutOrderDto,
  alreadyPaid: boolean
): Promise<SettledOrderResult> {
  const [existingSplits, existingEntitlements] = await Promise.all([
    fetchOrderSplits(db, order.id),
    fetchOrderEntitlements(db, order.id),
  ]);
  return {
    alreadyPaid,
    order,
    invoiceNumber: order.invoiceNumber ?? "",
    splits: existingSplits,
    entitlements: existingEntitlements,
  };
}

async function claimSettlingOrder(
  db: TapFlowDb,
  existing: CheckoutOrderDto,
  cleanGatewayRef: string | null,
  expectedAmountMinor?: number
): Promise<{ settlingOrder: CheckoutOrderDto; alreadyPaidResult?: SettledOrderResult }> {
  if (existing.status === "settling") {
    return { settlingOrder: existing };
  }

  const [claimed] = await db
    .update(orders)
    .set({
      status: "settling",
      gatewayRef:
        cleanGatewayRef !== null
          ? sql`COALESCE(${cleanGatewayRef}::text, ${orders.gatewayRef})`
          : orders.gatewayRef,
    })
    .where(and(eq(orders.id, existing.id), inArray(orders.status, ["pending", "awaiting_proof"])))
    .returning();

  if (claimed) {
    return { settlingOrder: claimed };
  }

  const [reread] = await db
    .select(ORDER_COLUMNS)
    .from(orders)
    .where(eq(orders.id, existing.id))
    .limit(1);

  if (reread?.status === "paid") {
    if (expectedAmountMinor != null && reread.grossMinor !== expectedAmountMinor) {
      throw new UserFacingError("Settled amount mismatch");
    }
    return { settlingOrder: reread, alreadyPaidResult: await buildPaidResult(db, reread, true) };
  }
  if (reread?.status === "settling") {
    return { settlingOrder: reread };
  }
  throw new UserFacingError("Order could not be settled");
}

async function finalizeOrderAsPaid(
  db: TapFlowDb,
  settlingOrder: CheckoutOrderDto,
  cleanGatewayRef: string | null
): Promise<CheckoutOrderDto | null> {
  const shareCode = settlingOrder.shareCode ?? `sh_${nanoid(10)}`;
  let candidateSeq: number | null = null;

  for (let attempt = 0; attempt < MAX_INVOICE_ATTEMPTS; attempt++) {
    const { prefix, nextSeq } = await getNextInvoiceSequence(db, settlingOrder.workspaceId);
    candidateSeq = candidateSeq === null ? nextSeq : Math.max(nextSeq, candidateSeq + 1);
    const invoiceNumber =
      settlingOrder.invoiceNumber ?? `${prefix}${String(candidateSeq).padStart(4, "0")}`;

    try {
      const [paidOrder] = await db
        .update(orders)
        .set({
          status: "paid",
          gatewayRef:
            cleanGatewayRef !== null
              ? sql`COALESCE(${cleanGatewayRef}::text, ${orders.gatewayRef})`
              : orders.gatewayRef,
          invoiceNumber,
          shareCode,
        })
        .where(and(eq(orders.id, settlingOrder.id), eq(orders.status, "settling")))
        .returning();

      return paidOrder ?? null;
    } catch (error) {
      if (
        !settlingOrder.invoiceNumber &&
        isUniqueConstraintViolation(error, "orders_ws_invoice_unique_idx") &&
        attempt < MAX_INVOICE_ATTEMPTS - 1
      ) {
        continue;
      }
      throw error;
    }
  }

  throw new UserFacingError("Unable to allocate a unique invoice number");
}

/**
 * Atomically and idempotently settles a `pending`, `awaiting_proof`, or interrupted `settling` order as `paid`,
 * issues sequential GST invoice numbers under a workspace settlement lock (with `23505` retry),
 * writes splits & entitlements before exposing `status = "paid"`, confirms booking locks, cancels queued
 * abandoned-cart pings, and sends receipt emails.
 */
export async function settleOrderAsPaid(
  db: TapFlowDb,
  input: SettleOrderAsPaidInput
): Promise<SettledOrderResult> {
  const orderId = assertNonEmptyId(input.orderId, "Order ID");

  const [initialOrder] = await db
    .select({ id: orders.id, workspaceId: orders.workspaceId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!initialOrder) {
    throw new UserFacingError("Order not found");
  }

  return withWorkspaceSettlementLock(db, initialOrder.workspaceId, async () => {
    const [existing] = await db
      .select(ORDER_COLUMNS)
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);

    if (!existing) {
      throw new UserFacingError("Order not found");
    }

    if (input.expectedAmountMinor != null && existing.grossMinor !== input.expectedAmountMinor) {
      throw new UserFacingError("Settled amount mismatch");
    }

    if (existing.status === "paid") {
      return buildPaidResult(db, existing, true);
    }

    if (
      existing.status !== "pending" &&
      existing.status !== "awaiting_proof" &&
      existing.status !== "settling"
    ) {
      throw new UserFacingError(`Order cannot be settled from status "${existing.status}"`);
    }

    const [[workspace], [product]] = await Promise.all([
      db
        .select({ id: workspaces.id, displayName: workspaces.displayName })
        .from(workspaces)
        .where(eq(workspaces.id, existing.workspaceId))
        .limit(1),
      db
        .select(PRODUCT_CHECKOUT_COLUMNS)
        .from(products)
        .where(and(eq(products.id, existing.productId), eq(products.workspaceId, existing.workspaceId)))
        .limit(1),
    ]);

    if (!workspace || !product) {
      throw new UserFacingError("Order workspace or product is missing");
    }

    const splitRules = product.splitRulesJson ?? [];
    const { sumOtherBps } = validateSplitRules(splitRules);
    const cleanGatewayRef = input.gatewayRef?.trim() || null;

    const { settlingOrder, alreadyPaidResult } = await claimSettlingOrder(
      db,
      existing,
      cleanGatewayRef,
      input.expectedAmountMinor
    );
    if (alreadyPaidResult) {
      return alreadyPaidResult;
    }

    let settledSplits = await fetchOrderSplits(db, settlingOrder.id);
    if (settledSplits.length === 0) {
      const splitValues = buildLedgerSplitValues(
        settlingOrder,
        workspace.displayName,
        splitRules,
        sumOtherBps
      );
      settledSplits = await db.insert(ledgerSplits).values(splitValues).returning();
    }

    let settledEntitlements = await fetchOrderEntitlements(db, settlingOrder.id);
    if (settledEntitlements.length === 0) {
      settledEntitlements = await grantOrderEntitlements(db, settlingOrder, product);
    }

    await applySettledSideEffects(db, settlingOrder);

    const paidOrder = await finalizeOrderAsPaid(db, settlingOrder, cleanGatewayRef);
    if (!paidOrder) {
      const [reread] = await db
        .select(ORDER_COLUMNS)
        .from(orders)
        .where(eq(orders.id, settlingOrder.id))
        .limit(1);
      if (reread?.status === "paid") {
        if (input.expectedAmountMinor != null && reread.grossMinor !== input.expectedAmountMinor) {
          throw new UserFacingError("Settled amount mismatch");
        }
        return buildPaidResult(db, reread, true);
      }
      throw new UserFacingError("Order could not be settled");
    }

    await provisionCommunityAccessForOrder(db, {
      orderId: paidOrder.id,
      workspaceId: paidOrder.workspaceId,
      productId: paidOrder.productId,
      buyerEmail: paidOrder.buyerEmail,
      buyerPhone: paidOrder.buyerPhone ?? null,
    });

    if (paidOrder.couponId) {
      await db
        .update(coupons)
        .set({
          redeemedCount: sql`${coupons.redeemedCount} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(coupons.id, paidOrder.couponId),
            eq(coupons.workspaceId, paidOrder.workspaceId)
          )
        );
    }

    await sendPaidReceiptEmail(paidOrder, product.title);

    return {
      alreadyPaid: false,
      order: paidOrder,
      invoiceNumber: paidOrder.invoiceNumber ?? "",
      splits: settledSplits,
      entitlements: settledEntitlements,
    };
  });
}
