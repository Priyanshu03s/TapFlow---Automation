import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { TapFlowDb } from "@/db";
import {
  analyticsEvents,
  attributionTouches,
  orders,
  workspaces,
} from "@/db/schema";
import { signHmacToken, verifyHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";

const SOURCE_CHANNEL_REGEX = /^[a-z0-9_-]{2,32}$/;
const MAX_POST_REF_LEN = 80;
const MAX_UTM_KEYS = 10;
const MAX_UTM_KEY_LEN = 64;
const MAX_UTM_VAL_LEN = 120;
const BPS_SCALE = 10_000;
const ATTR_TOKEN_PREFIX = "attr1";

export interface RecordAttributionTouchInput {
  workspaceId: string;
  sourceChannel: string;
  postOrKeywordRef?: string | null;
  utmJson?: Record<string, string>;
}

export interface RecordAttributionTouchResult {
  touchId: string;
  signedToken: string;
  sourceChannel: string;
}

export interface ClosedWindowChannelStat {
  sourceChannel: string;
  postOrKeywordRef: string | null;
  touchesCount: number;
  paidOrdersCount: number;
  paidRevenueMinor: number;
  currency: string;
}

export interface ClosedWindowCurrencyBreakdown {
  currency: string;
  paidRevenueMinor: number;
  paidTaxMinor: number;
  paidOrdersCount: number;
  directRevenueMinor: number;
  directOrdersCount: number;
}

export interface ClosedWindowFunnel {
  checkoutStartedCount: number;
  checkoutCompletedCount: number;
  conversionRateBps: number;
}

export interface ClosedWindowAnalyticsSummary {
  workspaceId: string;
  window: { from: Date; to: Date };
  paidRevenueMinor: number;
  paidTaxMinor: number;
  paidOrdersCount: number;
  directRevenueMinor: number;
  directOrdersCount: number;
  totalTouchesCount: number;
  channels: ClosedWindowChannelStat[];
  currencyBreakdown: ClosedWindowCurrencyBreakdown[];
  funnel: ClosedWindowFunnel;
}

function normalizePostOrKeywordRef(raw?: string | null): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, MAX_POST_REF_LEN) : null;
}

function sanitizeUtmJson(raw?: Record<string, string>): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const sanitized: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(raw)) {
    if (Object.keys(sanitized).length >= MAX_UTM_KEYS) {
      break;
    }
    if (typeof rawVal !== "string") {
      continue;
    }
    const cleanKey = rawKey.trim().slice(0, MAX_UTM_KEY_LEN);
    const cleanVal = rawVal.trim().slice(0, MAX_UTM_VAL_LEN);
    if (!cleanKey || !cleanVal) {
      continue;
    }
    sanitized[cleanKey] = cleanVal;
  }
  return sanitized;
}

function makeChannelKey(sourceChannel: string, postOrKeywordRef: string | null): string {
  return `${sourceChannel}\0${postOrKeywordRef ?? ""}`;
}

/**
 * Verifies an HMAC-signed `attr1.<touchId>.<sig>` attribution token in constant time.
 */
export function verifyAttributionToken(
  token: string,
  secret?: string
): { touchId: string } | null {
  if (typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts[0] !== ATTR_TOKEN_PREFIX) {
    return null;
  }
  const touchId = parts[1] ?? "";
  const sig = parts[2] ?? "";
  if (!touchId || !sig) return null;

  const resolvedSecret = secret ?? loadEnvConfig().authSecret;
  if (!verifyHmacToken(touchId, sig, resolvedSecret)) {
    return null;
  }
  return { touchId };
}

/**
 * Records a first-party attribution touch (`tf_attr`) for a workspace and returns an HMAC-signed token.
 */
export async function recordAttributionTouch(
  db: TapFlowDb,
  input: RecordAttributionTouchInput
): Promise<RecordAttributionTouchResult> {
  const workspaceId = typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
  if (!workspaceId) {
    throw new UserFacingError("Workspace not found");
  }

  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!workspace) {
    throw new UserFacingError("Workspace not found");
  }

  const sourceChannel =
    typeof input.sourceChannel === "string" ? input.sourceChannel.trim().toLowerCase() : "";
  if (!SOURCE_CHANNEL_REGEX.test(sourceChannel)) {
    throw new UserFacingError(
      "Source channel must be 2 to 32 lowercase alphanumeric, underscore, or hyphen characters"
    );
  }

  const postOrKeywordRef = normalizePostOrKeywordRef(input.postOrKeywordRef);
  const utmJson = sanitizeUtmJson(input.utmJson);

  const id = `atr_${nanoid(16)}`;
  const env = loadEnvConfig();
  const signedToken = `${ATTR_TOKEN_PREFIX}.${id}.${signHmacToken(id, env.authSecret)}`;

  await db.insert(attributionTouches).values({
    id,
    workspaceId: workspace.id,
    signedToken,
    sourceChannel,
    postOrKeywordRef,
    utmJson,
  });

  return {
    touchId: id,
    signedToken,
    sourceChannel,
  };
}

/**
 * Computes closed-window `[from, to]` attribution ROAS, currency breakdown, and checkout funnel metrics.
 * Strictly excludes non-`paid` orders (`pending`, `awaiting_proof`, `settling`, `refunded`, `failed`).
 */
export async function computeClosedWindowAnalytics(
  db: TapFlowDb,
  workspaceId: string,
  window: { from: Date; to: Date }
): Promise<ClosedWindowAnalyticsSummary> {
  const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  if (!cleanWorkspaceId) {
    throw new UserFacingError("Workspace not found");
  }

  if (
    !(window.from instanceof Date) ||
    !(window.to instanceof Date) ||
    Number.isNaN(window.from.getTime()) ||
    Number.isNaN(window.to.getTime()) ||
    window.from.getTime() >= window.to.getTime()
  ) {
    throw new UserFacingError("Analytics window 'from' must be strictly before 'to'");
  }

  const [workspace] = await db
    .select({ id: workspaces.id, currencyDefault: workspaces.currencyDefault })
    .from(workspaces)
    .where(eq(workspaces.id, cleanWorkspaceId))
    .limit(1);
  if (!workspace) {
    throw new UserFacingError("Workspace not found");
  }

  const [paidOrderRows, windowTouchRows, eventRows] = await Promise.all([
    db
      .select({
        id: orders.id,
        grossMinor: orders.grossMinor,
        taxMinor: orders.taxMinor,
        currency: orders.currency,
        attributionId: orders.attributionId,
        sourceChannel: attributionTouches.sourceChannel,
        postOrKeywordRef: attributionTouches.postOrKeywordRef,
      })
      .from(orders)
      .leftJoin(
        attributionTouches,
        and(
          eq(orders.attributionId, attributionTouches.id),
          eq(attributionTouches.workspaceId, cleanWorkspaceId)
        )
      )
      .where(
        and(
          eq(orders.workspaceId, cleanWorkspaceId),
          eq(orders.status, "paid"),
          gte(orders.createdAt, window.from),
          lte(orders.createdAt, window.to)
        )
      ),
    db
      .select({
        id: attributionTouches.id,
        sourceChannel: attributionTouches.sourceChannel,
        postOrKeywordRef: attributionTouches.postOrKeywordRef,
      })
      .from(attributionTouches)
      .where(
        and(
          eq(attributionTouches.workspaceId, cleanWorkspaceId),
          gte(attributionTouches.createdAt, window.from),
          lte(attributionTouches.createdAt, window.to)
        )
      ),
    db
      .select({
        eventName: analyticsEvents.eventName,
        orderId: analyticsEvents.orderId,
        orderStatus: orders.status,
      })
      .from(analyticsEvents)
      .leftJoin(
        orders,
        and(
          eq(analyticsEvents.orderId, orders.id),
          eq(orders.workspaceId, cleanWorkspaceId)
        )
      )
      .where(
        and(
          eq(analyticsEvents.workspaceId, cleanWorkspaceId),
          inArray(analyticsEvents.eventName, ["checkout_started", "checkout_payment_completed"]),
          gte(analyticsEvents.createdAt, window.from),
          lte(analyticsEvents.createdAt, window.to)
        )
      ),
  ]);

  const touchMetaByChannelKey = new Map<
    string,
    { sourceChannel: string; postOrKeywordRef: string | null; touchesCount: number }
  >();
  for (const touch of windowTouchRows) {
    const ref = touch.postOrKeywordRef ?? null;
    const key = makeChannelKey(touch.sourceChannel, ref);
    const existing = touchMetaByChannelKey.get(key);
    if (existing) {
      existing.touchesCount += 1;
    } else {
      touchMetaByChannelKey.set(key, {
        sourceChannel: touch.sourceChannel,
        postOrKeywordRef: ref,
        touchesCount: 1,
      });
    }
  }

  let paidRevenueMinor = 0;
  let paidTaxMinor = 0;
  let paidOrdersCount = 0;
  let directRevenueMinor = 0;
  let directOrdersCount = 0;

  const currencyMap = new Map<string, ClosedWindowCurrencyBreakdown>();
  const channelBucketsByKey = new Map<
    string,
    Map<
      string,
      {
        sourceChannel: string;
        postOrKeywordRef: string | null;
        paidOrdersCount: number;
        paidRevenueMinor: number;
        currency: string;
      }
    >
  >();

  for (const row of paidOrderRows) {
    paidRevenueMinor += row.grossMinor;
    paidTaxMinor += row.taxMinor;
    paidOrdersCount += 1;

    let currEntry = currencyMap.get(row.currency);
    if (!currEntry) {
      currEntry = {
        currency: row.currency,
        paidRevenueMinor: 0,
        paidTaxMinor: 0,
        paidOrdersCount: 0,
        directRevenueMinor: 0,
        directOrdersCount: 0,
      };
      currencyMap.set(row.currency, currEntry);
    }
    currEntry.paidRevenueMinor += row.grossMinor;
    currEntry.paidTaxMinor += row.taxMinor;
    currEntry.paidOrdersCount += 1;

    if (row.attributionId && row.sourceChannel) {
      const ref = row.postOrKeywordRef ?? null;
      const chKey = makeChannelKey(row.sourceChannel, ref);
      let currBuckets = channelBucketsByKey.get(chKey);
      if (!currBuckets) {
        currBuckets = new Map();
        channelBucketsByKey.set(chKey, currBuckets);
      }
      const existingBucket = currBuckets.get(row.currency);
      if (existingBucket) {
        existingBucket.paidOrdersCount += 1;
        existingBucket.paidRevenueMinor += row.grossMinor;
      } else {
        currBuckets.set(row.currency, {
          sourceChannel: row.sourceChannel,
          postOrKeywordRef: ref,
          paidOrdersCount: 1,
          paidRevenueMinor: row.grossMinor,
          currency: row.currency,
        });
      }
    } else {
      directRevenueMinor += row.grossMinor;
      directOrdersCount += 1;
      currEntry.directRevenueMinor += row.grossMinor;
      currEntry.directOrdersCount += 1;
    }
  }

  const allChannelKeys = new Set<string>([
    ...touchMetaByChannelKey.keys(),
    ...channelBucketsByKey.keys(),
  ]);

  const channels: ClosedWindowChannelStat[] = [];
  for (const chKey of allChannelKeys) {
    const touchMeta = touchMetaByChannelKey.get(chKey);
    const touchesCount = touchMeta?.touchesCount ?? 0;
    const currBuckets = channelBucketsByKey.get(chKey);

    if (!currBuckets || currBuckets.size === 0) {
      if (touchMeta) {
        channels.push({
          sourceChannel: touchMeta.sourceChannel,
          postOrKeywordRef: touchMeta.postOrKeywordRef,
          touchesCount,
          paidOrdersCount: 0,
          paidRevenueMinor: 0,
          currency: workspace.currencyDefault,
        });
      }
      continue;
    }

    const sortedBuckets = Array.from(currBuckets.values()).sort(
      (a, b) => b.paidRevenueMinor - a.paidRevenueMinor || a.currency.localeCompare(b.currency)
    );
    sortedBuckets.forEach((bucket, index) => {
      channels.push({
        sourceChannel: bucket.sourceChannel,
        postOrKeywordRef: bucket.postOrKeywordRef,
        // Attach touchesCount once on the primary revenue currency to keep totals reconciled.
        touchesCount: index === 0 ? touchesCount : 0,
        paidOrdersCount: bucket.paidOrdersCount,
        paidRevenueMinor: bucket.paidRevenueMinor,
        currency: bucket.currency,
      });
    });
  }

  channels.sort(
    (a, b) =>
      b.paidRevenueMinor - a.paidRevenueMinor ||
      b.touchesCount - a.touchesCount ||
      a.sourceChannel.localeCompare(b.sourceChannel) ||
      (a.postOrKeywordRef ?? "").localeCompare(b.postOrKeywordRef ?? "")
  );

  const currencyBreakdown = Array.from(currencyMap.values()).sort(
    (a, b) => b.paidRevenueMinor - a.paidRevenueMinor || a.currency.localeCompare(b.currency)
  );

  let checkoutStartedCount = 0;
  let checkoutCompletedCount = 0;
  for (const evt of eventRows) {
    if (evt.eventName === "checkout_started") {
      checkoutStartedCount += 1;
    } else if (
      evt.eventName === "checkout_payment_completed" &&
      (evt.orderId === null || evt.orderStatus === "paid")
    ) {
      checkoutCompletedCount += 1;
    }
  }

  const conversionRateBps =
    checkoutStartedCount === 0
      ? 0
      : Math.min(
          BPS_SCALE,
          Math.max(0, Math.round((checkoutCompletedCount * BPS_SCALE) / checkoutStartedCount))
        );

  return {
    workspaceId: cleanWorkspaceId,
    window: { from: window.from, to: window.to },
    paidRevenueMinor,
    paidTaxMinor,
    paidOrdersCount,
    directRevenueMinor,
    directOrdersCount,
    totalTouchesCount: windowTouchRows.length,
    channels,
    currencyBreakdown,
    funnel: {
      checkoutStartedCount,
      checkoutCompletedCount,
      conversionRateBps,
    },
  };
}
