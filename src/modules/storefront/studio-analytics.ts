import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  analyticsEvents,
  attributionTouches,
  orders,
  products,
  workspaces,
} from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

const DAY_MS = 86_400_000;
const SOURCE_CHANNEL_RE = /^[a-z0-9_-]{2,32}$/;

export const STOREFRONT_TELEMETRY_EVENTS = ["storefront_view", "offer_click"] as const;
export type StorefrontTelemetryEventName = (typeof STOREFRONT_TELEMETRY_EVENTS)[number];

const RecordStorefrontEventSchema = z.object({
  workspaceId: z.string().trim().min(1).max(128),
  eventName: z.enum(STOREFRONT_TELEMETRY_EVENTS),
  productId: z.string().trim().min(1).max(128).optional().nullable(),
  sourceChannel: z.string().trim().max(32).optional().nullable(),
});

export interface StorefrontOfferAnalyticsRow {
  productId: string;
  title: string;
  kind: string;
  status: string;
  priceMinor: number;
  currency: string;
  clicksCount: number;
  checkoutsStartedCount: number;
  paidOrdersCount: number;
  revenueMinor: number;
}

export interface StorefrontChannelAnalyticsRow {
  channel: string;
  visitsCount: number;
  paidOrdersCount: number;
}

export interface StorefrontCurrencyRevenueRow {
  currency: string;
  paidOrdersCount: number;
  paidRevenueMinor: number;
}

export interface StorefrontStudioAnalyticsDto {
  windowDays: 7 | 30 | 90;
  defaultCurrency: string;
  storefrontViews: number;
  offerClicks: number;
  checkoutsStarted: number;
  paidOrders: number;
  ctrBps: number;
  checkoutRateBps: number;
  currencyRevenue: StorefrontCurrencyRevenueRow[];
  topOffers: StorefrontOfferAnalyticsRow[];
  topChannels: StorefrontChannelAnalyticsRow[];
}

function normalizeOptionalChannel(raw?: string | null): string {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean) return "direct";
  return SOURCE_CHANNEL_RE.test(clean) ? clean : "direct";
}

/**
 * Records a lightweight first-party storefront view or offer tap into `analytics_events`.
 * Never stores buyer PII; validates workspace and optional product ownership first.
 */
export async function recordStorefrontEvent(
  db: TapFlowDb,
  rawInput: z.input<typeof RecordStorefrontEventSchema>
): Promise<{ eventId: string; eventName: StorefrontTelemetryEventName }> {
  const input = RecordStorefrontEventSchema.parse(rawInput);

  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  let validatedProductId: string | null = null;
  if (input.productId) {
    const [prod] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, input.productId), eq(products.workspaceId, ws.id)))
      .limit(1);
    if (!prod) {
      throw new UserFacingError("Offer not found in workspace");
    }
    validatedProductId = prod.id;
  }

  const eventId = `evt_${nanoid(16)}`;
  const sourceChannel = normalizeOptionalChannel(input.sourceChannel);

  await db.insert(analyticsEvents).values({
    id: eventId,
    workspaceId: ws.id,
    eventName: input.eventName,
    productId: validatedProductId,
    metaJson: { sourceChannel },
  });

  return { eventId, eventName: input.eventName };
}

/**
 * Computes beginner-readable Storefront Analytics (`Visits -> Offer Clicks -> Checkouts -> Paid`)
 * strictly from non-secret DB telemetry after verifying `analyst` workspace role.
 */
export async function getStorefrontStudioAnalytics(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  days: 7 | 30 | 90 = 30
): Promise<StorefrontStudioAnalyticsDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");
  const windowDays: 7 | 30 | 90 = days === 7 || days === 90 ? days : 30;
  const to = new Date();
  const from = new Date(to.getTime() - windowDays * DAY_MS);

  const [ws] = await db
    .select({ id: workspaces.id, currencyDefault: workspaces.currencyDefault })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const [productRows, eventRows, touchRows, paidOrderRows] = await Promise.all([
    db
      .select({
        id: products.id,
        title: products.title,
        kind: products.kind,
        status: products.status,
        priceMinor: products.priceMinor,
        currency: products.currency,
        sortOrder: products.sortOrder,
      })
      .from(products)
      .where(eq(products.workspaceId, workspaceId))
      .orderBy(asc(products.sortOrder), asc(products.id)),
    db
      .select({
        eventName: analyticsEvents.eventName,
        productId: analyticsEvents.productId,
        metaJson: analyticsEvents.metaJson,
      })
      .from(analyticsEvents)
      .where(
        and(
          eq(analyticsEvents.workspaceId, workspaceId),
          inArray(analyticsEvents.eventName, [
            "storefront_view",
            "offer_click",
            "checkout_started",
          ]),
          gte(analyticsEvents.createdAt, from),
          lte(analyticsEvents.createdAt, to)
        )
      ),
    db
      .select({
        id: attributionTouches.id,
        sourceChannel: attributionTouches.sourceChannel,
      })
      .from(attributionTouches)
      .where(
        and(
          eq(attributionTouches.workspaceId, workspaceId),
          gte(attributionTouches.createdAt, from),
          lte(attributionTouches.createdAt, to)
        )
      ),
    db
      .select({
        id: orders.id,
        productId: orders.productId,
        grossMinor: orders.grossMinor,
        currency: orders.currency,
        attributionId: orders.attributionId,
      })
      .from(orders)
      .where(
        and(
          eq(orders.workspaceId, workspaceId),
          eq(orders.status, "paid"),
          gte(orders.createdAt, from),
          lte(orders.createdAt, to)
        )
      ),
  ]);

  let storefrontViews = 0;
  let offerClicks = 0;
  let checkoutsStarted = 0;

  const clicksByProduct = new Map<string, number>();
  const startedByProduct = new Map<string, number>();
  const channelVisitsMap = new Map<string, number>();

  for (const evt of eventRows) {
    if (evt.eventName === "storefront_view") {
      storefrontViews += 1;
      const meta = evt.metaJson as { sourceChannel?: unknown } | null;
      const channel =
        typeof meta?.sourceChannel === "string"
          ? normalizeOptionalChannel(meta.sourceChannel)
          : "direct";
      channelVisitsMap.set(channel, (channelVisitsMap.get(channel) ?? 0) + 1);
    } else if (evt.eventName === "offer_click") {
      offerClicks += 1;
      if (evt.productId) {
        clicksByProduct.set(evt.productId, (clicksByProduct.get(evt.productId) ?? 0) + 1);
      }
    } else if (evt.eventName === "checkout_started") {
      checkoutsStarted += 1;
      if (evt.productId) {
        startedByProduct.set(evt.productId, (startedByProduct.get(evt.productId) ?? 0) + 1);
      }
    }
  }

  const touchChannelById = new Map<string, string>();
  for (const touch of touchRows) {
    const ch = normalizeOptionalChannel(touch.sourceChannel);
    touchChannelById.set(touch.id, ch);
    if (storefrontViews === 0) {
      channelVisitsMap.set(ch, (channelVisitsMap.get(ch) ?? 0) + 1);
    }
  }

  const paidOrdersByProduct = new Map<string, number>();
  const paidRevenueByProduct = new Map<string, number>();
  const currencyMap = new Map<string, StorefrontCurrencyRevenueRow>();
  const channelPaidOrdersMap = new Map<string, number>();

  for (const order of paidOrderRows) {
    paidOrdersByProduct.set(order.productId, (paidOrdersByProduct.get(order.productId) ?? 0) + 1);
    paidRevenueByProduct.set(
      order.productId,
      (paidRevenueByProduct.get(order.productId) ?? 0) + order.grossMinor
    );

    const curr = currencyMap.get(order.currency) ?? {
      currency: order.currency,
      paidOrdersCount: 0,
      paidRevenueMinor: 0,
    };
    curr.paidOrdersCount += 1;
    curr.paidRevenueMinor += order.grossMinor;
    currencyMap.set(order.currency, curr);

    const ch = order.attributionId
      ? (touchChannelById.get(order.attributionId) ?? "direct")
      : "direct";
    channelPaidOrdersMap.set(ch, (channelPaidOrdersMap.get(ch) ?? 0) + 1);
  }

  const topOffers: StorefrontOfferAnalyticsRow[] = productRows
    .map((p) => ({
      productId: p.id,
      title: p.title,
      kind: p.kind,
      status: p.status,
      priceMinor: p.priceMinor,
      currency: p.currency,
      clicksCount: clicksByProduct.get(p.id) ?? 0,
      checkoutsStartedCount: startedByProduct.get(p.id) ?? 0,
      paidOrdersCount: paidOrdersByProduct.get(p.id) ?? 0,
      revenueMinor: paidRevenueByProduct.get(p.id) ?? 0,
    }))
    .sort(
      (a, b) =>
        b.revenueMinor - a.revenueMinor ||
        b.clicksCount - a.clicksCount ||
        b.paidOrdersCount - a.paidOrdersCount ||
        a.title.localeCompare(b.title)
    );

  const channelKeys = new Set<string>([
    ...channelVisitsMap.keys(),
    ...channelPaidOrdersMap.keys(),
  ]);
  const topChannels: StorefrontChannelAnalyticsRow[] = Array.from(channelKeys)
    .map((channel) => ({
      channel,
      visitsCount: channelVisitsMap.get(channel) ?? 0,
      paidOrdersCount: channelPaidOrdersMap.get(channel) ?? 0,
    }))
    .sort((a, b) => b.visitsCount - a.visitsCount || b.paidOrdersCount - a.paidOrdersCount);

  const paidOrders = paidOrderRows.length;
  const ctrBps =
    storefrontViews > 0 ? Math.min(10_000, Math.round((offerClicks * 10_000) / storefrontViews)) : 0;
  const checkoutRateBps =
    offerClicks > 0
      ? Math.min(10_000, Math.round((paidOrders * 10_000) / offerClicks))
      : checkoutsStarted > 0
        ? Math.min(10_000, Math.round((paidOrders * 10_000) / checkoutsStarted))
        : 0;

  return {
    windowDays,
    defaultCurrency: ws.currencyDefault,
    storefrontViews,
    offerClicks,
    checkoutsStarted,
    paidOrders,
    ctrBps,
    checkoutRateBps,
    currencyRevenue: Array.from(currencyMap.values()).sort(
      (a, b) => b.paidRevenueMinor - a.paidRevenueMinor || a.currency.localeCompare(b.currency)
    ),
    topOffers,
    topChannels,
  };
}
