import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { analyticsEvents, orders, products, verifiedReviews } from "@/db/schema";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";

const DEFAULT_SHARE_THRESHOLD = 3;
const MIN_QUOTE_LENGTH = 3;
const MAX_QUOTE_LENGTH = 600;
const EmailSchema = z.string().trim().email().max(254);

type ProductFulfillmentConfig = {
  fileKey?: string;
  targetUrl?: string;
  bonusTitle?: string;
  shareThreshold?: number;
} | null;

export interface ShareBonusVisitResult {
  orderId: string;
  shareCount: number;
  shareThreshold: number;
  unlocked: boolean;
  bonusTitle: string | null;
  bonusTargetUrl: string | null;
}

export interface ShareBonusProgressDto {
  shareCode: string | null;
  shareCount: number;
  shareThreshold: number;
  unlocked: boolean;
  bonusTitle: string | null;
  bonusTargetUrl: string | null;
}

export interface VerifiedReviewDto {
  id: string;
  workspaceId: string;
  productId: string;
  orderId: string;
  maskedBuyer: string;
  rating: number;
  quote: string;
  status: string;
  createdAt: Date;
}

export interface PublicVerifiedReviewDto {
  id: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  maskedBuyer: string;
  rating: number;
  quote: string;
  createdAt: Date;
}

function assertNonEmptyString(value: unknown, label: string, maxLen = 256): string {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) {
    throw new UserFacingError(`${label} is required`);
  }
  return clean.slice(0, maxLen);
}

/**
 * Masks a buyer email address for public Proof Wall display (`"p***@example.com"`).
 */
export function maskBuyerEmail(email: string): string {
  const trimmed = typeof email === "string" ? email.trim() : "";
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) {
    return "Verified Buyer";
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local[0]}***@${domain}`;
}

function resolveShareBonusState(
  fulfillmentJson: ProductFulfillmentConfig,
  shareCount: number,
  isPaid: boolean
): Omit<ShareBonusProgressDto, "shareCode"> {
  const bonusTitle =
    typeof fulfillmentJson?.bonusTitle === "string" && fulfillmentJson.bonusTitle.trim()
      ? fulfillmentJson.bonusTitle.trim()
      : null;

  const rawThreshold = fulfillmentJson?.shareThreshold;
  const shareThreshold =
    typeof rawThreshold === "number" && Number.isInteger(rawThreshold) && rawThreshold > 0
      ? rawThreshold
      : DEFAULT_SHARE_THRESHOLD;

  const rawTargetUrl =
    typeof fulfillmentJson?.targetUrl === "string" && fulfillmentJson.targetUrl.trim()
      ? fulfillmentJson.targetUrl.trim()
      : null;

  const unlocked = isPaid && Boolean(bonusTitle && shareCount >= shareThreshold);

  return {
    shareCount,
    shareThreshold,
    unlocked,
    bonusTitle,
    bonusTargetUrl: unlocked ? rawTargetUrl : null,
  };
}

/**
 * Records an idempotent unique Share-to-Unlock referral visit for a paid order's `shareCode`.
 * Keeps `bonusTargetUrl` strictly hidden (`null`) until `shareCount >= shareThreshold`.
 */
export async function recordShareBonusVisit(
  db: TapFlowDb,
  input: { shareCode: string; visitorHash: string }
): Promise<ShareBonusVisitResult> {
  const cleanShareCode = assertNonEmptyString(input.shareCode, "Share code", 64);
  const cleanVisitorHash = assertNonEmptyString(input.visitorHash, "Visitor hash", 256);

  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      attributionId: orders.attributionId,
      status: orders.status,
      shareCount: orders.shareCount,
    })
    .from(orders)
    .where(eq(orders.shareCode, cleanShareCode))
    .limit(1);

  if (!order || order.status !== "paid") {
    throw new UserFacingError("Share link is invalid or order is not paid");
  }

  const visitId = `sbv_${crypto
    .createHash("sha256")
    .update(`${order.id}:${cleanVisitorHash}`, "utf8")
    .digest("hex")
    .slice(0, 24)}`;

  const inserted = await db
    .insert(analyticsEvents)
    .values({
      id: visitId,
      workspaceId: order.workspaceId,
      eventName: "share_bonus_visit",
      productId: order.productId,
      attributionId: order.attributionId,
      orderId: order.id,
      metaJson: { shareCode: cleanShareCode },
    })
    .onConflictDoNothing({ target: analyticsEvents.id })
    .returning();

  let shareCount = order.shareCount;
  if (inserted.length > 0) {
    const [updated] = await db
      .update(orders)
      .set({ shareCount: sql`${orders.shareCount} + 1` })
      .where(eq(orders.id, order.id))
      .returning();
    shareCount = updated?.shareCount ?? shareCount + 1;
  } else {
    const [fresh] = await db
      .select({ shareCount: orders.shareCount })
      .from(orders)
      .where(eq(orders.id, order.id))
      .limit(1);
    shareCount = fresh?.shareCount ?? shareCount;
  }

  const [product] = await db
    .select({ fulfillmentJson: products.fulfillmentJson })
    .from(products)
    .where(and(eq(products.id, order.productId), eq(products.workspaceId, order.workspaceId)))
    .limit(1);

  const bonusState = resolveShareBonusState(product?.fulfillmentJson ?? null, shareCount, true);

  return {
    orderId: order.id,
    shareCount: bonusState.shareCount,
    shareThreshold: bonusState.shareThreshold,
    unlocked: bonusState.unlocked,
    bonusTitle: bonusState.bonusTitle,
    bonusTargetUrl: bonusState.bonusTargetUrl,
  };
}

/**
 * Returns Share-to-Unlock progress for an order, hiding `bonusTargetUrl` unless paid and unlocked.
 */
export async function getShareBonusProgressForOrder(
  db: TapFlowDb,
  orderId: string
): Promise<ShareBonusProgressDto> {
  const cleanOrderId = assertNonEmptyString(orderId, "Order ID", 128);

  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      status: orders.status,
      shareCode: orders.shareCode,
      shareCount: orders.shareCount,
    })
    .from(orders)
    .where(eq(orders.id, cleanOrderId))
    .limit(1);

  if (!order) {
    throw new UserFacingError("Order not found");
  }

  const [product] = await db
    .select({ fulfillmentJson: products.fulfillmentJson })
    .from(products)
    .where(and(eq(products.id, order.productId), eq(products.workspaceId, order.workspaceId)))
    .limit(1);

  const bonusState = resolveShareBonusState(
    product?.fulfillmentJson ?? null,
    order.shareCount,
    order.status === "paid"
  );

  return {
    shareCode: order.shareCode,
    ...bonusState,
  };
}

/**
 * Submits a verified buyer review gated strictly to `paid` orders with matching `buyerEmail` (1 per order).
 */
export async function submitVerifiedReview(
  db: TapFlowDb,
  input: { orderId: string; buyerEmail: string; rating: number; quote: string }
): Promise<VerifiedReviewDto> {
  const cleanOrderId = assertNonEmptyString(input.orderId, "Order ID", 128);
  const parsedEmail = EmailSchema.safeParse(input.buyerEmail);
  if (!parsedEmail.success) {
    throw new UserFacingError("A valid buyer email address is required");
  }
  const cleanEmail = parsedEmail.data;

  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new UserFacingError("Rating must be an integer between 1 and 5");
  }

  const cleanQuote = typeof input.quote === "string" ? input.quote.trim() : "";
  if (cleanQuote.length < MIN_QUOTE_LENGTH || cleanQuote.length > MAX_QUOTE_LENGTH) {
    throw new UserFacingError(
      `Review quote must be between ${MIN_QUOTE_LENGTH} and ${MAX_QUOTE_LENGTH} characters`
    );
  }

  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      buyerEmail: orders.buyerEmail,
      status: orders.status,
    })
    .from(orders)
    .where(eq(orders.id, cleanOrderId))
    .limit(1);

  if (
    !order ||
    order.status !== "paid" ||
    order.buyerEmail.trim().toLowerCase() !== cleanEmail.toLowerCase()
  ) {
    throw new UserFacingError(
      "Only paid buyers with a matching order email can submit a verified review"
    );
  }

  try {
    const [inserted] = await db
      .insert(verifiedReviews)
      .values({
        id: `rev_${nanoid(16)}`,
        workspaceId: order.workspaceId,
        productId: order.productId,
        orderId: order.id,
        buyerEmail: order.buyerEmail,
        rating: input.rating,
        quote: cleanQuote,
        status: "published",
      })
      .returning();

    if (!inserted) {
      throw new Error("Failed to insert verified review");
    }

    return {
      id: inserted.id,
      workspaceId: inserted.workspaceId,
      productId: inserted.productId,
      orderId: inserted.orderId,
      maskedBuyer: maskBuyerEmail(inserted.buyerEmail),
      rating: inserted.rating,
      quote: inserted.quote,
      status: inserted.status,
      createdAt: inserted.createdAt,
    };
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new UserFacingError("A review has already been submitted for this order");
    }
    throw error;
  }
}

/**
 * Lists published verified-buyer reviews for a workspace's public Proof Wall with masked buyer emails.
 */
export async function listPublishedReviewsForWorkspace(
  db: TapFlowDb,
  workspaceId: string
): Promise<PublicVerifiedReviewDto[]> {
  const cleanWorkspaceId = assertNonEmptyString(workspaceId, "Workspace ID", 128);

  const rows = await db
    .select({
      id: verifiedReviews.id,
      productId: verifiedReviews.productId,
      productTitle: products.title,
      productSlug: products.slug,
      buyerEmail: verifiedReviews.buyerEmail,
      rating: verifiedReviews.rating,
      quote: verifiedReviews.quote,
      createdAt: verifiedReviews.createdAt,
    })
    .from(verifiedReviews)
    .innerJoin(
      products,
      and(eq(verifiedReviews.productId, products.id), eq(products.workspaceId, cleanWorkspaceId))
    )
    .where(
      and(
        eq(verifiedReviews.workspaceId, cleanWorkspaceId),
        eq(verifiedReviews.status, "published")
      )
    )
    .orderBy(desc(verifiedReviews.createdAt));

  return rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    productTitle: row.productTitle,
    productSlug: row.productSlug,
    maskedBuyer: maskBuyerEmail(row.buyerEmail),
    rating: row.rating,
    quote: row.quote,
    createdAt: row.createdAt,
  }));
}
