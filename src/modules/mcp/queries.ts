import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  automationFlows,
  changeProposals,
  channelConnections,
  orders,
  paymentRails,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import { computeClosedWindowAnalytics } from "@/modules/attribution";
import type { AutoDmStep } from "@/modules/automations/engine";

export const CHARACTER_LIMIT = 20_000;

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 100;
const DAY_MS = 86_400_000;

const OFFER_STATUSES = ["draft", "published", "archived"] as const;
const ORDER_STATUSES = [
  "pending",
  "awaiting_proof",
  "settling",
  "paid",
  "refunded",
  "failed",
] as const;
const PRODUCT_KINDS = [
  "digital",
  "booking_1on1",
  "webinar",
  "course",
  "community",
  "link",
] as const;
const CHANNEL_SCOPES = [
  "whatsapp",
  "instagram",
  "messenger",
  "telegram",
  "omnichannel",
] as const;

const DraftStepSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("send_reply"),
    text: z.string().trim().min(1, "Reply text is required").max(2000),
  }),
  z.strictObject({
    type: z.literal("attach_product_offer"),
    productId: z.string().trim().min(1, "Product ID is required"),
    secretDiscountBps: z.number().int().min(0).max(9500).optional(),
    secretExpiryMinutes: z.number().int().min(5).max(10_080).optional(),
  }),
  z.strictObject({
    type: z.literal("capture_lead"),
  }),
  z.strictObject({
    type: z.literal("delay_followup"),
    delayMinutes: z.number().int().min(1).max(43_200),
    text: z.string().trim().min(1, "Follow-up message is required").max(2000),
  }),
]);

const UpsertDraftOfferSchema = z.strictObject({
  targetId: z.string().trim().min(1).optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1, "Offer title is required").max(120),
  description: z.string().trim().max(1000).default(""),
  kind: z.enum(PRODUCT_KINDS).default("digital"),
  priceMinor: z.number().int().min(0).max(100_000_000),
  compareAtMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.enum(["INR", "USD"]).optional(),
  taxRateBps: z.number().int().min(0).max(10_000).default(0),
});

const UpsertDraftFlowSchema = z.strictObject({
  flowId: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "Flow name is required").max(100),
  channelScope: z.enum(CHANNEL_SCOPES).default("omnichannel"),
  keywords: z
    .array(z.string().trim().min(1).max(60))
    .min(1, "At least one trigger keyword is required")
    .max(25),
  fuzzyHinglish: z.boolean().default(true),
  excludeKeywords: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
  steps: z.array(DraftStepSchema).min(1, "At least one automation step is required").max(10),
});

export type UpsertDraftOfferInput = z.input<typeof UpsertDraftOfferSchema>;
export type UpsertDraftFlowInput = z.input<typeof UpsertDraftFlowSchema>;

export interface McpPaginatedResult<T> {
  items: T[];
  total: number;
  count: number;
  offset: number;
  has_more: boolean;
  next_offset?: number;
}

export interface McpWorkspaceSummaryItem {
  id: string;
  handle: string;
  displayName: string;
  planTier: string;
  currencyDefault: string;
  role: string;
}

export interface McpWorkspaceSummaryDto {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  themeConfig: {
    preset: "studio_paper" | "minimal_mono" | "sandstone_warm" | "midnight_slate";
    layout: "list" | "bento_pro";
    hideBrandBadge?: boolean;
  };
  currencyDefault: string;
  countryCode: string;
  planTier: string;
  counts: {
    offersTotal: number;
    offersPublished: number;
    offersDraft: number;
    flowsTotal: number;
    flowsLive: number;
    ordersPaid: number;
    ordersPending: number;
    pendingProposals: number;
  };
  connectedChannels: Array<{ channel: string; status: string }>;
  activeRailTypes: string[];
}

export interface McpOfferDto {
  id: string;
  workspaceId: string;
  slug: string;
  kind: string;
  title: string;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  taxRateBps: number;
  pwywMinMinor: number | null;
  geoPppUsdMinor: number | null;
  status: string;
  sortOrder: number;
  createdAt: Date;
}

export interface McpOrderDto {
  id: string;
  workspaceId: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  buyerEmail: string;
  railType: string;
  grossMinor: number;
  taxMinor: number;
  bumpMinor: number;
  currency: string;
  status: string;
  invoiceNumber: string | null;
  utrReference: string | null;
  createdAt: Date;
}

export interface McpDraftFlowDto {
  id: string;
  workspaceId: string;
  name: string;
  channelScope: string;
  triggerRulesJson: {
    keywords: string[];
    fuzzyHinglish: boolean;
    excludeKeywords?: string[];
  };
  draftStepsJson: AutoDmStep[];
  hasLiveSteps: boolean;
  status: string;
  updatedAt: Date;
}

function clampPagination(options?: { limit?: number; offset?: number }): {
  limit: number;
  offset: number;
} {
  const rawLimit = options?.limit;
  const limit =
    typeof rawLimit === "number" && Number.isFinite(rawLimit)
      ? Math.min(Math.max(1, Math.trunc(rawLimit)), MAX_PAGE_LIMIT)
      : DEFAULT_PAGE_LIMIT;
  const rawOffset = options?.offset;
  const offset =
    typeof rawOffset === "number" && Number.isFinite(rawOffset)
      ? Math.max(0, Math.trunc(rawOffset))
      : 0;
  return { limit, offset };
}

function buildPaginatedResult<T>(
  items: T[],
  total: number,
  offset: number
): McpPaginatedResult<T> {
  const nextOffset = offset + items.length;
  const hasMore = total > nextOffset;
  return {
    items,
    total,
    count: items.length,
    offset,
    has_more: hasMore,
    ...(hasMore ? { next_offset: nextOffset } : {}),
  };
}

function assertWorkspaceId(workspaceId: string): string {
  const clean = typeof workspaceId === "string" ? workspaceId.trim() : "";
  if (!clean) {
    throw new UserFacingError("Workspace ID is required");
  }
  return clean;
}

function slugifyOfferFragment(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 60);
  if (cleaned.length >= 2 && /^[a-z0-9]/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

async function resolveUniqueOfferSlug(
  db: TapFlowDb,
  workspaceId: string,
  baseSlug: string
): Promise<string> {
  const existingRows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(eq(products.workspaceId, workspaceId));
  const used = new Set(existingRows.map((row) => row.slug));

  if (!used.has(baseSlug)) {
    return baseSlug;
  }
  for (let i = 2; i < 100; i++) {
    const candidate = `${baseSlug.slice(0, 68)}-${i}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `${baseSlug.slice(0, 60)}-${nanoid(6).toLowerCase()}`;
}

function normalizeKeywordList(rawList: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of rawList) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

/**
 * Lists workspaces where `userId` currently holds an active `workspace_members` row.
 */
export async function listAccessibleWorkspacesForMcp(
  db: TapFlowDb,
  userId: string,
  options?: { limit?: number; offset?: number }
): Promise<McpPaginatedResult<McpWorkspaceSummaryItem>> {
  const cleanUserId = typeof userId === "string" ? userId.trim() : "";
  if (!cleanUserId) {
    throw new UserFacingError("User ID is required to list accessible workspaces");
  }

  const { limit, offset } = clampPagination(options);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, cleanUserId));

  const total = Number(countRow?.count ?? 0);

  const items = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      planTier: workspaces.planTier,
      currencyDefault: workspaces.currencyDefault,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, cleanUserId))
    .orderBy(asc(workspaces.createdAt), asc(workspaces.id))
    .limit(limit)
    .offset(offset);

  return buildPaginatedResult(items, total, offset);
}

/**
 * Returns non-secret workspace metadata, catalog/order/flow/proposal counts, connected channels,
 * and active payment rail types for a workspace.
 */
export async function getWorkspaceSummaryForMcp(
  db: TapFlowDb,
  workspaceId: string
): Promise<McpWorkspaceSummaryDto> {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      themeConfigJson: workspaces.themeConfigJson,
      currencyDefault: workspaces.currencyDefault,
      countryCode: workspaces.countryCode,
      planTier: workspaces.planTier,
    })
    .from(workspaces)
    .where(eq(workspaces.id, cleanWorkspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const [offerRows, flowRows, orderRows, pendingProposalsRow, channelRows, railRows] =
    await Promise.all([
      db
        .select({ status: products.status })
        .from(products)
        .where(eq(products.workspaceId, cleanWorkspaceId)),
      db
        .select({ status: automationFlows.status })
        .from(automationFlows)
        .where(eq(automationFlows.workspaceId, cleanWorkspaceId)),
      db
        .select({ status: orders.status })
        .from(orders)
        .where(eq(orders.workspaceId, cleanWorkspaceId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(changeProposals)
        .where(
          and(
            eq(changeProposals.workspaceId, cleanWorkspaceId),
            eq(changeProposals.status, "pending_approval")
          )
        ),
      db
        .select({
          channel: channelConnections.channel,
          status: channelConnections.status,
        })
        .from(channelConnections)
        .where(eq(channelConnections.workspaceId, cleanWorkspaceId)),
      db
        .select({ railType: paymentRails.railType })
        .from(paymentRails)
        .where(
          and(eq(paymentRails.workspaceId, cleanWorkspaceId), eq(paymentRails.isLive, true))
        ),
    ]);

  const activeRailTypes = Array.from(new Set(railRows.map((r) => r.railType))).sort();

  return {
    id: ws.id,
    handle: ws.handle,
    displayName: ws.displayName,
    bio: ws.bio,
    themeConfig: {
      preset: ws.themeConfigJson.preset,
      layout: ws.themeConfigJson.layout,
      ...(typeof ws.themeConfigJson.hideBrandBadge === "boolean"
        ? { hideBrandBadge: ws.themeConfigJson.hideBrandBadge }
        : {}),
    },
    currencyDefault: ws.currencyDefault,
    countryCode: ws.countryCode,
    planTier: ws.planTier,
    counts: {
      offersTotal: offerRows.length,
      offersPublished: offerRows.filter((o) => o.status === "published").length,
      offersDraft: offerRows.filter((o) => o.status === "draft").length,
      flowsTotal: flowRows.length,
      flowsLive: flowRows.filter((f) => f.status === "live").length,
      ordersPaid: orderRows.filter((o) => o.status === "paid").length,
      ordersPending: orderRows.filter(
        (o) => o.status === "pending" || o.status === "awaiting_proof" || o.status === "settling"
      ).length,
      pendingProposals: Number(pendingProposalsRow[0]?.count ?? 0),
    },
    connectedChannels: channelRows,
    activeRailTypes,
  };
}

/**
 * Lists non-secret storefront offers in a workspace with optional status filter and pagination.
 */
export async function listPaginatedOffersForMcp(
  db: TapFlowDb,
  workspaceId: string,
  options?: { status?: string; limit?: number; offset?: number }
): Promise<McpPaginatedResult<McpOfferDto>> {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);
  const { limit, offset } = clampPagination(options);

  const rawStatus = options?.status?.trim();
  let statusFilter: (typeof OFFER_STATUSES)[number] | undefined;
  if (rawStatus && rawStatus !== "all") {
    if (!(OFFER_STATUSES as readonly string[]).includes(rawStatus)) {
      throw new UserFacingError(`Invalid offer status filter: '${rawStatus}'`);
    }
    statusFilter = rawStatus as (typeof OFFER_STATUSES)[number];
  }

  const whereClause = statusFilter
    ? and(eq(products.workspaceId, cleanWorkspaceId), eq(products.status, statusFilter))
    : eq(products.workspaceId, cleanWorkspaceId);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .where(whereClause);
  const total = Number(countRow?.count ?? 0);

  const items = await db
    .select({
      id: products.id,
      workspaceId: products.workspaceId,
      slug: products.slug,
      kind: products.kind,
      title: products.title,
      description: products.description,
      priceMinor: products.priceMinor,
      compareAtMinor: products.compareAtMinor,
      currency: products.currency,
      taxRateBps: products.taxRateBps,
      pwywMinMinor: products.pwywMinMinor,
      geoPppUsdMinor: products.geoPppUsdMinor,
      status: products.status,
      sortOrder: products.sortOrder,
      createdAt: products.createdAt,
    })
    .from(products)
    .where(whereClause)
    .orderBy(asc(products.sortOrder), asc(products.createdAt), asc(products.id))
    .limit(limit)
    .offset(offset);

  return buildPaginatedResult(items, total, offset);
}

/**
 * Lists non-secret orders in a workspace with optional status filter and deterministic pagination.
 */
export async function listPaginatedOrdersForMcp(
  db: TapFlowDb,
  workspaceId: string,
  options?: { status?: string; limit?: number; offset?: number }
): Promise<McpPaginatedResult<McpOrderDto>> {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);
  const { limit, offset } = clampPagination(options);

  const rawStatus = options?.status?.trim();
  let statusFilter: (typeof ORDER_STATUSES)[number] | undefined;
  if (rawStatus && rawStatus !== "all") {
    if (!(ORDER_STATUSES as readonly string[]).includes(rawStatus)) {
      throw new UserFacingError(`Invalid order status filter: '${rawStatus}'`);
    }
    statusFilter = rawStatus as (typeof ORDER_STATUSES)[number];
  }

  const whereClause = statusFilter
    ? and(eq(orders.workspaceId, cleanWorkspaceId), eq(orders.status, statusFilter))
    : eq(orders.workspaceId, cleanWorkspaceId);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders)
    .where(whereClause);
  const total = Number(countRow?.count ?? 0);

  const items = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      productTitle: products.title,
      productSlug: products.slug,
      buyerEmail: orders.buyerEmail,
      railType: orders.railType,
      grossMinor: orders.grossMinor,
      taxMinor: orders.taxMinor,
      bumpMinor: orders.bumpMinor,
      currency: orders.currency,
      status: orders.status,
      invoiceNumber: orders.invoiceNumber,
      utrReference: orders.utrReference,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(whereClause)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit)
    .offset(offset);

  return buildPaginatedResult(items, total, offset);
}

/**
 * Computes closed-window paid-only analytics and attribution ROAS for a workspace.
 */
export async function getAnalyticsReportForMcp(
  db: TapFlowDb,
  workspaceId: string,
  options?: { windowDays?: number }
) {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);
  const rawDays = options?.windowDays;
  const windowDays =
    typeof rawDays === "number" && Number.isFinite(rawDays)
      ? Math.min(Math.max(1, Math.trunc(rawDays)), 365)
      : 30;

  const to = new Date();
  const from = new Date(to.getTime() - windowDays * DAY_MS);
  return computeClosedWindowAnalytics(db, cleanWorkspaceId, { from, to });
}

function mapProductRowToMcpOffer(row: typeof products.$inferSelect): McpOfferDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    description: row.description,
    priceMinor: row.priceMinor,
    compareAtMinor: row.compareAtMinor,
    currency: row.currency,
    taxRateBps: row.taxRateBps,
    pwywMinMinor: row.pwywMinMinor,
    geoPppUsdMinor: row.geoPppUsdMinor,
    status: row.status,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  };
}

/**
 * Creates or updates a storefront offer strictly in `status = "draft"`.
 * Rejects attempts to edit existing non-draft (`published` / `archived`) offers directly.
 */
export async function upsertDraftOfferFromAi(
  db: TapFlowDb,
  workspaceId: string,
  rawInput: UpsertDraftOfferInput
): Promise<McpOfferDto> {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);
  const parsed = UpsertDraftOfferSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues[0]?.message ?? "Invalid draft offer input");
  }
  const input = parsed.data;

  const [ws] = await db
    .select({ id: workspaces.id, currencyDefault: workspaces.currencyDefault })
    .from(workspaces)
    .where(eq(workspaces.id, cleanWorkspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  if (input.targetId) {
    const [existing] = await db
      .select({
        id: products.id,
        status: products.status,
        currency: products.currency,
      })
      .from(products)
      .where(and(eq(products.id, input.targetId), eq(products.workspaceId, cleanWorkspaceId)))
      .limit(1);

    if (!existing) {
      throw new UserFacingError("Offer not found in workspace");
    }
    if (existing.status !== "draft") {
      throw new UserFacingError(
        `Cannot edit offer with status '${existing.status}' directly via mcp:draft; use tapflow_propose_live_change to stage a proposal for human approval.`
      );
    }

    const [updated] = await db
      .update(products)
      .set({
        title: input.title,
        description: input.description,
        kind: input.kind,
        priceMinor: input.priceMinor,
        compareAtMinor: input.compareAtMinor ?? null,
        currency: input.currency ?? existing.currency,
        taxRateBps: input.taxRateBps,
        status: "draft",
      })
      .where(
        and(
          eq(products.id, existing.id),
          eq(products.workspaceId, cleanWorkspaceId),
          eq(products.status, "draft")
        )
      )
      .returning();

    if (!updated) {
      throw new UserFacingError("Draft offer could not be updated because its status changed");
    }
    return mapProductRowToMcpOffer(updated);
  }

  const existingSortRows = await db
    .select({ sortOrder: products.sortOrder })
    .from(products)
    .where(eq(products.workspaceId, cleanWorkspaceId));
  const maxOrder = existingSortRows.reduce((max, row) => Math.max(max, row.sortOrder), -1);

  const baseSlug = slugifyOfferFragment(input.slug ?? input.title, "offer");
  const slug = await resolveUniqueOfferSlug(db, cleanWorkspaceId, baseSlug);
  const currency = input.currency ?? (ws.currencyDefault === "USD" ? "USD" : "INR");

  const [inserted] = await db
    .insert(products)
    .values({
      id: `p_${nanoid(16)}`,
      workspaceId: cleanWorkspaceId,
      slug,
      kind: input.kind,
      title: input.title,
      description: input.description,
      priceMinor: input.priceMinor,
      compareAtMinor: input.compareAtMinor ?? null,
      currency,
      taxRateBps: input.taxRateBps,
      status: "draft",
      sortOrder: maxOrder + 1,
    })
    .returning();

  if (!inserted) {
    throw new Error("Failed to create draft offer");
  }
  return mapProductRowToMcpOffer(inserted);
}

/**
 * Creates or updates an AutoDM flow's draft steps (`draftStepsJson`) and trigger rules
 * (`triggerRulesJson`) strictly without modifying `liveStepsJson` or `status`.
 */
export async function upsertDraftFlowFromAi(
  db: TapFlowDb,
  workspaceId: string,
  rawInput: UpsertDraftFlowInput
): Promise<McpDraftFlowDto> {
  const cleanWorkspaceId = assertWorkspaceId(workspaceId);
  const parsed = UpsertDraftFlowSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues[0]?.message ?? "Invalid draft flow input");
  }
  const input = parsed.data;

  const keywords = normalizeKeywordList(input.keywords);
  if (keywords.length === 0) {
    throw new UserFacingError("At least one valid trigger keyword is required");
  }
  const excludeKeywords = input.excludeKeywords
    ? normalizeKeywordList(input.excludeKeywords)
    : undefined;

  const referencedProductIds = Array.from(
    new Set(
      input.steps
        .filter(
          (step): step is Extract<AutoDmStep, { type: "attach_product_offer" }> =>
            step.type === "attach_product_offer"
        )
        .map((step) => step.productId)
    )
  );
  if (referencedProductIds.length > 0) {
    const foundProducts = await db
      .select({ id: products.id })
      .from(products)
      .where(
        and(eq(products.workspaceId, cleanWorkspaceId), inArray(products.id, referencedProductIds))
      );
    if (foundProducts.length !== referencedProductIds.length) {
      throw new UserFacingError("Attached offer was not found in this workspace");
    }
  }

  const triggerRules = {
    keywords,
    fuzzyHinglish: input.fuzzyHinglish,
    ...(excludeKeywords && excludeKeywords.length > 0 ? { excludeKeywords } : {}),
  };
  const now = new Date();

  if (input.flowId) {
    const [existing] = await db
      .select({
        id: automationFlows.id,
        liveStepsJson: automationFlows.liveStepsJson,
        status: automationFlows.status,
      })
      .from(automationFlows)
      .where(
        and(eq(automationFlows.id, input.flowId), eq(automationFlows.workspaceId, cleanWorkspaceId))
      )
      .limit(1);

    if (!existing) {
      throw new UserFacingError("Automation flow not found in workspace");
    }

    await db
      .update(automationFlows)
      .set({
        name: input.name,
        channelScope: input.channelScope,
        triggerRulesJson: triggerRules,
        draftStepsJson: input.steps,
        updatedAt: now,
      })
      .where(
        and(eq(automationFlows.id, existing.id), eq(automationFlows.workspaceId, cleanWorkspaceId))
      );

    return {
      id: existing.id,
      workspaceId: cleanWorkspaceId,
      name: input.name,
      channelScope: input.channelScope,
      triggerRulesJson: triggerRules,
      draftStepsJson: input.steps,
      hasLiveSteps: Array.isArray(existing.liveStepsJson),
      status: existing.status,
      updatedAt: now,
    };
  }

  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, cleanWorkspaceId))
    .limit(1);
  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const newFlowId = `af_${nanoid(16)}`;
  await db.insert(automationFlows).values({
    id: newFlowId,
    workspaceId: cleanWorkspaceId,
    name: input.name,
    channelScope: input.channelScope,
    triggerType: "dm_keyword",
    triggerRulesJson: triggerRules,
    draftStepsJson: input.steps,
    liveStepsJson: null,
    status: "draft",
    updatedAt: now,
  });

  return {
    id: newFlowId,
    workspaceId: cleanWorkspaceId,
    name: input.name,
    channelScope: input.channelScope,
    triggerRulesJson: triggerRules,
    draftStepsJson: input.steps,
    hasLiveSteps: false,
    status: "draft",
    updatedAt: now,
  };
}
