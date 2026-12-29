import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  bookings,
  broadcasts,
  communities,
  communityMemberships,
  coupons,
  leadMagnetEntries,
  leadMagnets,
  leads,
  orders,
  products,
  workspaces,
} from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import { formatMinorCurrency } from "@/lib/pricing";
import { createEmailSender } from "@/modules/email";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export const AUDIENCE_SEGMENTS = [
  "all",
  "buyers",
  "leads_only",
  "community_members",
  "repeat_buyers",
] as const;
export type AudienceSegment = (typeof AUDIENCE_SEGMENTS)[number];

export const BROADCAST_CHANNELS = ["email", "whatsapp_copy", "telegram_copy"] as const;
export type BroadcastChannel = (typeof BROADCAST_CHANNELS)[number];

export const COUPON_DISCOUNT_TYPES = ["percent", "fixed_minor"] as const;
export type CouponDiscountType = (typeof COUPON_DISCOUNT_TYPES)[number];

export const COUPON_STATUSES = ["active", "paused"] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];

const COUPON_CODE_RE = /^[A-Z0-9_-]{3,32}$/;

export interface AudienceContactDto {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  socialHandle: string | null;
  sources: Array<"order" | "lead_magnet" | "community" | "booking" | "dm_lead">;
  segments: AudienceSegment[];
  paidOrdersCount: number;
  totalOrdersCount: number;
  ltvMinor: number;
  currency: string;
  purchasedProducts: string[];
  leadMagnetsClaimed: string[];
  communitiesActive: string[];
  bookingsCount: number;
  lastActivityAt: Date;
}

export interface AudienceSummaryDto {
  totalContacts: number;
  payingBuyers: number;
  repeatBuyers: number;
  leadOnlyCount: number;
  communityMembers: number;
  totalLtvMinor: number;
  currency: string;
}

export interface CouponDto {
  id: string;
  workspaceId: string;
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  currency: "INR" | "USD";
  minOrderMinor: number;
  maxRedemptions: number | null;
  redeemedCount: number;
  appliesToProductId: string | null;
  appliesToProductTitle: string | null;
  expiresAt: Date | null;
  status: CouponStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface BroadcastDto {
  id: string;
  workspaceId: string;
  segment: AudienceSegment;
  channel: BroadcastChannel;
  subject: string;
  bodyText: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  attachedCouponCode: string | null;
  recipientCount: number;
  deliveredCount: number;
  status: string;
  createdAt: Date;
}

export interface AudienceStudioState {
  workspace: {
    id: string;
    handle: string;
    displayName: string;
    currencyDefault: string;
  };
  contacts: AudienceContactDto[];
  summary: AudienceSummaryDto;
  coupons: CouponDto[];
  broadcasts: BroadcastDto[];
  products: Array<{
    id: string;
    title: string;
    slug: string;
    kind: string;
    priceMinor: number;
    currency: string;
    status: string;
  }>;
}

export interface EvaluatedCouponQuote {
  couponId: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  discountMinor: number;
  finalMinor: number;
  discountLabel: string;
}

export const UpsertCouponSchema = z.object({
  id: z.string().trim().min(1).optional(),
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => COUPON_CODE_RE.test(v),
      "Promo code must be 3-32 uppercase letters, numbers, dashes, or underscores."
    ),
  description: z.string().trim().max(200).optional().default(""),
  discountType: z.enum(COUPON_DISCOUNT_TYPES).default("percent"),
  discountValue: z.number().int().positive("Discount value must be greater than zero"),
  currency: z.enum(["INR", "USD"]).default("INR"),
  minOrderMinor: z.number().int().min(0).max(100_000_000).optional().default(0),
  maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().optional(),
  appliesToProductId: z.string().trim().max(80).nullable().optional(),
  expiresAt: z.string().trim().nullable().optional(),
  status: z.enum(COUPON_STATUSES).default("active"),
});

export type UpsertCouponInput = z.input<typeof UpsertCouponSchema>;

export const SendBroadcastSchema = z.object({
  segment: z.enum(AUDIENCE_SEGMENTS).default("all"),
  channel: z.enum(BROADCAST_CHANNELS).default("email"),
  subject: z.string().trim().min(2, "Subject or headline is required").max(160),
  bodyText: z.string().trim().min(5, "Message body is required").max(4000),
  ctaLabel: z.string().trim().max(60).nullable().optional(),
  ctaUrl: z.string().trim().max(600).nullable().optional(),
  attachedCouponCode: z.string().trim().max(32).nullable().optional(),
});

export type SendBroadcastInput = z.input<typeof SendBroadcastSchema>;

export function sanitizeBroadcastUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UserFacingError("CTA link must start with https://, http://, or /");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UserFacingError("CTA link must start with https://, http://, or /");
  }
  return parsed.toString();
}

function normalizeOptionalDate(raw: string | null | undefined, label: string): Date | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new UserFacingError(`Invalid ${label}`);
  }
  return parsed;
}

function mapCouponRow(
  row: typeof coupons.$inferSelect,
  productTitleById: Map<string, string>
): CouponDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    code: row.code,
    description: row.description,
    discountType: row.discountType === "fixed_minor" ? "fixed_minor" : "percent",
    discountValue: row.discountValue,
    currency: row.currency === "USD" ? "USD" : "INR",
    minOrderMinor: row.minOrderMinor,
    maxRedemptions: row.maxRedemptions,
    redeemedCount: row.redeemedCount,
    appliesToProductId: row.appliesToProductId,
    appliesToProductTitle: row.appliesToProductId
      ? (productTitleById.get(row.appliesToProductId) ?? null)
      : null,
    expiresAt: row.expiresAt,
    status: row.status === "paused" ? "paused" : "active",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapBroadcastRow(row: typeof broadcasts.$inferSelect): BroadcastDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    segment: AUDIENCE_SEGMENTS.includes(row.segment as AudienceSegment)
      ? (row.segment as AudienceSegment)
      : "all",
    channel: BROADCAST_CHANNELS.includes(row.channel as BroadcastChannel)
      ? (row.channel as BroadcastChannel)
      : "email",
    subject: row.subject,
    bodyText: row.bodyText,
    ctaLabel: row.ctaLabel,
    ctaUrl: row.ctaUrl,
    attachedCouponCode: row.attachedCouponCode,
    recipientCount: row.recipientCount,
    deliveredCount: row.deliveredCount,
    status: row.status,
    createdAt: row.createdAt,
  };
}

interface MutableContactAccumulator {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  socialHandle: string | null;
  sources: Set<"order" | "lead_magnet" | "community" | "booking" | "dm_lead">;
  paidOrdersCount: number;
  totalOrdersCount: number;
  ltvMinor: number;
  currency: string;
  purchasedProducts: Set<string>;
  leadMagnetsClaimed: Set<string>;
  communitiesActive: Set<string>;
  bookingsCount: number;
  lastActivityAt: Date;
}

function upsertAccumulator(
  byEmail: Map<string, MutableContactAccumulator>,
  byPhone: Map<string, MutableContactAccumulator>,
  defaultCurrency: string,
  seed: {
    email?: string | null;
    phone?: string | null;
    name?: string | null;
    socialHandle?: string | null;
    activityAt: Date;
  }
): MutableContactAccumulator | null {
  const cleanEmail = seed.email?.trim() || null;
  const lowerEmail = cleanEmail ? cleanEmail.toLowerCase() : null;
  const cleanPhone = seed.phone?.trim() || null;
  const normalizedPhone = cleanPhone ? cleanPhone.replace(/[^\d+]/g, "") : null;

  let acc =
    (lowerEmail ? byEmail.get(lowerEmail) : undefined) ??
    (normalizedPhone ? byPhone.get(normalizedPhone) : undefined);

  if (!acc) {
    if (!lowerEmail && !normalizedPhone) return null;
    const id = lowerEmail ? `email:${lowerEmail}` : `phone:${normalizedPhone}`;
    const fallbackName =
      seed.name?.trim() ||
      (cleanEmail ? cleanEmail.split("@")[0] : cleanPhone || "Audience Contact");
    acc = {
      id,
      name: fallbackName,
      email: cleanEmail,
      phone: cleanPhone,
      socialHandle: seed.socialHandle?.trim() || null,
      sources: new Set(),
      paidOrdersCount: 0,
      totalOrdersCount: 0,
      ltvMinor: 0,
      currency: defaultCurrency,
      purchasedProducts: new Set(),
      leadMagnetsClaimed: new Set(),
      communitiesActive: new Set(),
      bookingsCount: 0,
      lastActivityAt: seed.activityAt,
    };
  } else {
    if (seed.name?.trim() && (!acc.name || acc.name === acc.email?.split("@")[0])) {
      acc.name = seed.name.trim();
    }
    if (!acc.email && cleanEmail) {
      acc.email = cleanEmail;
    }
    if (!acc.phone && cleanPhone) {
      acc.phone = cleanPhone;
    }
    if (!acc.socialHandle && seed.socialHandle?.trim()) {
      acc.socialHandle = seed.socialHandle.trim();
    }
    if (seed.activityAt.getTime() > acc.lastActivityAt.getTime()) {
      acc.lastActivityAt = seed.activityAt;
    }
  }

  if (lowerEmail) byEmail.set(lowerEmail, acc);
  if (normalizedPhone) byPhone.set(normalizedPhone, acc);
  return acc;
}

/**
 * Aggregates a deduplicated CRM contact directory across orders, lead magnets,
 * paid communities, bookings, and AutoDM/link leads for a single workspace.
 */
export async function buildAudienceContacts(
  db: TapFlowDb,
  workspaceId: string,
  defaultCurrency: string
): Promise<{
  contacts: AudienceContactDto[];
  summary: AudienceSummaryDto;
  productTitleById: Map<string, string>;
  productRows: Array<{
    id: string;
    title: string;
    slug: string;
    kind: string;
    priceMinor: number;
    currency: string;
    status: string;
  }>;
}> {
  const [productRows, orderRows, entryRows, magnetRows, membershipRows, communityRows, bookingRows, leadRows] =
    await Promise.all([
      db
        .select({
          id: products.id,
          title: products.title,
          slug: products.slug,
          kind: products.kind,
          priceMinor: products.priceMinor,
          currency: products.currency,
          status: products.status,
        })
        .from(products)
        .where(eq(products.workspaceId, workspaceId))
        .orderBy(desc(products.createdAt)),
      db
        .select({
          productId: orders.productId,
          buyerEmail: orders.buyerEmail,
          buyerPhone: orders.buyerPhone,
          grossMinor: orders.grossMinor,
          currency: orders.currency,
          status: orders.status,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(eq(orders.workspaceId, workspaceId)),
      db
        .select({
          campaignId: leadMagnetEntries.campaignId,
          name: leadMagnetEntries.name,
          email: leadMagnetEntries.email,
          phone: leadMagnetEntries.phone,
          socialHandle: leadMagnetEntries.socialHandle,
          createdAt: leadMagnetEntries.createdAt,
        })
        .from(leadMagnetEntries)
        .where(eq(leadMagnetEntries.workspaceId, workspaceId)),
      db
        .select({ id: leadMagnets.id, title: leadMagnets.title })
        .from(leadMagnets)
        .where(eq(leadMagnets.workspaceId, workspaceId)),
      db
        .select({
          communityId: communityMemberships.communityId,
          memberName: communityMemberships.memberName,
          memberEmail: communityMemberships.memberEmail,
          memberPhone: communityMemberships.memberPhone,
          platformHandle: communityMemberships.platformHandle,
          status: communityMemberships.status,
          createdAt: communityMemberships.createdAt,
        })
        .from(communityMemberships)
        .where(eq(communityMemberships.workspaceId, workspaceId)),
      db
        .select({ id: communities.id, name: communities.name })
        .from(communities)
        .where(eq(communities.workspaceId, workspaceId)),
      db
        .select({
          buyerEmail: bookings.buyerEmail,
          status: bookings.status,
          createdAt: bookings.createdAt,
        })
        .from(bookings)
        .where(eq(bookings.workspaceId, workspaceId)),
      db
        .select({
          email: leads.email,
          phone: leads.phone,
          createdAt: leads.createdAt,
        })
        .from(leads)
        .where(eq(leads.workspaceId, workspaceId)),
    ]);

  const productTitleById = new Map(productRows.map((p) => [p.id, p.title]));
  const magnetTitleById = new Map(magnetRows.map((m) => [m.id, m.title]));
  const communityNameById = new Map(communityRows.map((c) => [c.id, c.name]));

  const byEmail = new Map<string, MutableContactAccumulator>();
  const byPhone = new Map<string, MutableContactAccumulator>();

  for (const row of orderRows) {
    const acc = upsertAccumulator(byEmail, byPhone, defaultCurrency, {
      email: row.buyerEmail,
      phone: row.buyerPhone,
      activityAt: row.createdAt,
    });
    if (!acc) continue;
    acc.sources.add("order");
    acc.totalOrdersCount += 1;
    if (row.status === "paid") {
      acc.paidOrdersCount += 1;
      acc.ltvMinor += row.grossMinor;
      acc.currency = row.currency;
      const productTitle = productTitleById.get(row.productId);
      if (productTitle) acc.purchasedProducts.add(productTitle);
    }
  }

  for (const row of entryRows) {
    const acc = upsertAccumulator(byEmail, byPhone, defaultCurrency, {
      email: row.email,
      phone: row.phone,
      name: row.name,
      socialHandle: row.socialHandle,
      activityAt: row.createdAt,
    });
    if (!acc) continue;
    acc.sources.add("lead_magnet");
    const magnetTitle = magnetTitleById.get(row.campaignId);
    if (magnetTitle) acc.leadMagnetsClaimed.add(magnetTitle);
  }

  for (const row of membershipRows) {
    const acc = upsertAccumulator(byEmail, byPhone, defaultCurrency, {
      email: row.memberEmail,
      phone: row.memberPhone,
      name: row.memberName,
      socialHandle: row.platformHandle,
      activityAt: row.createdAt,
    });
    if (!acc) continue;
    acc.sources.add("community");
    if (row.status === "active") {
      const communityName = communityNameById.get(row.communityId);
      if (communityName) acc.communitiesActive.add(communityName);
    }
  }

  for (const row of bookingRows) {
    const acc = upsertAccumulator(byEmail, byPhone, defaultCurrency, {
      email: row.buyerEmail,
      activityAt: row.createdAt,
    });
    if (!acc) continue;
    acc.sources.add("booking");
    if (row.status === "confirmed") {
      acc.bookingsCount += 1;
    }
  }

  for (const row of leadRows) {
    const acc = upsertAccumulator(byEmail, byPhone, defaultCurrency, {
      email: row.email,
      phone: row.phone,
      activityAt: row.createdAt,
    });
    if (!acc) continue;
    acc.sources.add("dm_lead");
  }

  const seen = new Set<MutableContactAccumulator>();
  for (const item of byEmail.values()) seen.add(item);
  for (const item of byPhone.values()) seen.add(item);

  const contacts: AudienceContactDto[] = Array.from(seen)
    .map((acc) => {
      const canonicalSegments: AudienceSegment[] = ["all"];
      if (acc.paidOrdersCount >= 1) canonicalSegments.push("buyers");
      if (acc.paidOrdersCount >= 2) canonicalSegments.push("repeat_buyers");
      if (acc.paidOrdersCount === 0) canonicalSegments.push("leads_only");
      if (acc.communitiesActive.size > 0) canonicalSegments.push("community_members");

      return {
        id: acc.id,
        name: acc.name,
        email: acc.email,
        phone: acc.phone,
        socialHandle: acc.socialHandle,
        sources: Array.from(acc.sources),
        segments: canonicalSegments,
        paidOrdersCount: acc.paidOrdersCount,
        totalOrdersCount: acc.totalOrdersCount,
        ltvMinor: acc.ltvMinor,
        currency: acc.currency,
        purchasedProducts: Array.from(acc.purchasedProducts),
        leadMagnetsClaimed: Array.from(acc.leadMagnetsClaimed),
        communitiesActive: Array.from(acc.communitiesActive),
        bookingsCount: acc.bookingsCount,
        lastActivityAt: acc.lastActivityAt,
      };
    })
    .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());

  const summary: AudienceSummaryDto = {
    totalContacts: contacts.length,
    payingBuyers: contacts.filter((c) => c.paidOrdersCount >= 1).length,
    repeatBuyers: contacts.filter((c) => c.paidOrdersCount >= 2).length,
    leadOnlyCount: contacts.filter((c) => c.paidOrdersCount === 0).length,
    communityMembers: contacts.filter((c) => c.communitiesActive.length > 0).length,
    totalLtvMinor: contacts.reduce((sum, c) => sum + c.ltvMinor, 0),
    currency: defaultCurrency,
  };

  return { contacts, summary, productTitleById, productRows };
}

export async function getAudienceStudioState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<AudienceStudioState> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      currencyDefault: workspaces.currencyDefault,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const [{ contacts, summary, productTitleById, productRows }, couponRows, broadcastRows] =
    await Promise.all([
      buildAudienceContacts(db, workspaceId, ws.currencyDefault),
      db
        .select()
        .from(coupons)
        .where(eq(coupons.workspaceId, workspaceId))
        .orderBy(desc(coupons.createdAt)),
      db
        .select()
        .from(broadcasts)
        .where(eq(broadcasts.workspaceId, workspaceId))
        .orderBy(desc(broadcasts.createdAt))
        .limit(40),
    ]);

  return {
    workspace: ws,
    contacts,
    summary,
    coupons: couponRows.map((c) => mapCouponRow(c, productTitleById)),
    broadcasts: broadcastRows.map(mapBroadcastRow),
    products: productRows,
  };
}

/**
 * Validates and calculates a promo code discount authoritatively on the server.
 * Used both for public checkout quote preview and inside `createCheckoutOrder`.
 */
export async function evaluateCouponForCheckout(
  db: TapFlowDb,
  params: {
    workspaceId: string;
    productId: string;
    code: string;
    subtotalMinor: number;
    currency: string;
  }
): Promise<EvaluatedCouponQuote> {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!COUPON_CODE_RE.test(normalizedCode)) {
    throw new UserFacingError("Enter a valid promo code (3-32 letters or numbers).");
  }

  const [coupon] = await db
    .select()
    .from(coupons)
    .where(and(eq(coupons.workspaceId, params.workspaceId), sql`upper(${coupons.code}) = ${normalizedCode}`))
    .limit(1);

  if (!coupon) {
    throw new UserFacingError(`Promo code "${normalizedCode}" was not found.`);
  }
  if (coupon.status !== "active") {
    throw new UserFacingError(`Promo code "${coupon.code}" is currently paused.`);
  }
  if (coupon.expiresAt && coupon.expiresAt.getTime() <= Date.now()) {
    throw new UserFacingError(`Promo code "${coupon.code}" has expired.`);
  }
  if (coupon.maxRedemptions != null && coupon.redeemedCount >= coupon.maxRedemptions) {
    throw new UserFacingError(`Promo code "${coupon.code}" has reached its usage limit.`);
  }
  if (coupon.appliesToProductId && coupon.appliesToProductId !== params.productId) {
    throw new UserFacingError(`Promo code "${coupon.code}" does not apply to this offer.`);
  }

  const normalizedCurrency = params.currency.trim().toUpperCase();
  if (coupon.discountType === "fixed_minor" && coupon.currency.toUpperCase() !== normalizedCurrency) {
    throw new UserFacingError(
      `Promo code "${coupon.code}" is priced in ${coupon.currency}, not ${normalizedCurrency}.`
    );
  }
  if (params.subtotalMinor < coupon.minOrderMinor) {
    throw new UserFacingError(
      `Minimum order of ${formatMinorCurrency(coupon.minOrderMinor, normalizedCurrency)} is required to use "${coupon.code}".`
    );
  }

  const discountMinor =
    coupon.discountType === "percent"
      ? Math.min(params.subtotalMinor, Math.floor((params.subtotalMinor * coupon.discountValue) / 100))
      : Math.min(params.subtotalMinor, coupon.discountValue);

  const finalMinor = Math.max(0, params.subtotalMinor - discountMinor);
  const discountLabel =
    coupon.discountType === "percent"
      ? `${coupon.discountValue}% off`
      : `${formatMinorCurrency(coupon.discountValue, coupon.currency)} off`;

  return {
    couponId: coupon.id,
    code: coupon.code,
    discountType: coupon.discountType === "fixed_minor" ? "fixed_minor" : "percent",
    discountValue: coupon.discountValue,
    discountMinor,
    finalMinor,
    discountLabel,
  };
}

export async function upsertCoupon(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  input: UpsertCouponInput
): Promise<CouponDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const parsed = UpsertCouponSchema.parse(input);

  if (parsed.discountType === "percent" && (parsed.discountValue < 1 || parsed.discountValue > 100)) {
    throw new UserFacingError("Percentage discount must be between 1% and 100%.");
  }
  if (parsed.discountType === "fixed_minor" && parsed.discountValue < 100) {
    throw new UserFacingError("Flat discount must be at least 1.00 unit in minor currency.");
  }

  let productTitle: string | null = null;
  const appliesToProductId = parsed.appliesToProductId?.trim() || null;
  if (appliesToProductId) {
    const [prod] = await db
      .select({ id: products.id, title: products.title })
      .from(products)
      .where(and(eq(products.id, appliesToProductId), eq(products.workspaceId, workspaceId)))
      .limit(1);
    if (!prod) {
      throw new UserFacingError("Selected offer was not found in this workspace.");
    }
    productTitle = prod.title;
  }

  const expiresAt = normalizeOptionalDate(parsed.expiresAt, "coupon expiry date");
  const now = new Date();
  const productMap = new Map<string, string>();
  if (appliesToProductId && productTitle) {
    productMap.set(appliesToProductId, productTitle);
  }

  try {
    if (parsed.id) {
      const [updated] = await db
        .update(coupons)
        .set({
          code: parsed.code,
          description: parsed.description,
          discountType: parsed.discountType,
          discountValue: parsed.discountValue,
          currency: parsed.currency,
          minOrderMinor: parsed.minOrderMinor,
          maxRedemptions: parsed.maxRedemptions ?? null,
          appliesToProductId,
          expiresAt,
          status: parsed.status,
          updatedAt: now,
        })
        .where(and(eq(coupons.id, parsed.id), eq(coupons.workspaceId, workspaceId)))
        .returning();

      if (!updated) {
        throw new UserFacingError("Promo code not found");
      }
      return mapCouponRow(updated, productMap);
    }

    const [created] = await db
      .insert(coupons)
      .values({
        id: `cpn_${nanoid(16)}`,
        workspaceId,
        code: parsed.code,
        description: parsed.description,
        discountType: parsed.discountType,
        discountValue: parsed.discountValue,
        currency: parsed.currency,
        minOrderMinor: parsed.minOrderMinor,
        maxRedemptions: parsed.maxRedemptions ?? null,
        redeemedCount: 0,
        appliesToProductId,
        expiresAt,
        status: parsed.status,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to save promo code");
    }
    return mapCouponRow(created, productMap);
  } catch (error) {
    if (isUniqueConstraintViolation(error, "coupons_ws_code_idx")) {
      throw new UserFacingError(`Promo code "${parsed.code}" already exists in your store.`);
    }
    throw error;
  }
}

export async function toggleCouponStatus(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  couponId: string,
  nextStatus: CouponStatus
): Promise<CouponDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const status = nextStatus === "paused" ? "paused" : "active";

  const [updated] = await db
    .update(coupons)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(coupons.id, couponId.trim()), eq(coupons.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new UserFacingError("Promo code not found");
  }
  return mapCouponRow(updated, new Map());
}

export async function deleteCoupon(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  couponId: string
): Promise<{ id: string }> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [deleted] = await db
    .delete(coupons)
    .where(and(eq(coupons.id, couponId.trim()), eq(coupons.workspaceId, workspaceId)))
    .returning();

  if (!deleted) {
    throw new UserFacingError("Promo code not found");
  }
  return { id: deleted.id };
}

export async function sendAudienceBroadcast(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  input: SendBroadcastInput
): Promise<{ broadcast: BroadcastDto; shareCopyText: string }> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const parsed = SendBroadcastSchema.parse(input);
  const safeCtaUrl = sanitizeBroadcastUrl(parsed.ctaUrl);
  const cleanCouponCode = parsed.attachedCouponCode?.trim().toUpperCase() || null;

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      currencyDefault: workspaces.currencyDefault,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  if (cleanCouponCode) {
    const [coupon] = await db
      .select({ id: coupons.id })
      .from(coupons)
      .where(
        and(eq(coupons.workspaceId, workspaceId), sql`upper(${coupons.code}) = ${cleanCouponCode}`)
      )
      .limit(1);
    if (!coupon) {
      throw new UserFacingError(`Attached promo code "${cleanCouponCode}" was not found.`);
    }
  }

  const { contacts } = await buildAudienceContacts(db, workspaceId, ws.currencyDefault);
  const matchingContacts = contacts.filter((c) => c.segments.includes(parsed.segment));

  const broadcastId = `brd_${nanoid(16)}`;
  const env = loadEnvConfig();
  const defaultStoreUrl = `${env.appUrl.replace(/\/+$/, "")}/@${ws.handle}`;
  const effectiveCtaUrl = safeCtaUrl ?? defaultStoreUrl;

  let recipientCount = matchingContacts.length;
  let deliveredCount = 0;
  let status = "prepared";

  if (parsed.channel === "email") {
    const emailContacts = matchingContacts.filter((c): c is AudienceContactDto & { email: string } =>
      Boolean(c.email?.trim())
    );
    if (emailContacts.length === 0) {
      throw new UserFacingError(
        "No contacts with an email address match this segment yet. Switch to WhatsApp/Telegram blast copy or collect contacts first."
      );
    }

    recipientCount = emailContacts.length;
    const sender = createEmailSender({
      apiKey: env.resendApiKey,
      fromEmail: env.resendFromEmail,
    });

    for (const contact of emailContacts) {
      const result = await sender.sendBroadcastEmail({
        broadcastId,
        creatorName: ws.displayName,
        toEmail: contact.email,
        subject: parsed.subject,
        bodyText: parsed.bodyText,
        couponCode: cleanCouponCode,
        ctaLabel: parsed.ctaLabel?.trim() || "Explore Offers",
        ctaUrl: effectiveCtaUrl,
      });
      if (result.ok) {
        deliveredCount += 1;
      }
    }

    status = deliveredCount === recipientCount ? "sent" : "partial";
  } else if (parsed.channel === "whatsapp_copy") {
    deliveredCount = matchingContacts.filter((c) => Boolean(c.phone?.trim())).length;
  } else {
    deliveredCount = matchingContacts.length;
  }

  const [created] = await db
    .insert(broadcasts)
    .values({
      id: broadcastId,
      workspaceId,
      segment: parsed.segment,
      channel: parsed.channel,
      subject: parsed.subject,
      bodyText: parsed.bodyText,
      ctaLabel: parsed.ctaLabel?.trim() || null,
      ctaUrl: effectiveCtaUrl,
      attachedCouponCode: cleanCouponCode,
      recipientCount,
      deliveredCount,
      status,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to record broadcast campaign");
  }

  const shareCopyLines = [
    `*${parsed.subject}*`,
    "",
    parsed.bodyText,
    ...(cleanCouponCode ? ["", `Use code *${cleanCouponCode}* at checkout`] : []),
    `Link: ${effectiveCtaUrl}`,
  ];

  return {
    broadcast: mapBroadcastRow(created),
    shareCopyText: shareCopyLines.join("\n"),
  };
}
