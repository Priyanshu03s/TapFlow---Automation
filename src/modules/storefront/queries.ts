import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { leadMagnets, paymentRails, products, workspaces } from "@/db/schema";
import {
  listPublishedReviewsForWorkspace,
  type PublicVerifiedReviewDto,
} from "@/modules/commerce/reviews-referrals";
import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";
import type { StoreLayoutMode, StorePresetId } from "./themes";

import type { StoreSettingsConfig, WorkspaceThemeConfig } from "./settings";

export type PublicGatewayRailType = "razorpay_byo" | "cashfree_byo" | "stripe_byo";

const GATEWAY_RAIL_TYPES = new Set<string>(["razorpay_byo", "cashfree_byo", "stripe_byo"]);

export interface PublicStorefrontWorkspace {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  themeConfigJson: WorkspaceThemeConfig;
  storeSettingsJson?: StoreSettingsConfig | null;
  currencyDefault: string;
  planTier: string;
}

export interface PublicProductFulfillmentPreview {
  bonusTitle?: string;
  shareThreshold?: number;
}

export interface PublicStorefrontProduct {
  id: string;
  slug: string;
  kind: string;
  title: string;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  sortOrder: number;
  geoPppUsdMinor?: number | null;
  pwywMinMinor?: number | null;
  taxRateBps?: number;
  bumpProductId?: string | null;
  bumpDiscountBps?: number;
  fulfillmentJson?: PublicProductFulfillmentPreview;
}

export interface PublicPaymentCapabilities {
  hasUpi: boolean;
  hasGateway: boolean;
  gatewayRailType: PublicGatewayRailType | null;
  hasSandbox: boolean;
}

export type PublicReviewDto = PublicVerifiedReviewDto;

export interface PublicStorefrontLeadMagnetCard {
  id: string;
  slug: string;
  campaignType: "lead_magnet" | "giveaway";
  title: string;
  description: string;
  rewardLabel: string;
  buttonText: string | null;
  entriesCount: number;
}

export interface PublicStorefrontDto {
  workspace: PublicStorefrontWorkspace;
  products: PublicStorefrontProduct[];
  leadMagnets: PublicStorefrontLeadMagnetCard[];
  paymentCapabilities: PublicPaymentCapabilities;
  reviews: PublicReviewDto[];
}

function sanitizePublicFulfillment(
  raw: { bonusTitle?: string; shareThreshold?: number } | null | undefined
): PublicProductFulfillmentPreview {
  if (!raw || typeof raw !== "object") return {};
  const result: PublicProductFulfillmentPreview = {};
  if (typeof raw.bonusTitle === "string" && raw.bonusTitle.trim()) {
    result.bonusTitle = raw.bonusTitle.trim();
  }
  if (typeof raw.shareThreshold === "number" && Number.isInteger(raw.shareThreshold) && raw.shareThreshold > 0) {
    result.shareThreshold = raw.shareThreshold;
  }
  return result;
}

/**
 * Queries a public storefront by handle using strict non-secret column projections.
 * Never queries or serializes `payment_rails.encryptedSecrets`, channel connections, owner IDs,
 * tax profiles, or private fulfillment asset keys/target URLs.
 */
export async function getPublicStorefrontByHandle(
  db: TapFlowDb,
  rawHandle: string
): Promise<PublicStorefrontDto | null> {
  const handle = normalizeHandle(rawHandle);
  if (isReservedHandle(handle)) return null;

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      avatarUrl: workspaces.avatarUrl,
      themeConfigJson: workspaces.themeConfigJson,
      storeSettingsJson: workspaces.storeSettingsJson,
      currencyDefault: workspaces.currencyDefault,
      planTier: workspaces.planTier,
    })
    .from(workspaces)
    .where(sql`lower(${workspaces.handle}) = ${handle}`)
    .limit(1);

  if (!ws) return null;

  const [rawProducts, activeRails, reviews, rawLeadMagnets] = await Promise.all([
    db
      .select({
        id: products.id,
        slug: products.slug,
        kind: products.kind,
        title: products.title,
        description: products.description,
        priceMinor: products.priceMinor,
        compareAtMinor: products.compareAtMinor,
        currency: products.currency,
        sortOrder: products.sortOrder,
        geoPppUsdMinor: products.geoPppUsdMinor,
        pwywMinMinor: products.pwywMinMinor,
        taxRateBps: products.taxRateBps,
        bumpProductId: products.bumpProductId,
        bumpDiscountBps: products.bumpDiscountBps,
        fulfillmentJson: products.fulfillmentJson,
      })
      .from(products)
      .where(and(eq(products.workspaceId, ws.id), eq(products.status, "published")))
      .orderBy(asc(products.sortOrder), asc(products.createdAt), asc(products.id))
      .limit(50),
    db
      .select({
        railType: paymentRails.railType,
        isDefault: paymentRails.isDefault,
        isLive: paymentRails.isLive,
      })
      .from(paymentRails)
      .where(and(eq(paymentRails.workspaceId, ws.id), eq(paymentRails.isLive, true))),
    listPublishedReviewsForWorkspace(db, ws.id),
    db
      .select({
        id: leadMagnets.id,
        slug: leadMagnets.slug,
        campaignType: leadMagnets.campaignType,
        title: leadMagnets.title,
        description: leadMagnets.description,
        rewardLabel: leadMagnets.rewardLabel,
        buttonText: leadMagnets.buttonText,
        entriesCount: leadMagnets.entriesCount,
      })
      .from(leadMagnets)
      .where(
        and(
          eq(leadMagnets.workspaceId, ws.id),
          eq(leadMagnets.status, "active"),
          eq(leadMagnets.showOnStorefront, true)
        )
      )
      .orderBy(desc(leadMagnets.createdAt))
      .limit(10),
  ]);

  const publishedProducts: PublicStorefrontProduct[] = rawProducts.map((item) => ({
    id: item.id,
    slug: item.slug,
    kind: item.kind,
    title: item.title,
    description: item.description,
    priceMinor: item.priceMinor,
    compareAtMinor: item.compareAtMinor,
    currency: item.currency,
    sortOrder: item.sortOrder,
    geoPppUsdMinor: item.geoPppUsdMinor,
    pwywMinMinor: item.pwywMinMinor,
    taxRateBps: item.taxRateBps,
    bumpProductId: item.bumpProductId,
    bumpDiscountBps: item.bumpDiscountBps,
    fulfillmentJson: sanitizePublicFulfillment(item.fulfillmentJson),
  }));

  const hasUpi = activeRails.some((rail) => rail.railType === "upi_direct");
  const hasSandbox = activeRails.some((rail) => rail.railType === "sandbox_test");
  const preferredGateway =
    activeRails.find((rail) => GATEWAY_RAIL_TYPES.has(rail.railType) && rail.isDefault) ??
    activeRails.find((rail) => GATEWAY_RAIL_TYPES.has(rail.railType)) ??
    null;

  return {
    workspace: ws,
    products: publishedProducts,
    leadMagnets: rawLeadMagnets.map((item) => ({
      id: item.id,
      slug: item.slug,
      campaignType: item.campaignType === "giveaway" ? "giveaway" : "lead_magnet",
      title: item.title,
      description: item.description,
      rewardLabel: item.rewardLabel,
      buttonText: item.buttonText,
      entriesCount: item.entriesCount,
    })),
    paymentCapabilities: {
      hasUpi,
      hasGateway: preferredGateway !== null,
      gatewayRailType: preferredGateway
        ? (preferredGateway.railType as PublicGatewayRailType)
        : null,
      hasSandbox,
    },
    reviews,
  };
}

/**
 * Resolves a single published offer for standalone `/p/[handle]/[slug]` payment & locked-content pages
 * alongside workspace storefront context and verified reviews.
 */
export async function getPublicOfferPageByHandleAndSlug(
  db: TapFlowDb,
  rawHandle: string,
  rawSlug: string
): Promise<{
  storefront: PublicStorefrontDto;
  offer: PublicStorefrontProduct;
} | null> {
  const storefront = await getPublicStorefrontByHandle(db, rawHandle);
  if (!storefront) return null;

  const cleanSlug = rawSlug.trim().toLowerCase();
  const offer = storefront.products.find((p) => p.slug.toLowerCase() === cleanSlug);
  if (!offer) return null;

  return { storefront, offer };
}
