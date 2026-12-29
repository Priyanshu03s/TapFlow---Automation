import { and, eq } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import {
  bookings,
  entitlements,
  orders,
  products,
  verifiedReviews,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { createStorageAdapter } from "@/modules/storage";
import {
  getCommunityPassForOrder,
  type OrderCommunityPassDto,
} from "@/modules/communities/service";
import { verifyOrderAccessToken } from "./order-capability";
import {
  getShareBonusProgressForOrder,
  maskBuyerEmail,
  type ShareBonusProgressDto,
} from "./reviews-referrals";

export interface AuthorizedOrderDetailsInput {
  orderId: string;
  accessToken?: string | null;
  viewerUserId?: string | null;
}

export interface OrderEntitlementItemDto {
  id: string;
  productId: string;
  productTitle: string;
  grantType: string;
  downloadPath: string | null;
  expiresAtEpoch: number | null;
  revoked: boolean;
}

export interface OrderDetailsDto {
  order: {
    id: string;
    workspaceId: string;
    productId: string;
    buyerEmail: string;
    buyerPhone: string | null;
    railType: string;
    grossMinor: number;
    taxMinor: number;
    bumpMinor: number;
    bumpProductId: string | null;
    currency: string;
    status: string;
    gatewayRef: string | null;
    invoiceNumber: string | null;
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
    couponCode: string | null;
    discountMinor: number;
    createdAt: Date;
  };
  workspace: {
    id: string;
    handle: string;
    displayName: string;
    taxProfileJson: {
      gstin?: string;
      stateCode?: string;
      legalName?: string;
    } | null;
  };
  product: {
    id: string;
    slug: string;
    kind: string;
    title: string;
    description: string;
    priceMinor: number;
    currency: string;
    taxRateBps: number;
    fulfillmentUrl: string | null;
    courseLessons: Array<{
      id: string;
      title: string;
      durationMin?: number;
      videoUrl?: string | null;
      notes?: string;
    }>;
    eventDetails: {
      startsAt: string | null;
      location: string | null;
    } | null;
  };
  bumpProduct: {
    id: string;
    title: string;
    priceMinor: number;
    currency: string;
  } | null;
  entitlements: OrderEntitlementItemDto[];
  booking: {
    id: string;
    startsAt: Date;
    endsAt: Date;
    status: string;
    meetingUrl: string | null;
  } | null;
  shareProgress: ShareBonusProgressDto;
  communityPass: OrderCommunityPassDto | null;
  existingReview: {
    id: string;
    rating: number;
    quote: string;
    maskedBuyer: string;
    createdAt: Date;
  } | null;
}

function sanitizePublicFulfillmentUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    (trimmed.startsWith("/") && !trimmed.startsWith("//"))
  ) {
    return trimmed;
  }
  return null;
}

/**
 * Loads sanitized order fulfillment & GST invoice details only after verifying either
 * an HMAC-signed order capability token (`accessToken`) or workspace member RBAC access.
 * Never queries or serializes `payment_rails.encryptedSecrets`.
 */
export async function getAuthorizedOrderDetails(
  db: TapFlowDb,
  input: AuthorizedOrderDetailsInput
): Promise<OrderDetailsDto | null> {
  const cleanOrderId = typeof input.orderId === "string" ? input.orderId.trim() : "";
  if (!cleanOrderId) return null;

  const [order] = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      buyerEmail: orders.buyerEmail,
      buyerPhone: orders.buyerPhone,
      railType: orders.railType,
      grossMinor: orders.grossMinor,
      taxMinor: orders.taxMinor,
      bumpMinor: orders.bumpMinor,
      bumpProductId: orders.bumpProductId,
      currency: orders.currency,
      status: orders.status,
      gatewayRef: orders.gatewayRef,
      invoiceNumber: orders.invoiceNumber,
      utrReference: orders.utrReference,
      buyerGstin: orders.buyerGstin,
      buyerStateCode: orders.buyerStateCode,
      taxBreakdownJson: orders.taxBreakdownJson,
      shareCode: orders.shareCode,
      shareCount: orders.shareCount,
      couponCode: orders.couponCode,
      discountMinor: orders.discountMinor,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.id, cleanOrderId))
    .limit(1);

  if (!order) return null;

  const env = loadEnvConfig();
  const hasCapability = verifyOrderAccessToken(order.id, input.accessToken, env.authSecret);

  if (!hasCapability) {
    const cleanViewerId = input.viewerUserId?.trim();
    if (!cleanViewerId) {
      return null;
    }
    const [membership] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, order.workspaceId),
          eq(workspaceMembers.userId, cleanViewerId)
        )
      )
      .limit(1);
    if (!membership) {
      return null;
    }
  }

  const [
    [workspace],
    [product],
    bumpRows,
    entitlementRows,
    bookingRows,
    reviewRows,
    shareProgress,
    communityPass,
  ] = await Promise.all([
    db
      .select({
        id: workspaces.id,
        handle: workspaces.handle,
        displayName: workspaces.displayName,
        taxProfileJson: workspaces.taxProfileJson,
      })
      .from(workspaces)
      .where(eq(workspaces.id, order.workspaceId))
      .limit(1),
    db
      .select({
        id: products.id,
        slug: products.slug,
        kind: products.kind,
        title: products.title,
        description: products.description,
        priceMinor: products.priceMinor,
        currency: products.currency,
        taxRateBps: products.taxRateBps,
        fulfillmentJson: products.fulfillmentJson,
      })
      .from(products)
      .where(and(eq(products.id, order.productId), eq(products.workspaceId, order.workspaceId)))
      .limit(1),
    order.bumpProductId
      ? db
          .select({
            id: products.id,
            title: products.title,
            priceMinor: products.priceMinor,
            currency: products.currency,
          })
          .from(products)
          .where(
            and(eq(products.id, order.bumpProductId), eq(products.workspaceId, order.workspaceId))
          )
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: entitlements.id,
        productId: entitlements.productId,
        grantType: entitlements.grantType,
        expiresAt: entitlements.expiresAt,
        revokedAt: entitlements.revokedAt,
        productTitle: products.title,
        fulfillmentJson: products.fulfillmentJson,
      })
      .from(entitlements)
      .innerJoin(products, eq(entitlements.productId, products.id))
      .where(eq(entitlements.orderId, order.id)),
    db
      .select({
        id: bookings.id,
        startsAt: bookings.startsAt,
        endsAt: bookings.endsAt,
        status: bookings.status,
        meetingUrl: bookings.meetingUrl,
      })
      .from(bookings)
      .where(and(eq(bookings.orderId, order.id), eq(bookings.workspaceId, order.workspaceId)))
      .limit(1),
    db
      .select({
        id: verifiedReviews.id,
        rating: verifiedReviews.rating,
        quote: verifiedReviews.quote,
        buyerEmail: verifiedReviews.buyerEmail,
        createdAt: verifiedReviews.createdAt,
      })
      .from(verifiedReviews)
      .where(eq(verifiedReviews.orderId, order.id))
      .limit(1),
    getShareBonusProgressForOrder(db, order.id),
    order.status === "paid" ? getCommunityPassForOrder(db, order.id) : Promise.resolve(null),
  ]);

  if (!workspace || !product) {
    return null;
  }

  const now = new Date();
  const storage = order.status === "paid" ? createStorageAdapter() : null;
  const formattedEntitlements: OrderEntitlementItemDto[] = entitlementRows.map((ent) => {
    const isRevoked = ent.revokedAt !== null;
    const isExpired = Boolean(ent.expiresAt && ent.expiresAt <= now);
    const fileKey = ent.fulfillmentJson?.fileKey;
    let downloadPath: string | null = null;
    let expiresAtEpoch: number | null = null;

    if (
      storage &&
      order.status === "paid" &&
      !isRevoked &&
      !isExpired &&
      fileKey &&
      (ent.grantType === "file" || ent.grantType === "course")
    ) {
      try {
        const signed = storage.issueSignedDownloadPath({
          assetKey: fileKey,
          orderId: order.id,
          buyerEmail: order.buyerEmail,
        });
        downloadPath = signed.downloadPath;
        expiresAtEpoch = signed.expiresAtEpoch;
      } catch {
        downloadPath = null;
      }
    }

    return {
      id: ent.id,
      productId: ent.productId,
      productTitle: ent.productTitle,
      grantType: ent.grantType,
      downloadPath,
      expiresAtEpoch,
      revoked: isRevoked,
    };
  });

  const hasShareBonus = Boolean(product.fulfillmentJson?.bonusTitle?.trim());
  const fulfillmentUrl =
    order.status === "paid" && !hasShareBonus
      ? sanitizePublicFulfillmentUrl(product.fulfillmentJson?.targetUrl)
      : null;

  const isPaidOrder = order.status === "paid";
  const courseLessons =
    isPaidOrder && Array.isArray(product.fulfillmentJson?.courseLessons)
      ? product.fulfillmentJson.courseLessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          ...(typeof lesson.durationMin === "number" ? { durationMin: lesson.durationMin } : {}),
          videoUrl: sanitizePublicFulfillmentUrl(lesson.videoUrl),
          ...(lesson.notes ? { notes: lesson.notes } : {}),
        }))
      : [];

  const eventDetails =
    isPaidOrder &&
    product.kind === "webinar" &&
    (product.fulfillmentJson?.eventStartsAt || product.fulfillmentJson?.eventLocation)
      ? {
          startsAt: product.fulfillmentJson.eventStartsAt ?? null,
          location: product.fulfillmentJson.eventLocation ?? null,
        }
      : isPaidOrder && product.kind === "webinar"
        ? { startsAt: null, location: null }
        : null;

  const existingBooking = bookingRows[0] ?? null;
  const existingReviewRow = reviewRows[0] ?? null;

  return {
    order,
    workspace,
    product: {
      id: product.id,
      slug: product.slug,
      kind: product.kind,
      title: product.title,
      description: product.description,
      priceMinor: product.priceMinor,
      currency: product.currency,
      taxRateBps: product.taxRateBps,
      fulfillmentUrl,
      courseLessons,
      eventDetails,
    },
    bumpProduct: bumpRows[0] ?? null,
    entitlements: formattedEntitlements,
    booking: existingBooking
      ? {
          id: existingBooking.id,
          startsAt: existingBooking.startsAt,
          endsAt: existingBooking.endsAt,
          status: existingBooking.status,
          meetingUrl: order.status === "paid" ? existingBooking.meetingUrl : null,
        }
      : null,
    shareProgress,
    communityPass,
    existingReview: existingReviewRow
      ? {
          id: existingReviewRow.id,
          rating: existingReviewRow.rating,
          quote: existingReviewRow.quote,
          maskedBuyer: maskBuyerEmail(existingReviewRow.buyerEmail),
          createdAt: existingReviewRow.createdAt,
        }
      : null,
  };
}
