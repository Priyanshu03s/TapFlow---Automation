import { desc, eq, inArray, sql } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { ledgerSplits, orders, paymentRails, products, workspaces } from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import {
  computeClosedWindowAnalytics,
  type ClosedWindowAnalyticsSummary,
} from "@/modules/attribution";
import type { PaymentRailType } from "@/modules/payments/types";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

const MAX_ORDERS_LIMIT = 100;
const DAY_MS = 86_400_000;

export interface DashboardPaymentRailDto {
  id: string;
  railType: PaymentRailType;
  label: string;
  publicConfigJson: {
    upiId?: string;
    upiName?: string;
    keyId?: string;
  };
  hasSecret: boolean;
  isDefault: boolean;
  isLive: boolean;
  createdAt: Date;
}

export interface DashboardPaymentsStateDto {
  workspace: {
    id: string;
    handle: string;
    displayName: string;
    currencyDefault: string;
    taxProfileJson: {
      gstin?: string;
      stateCode?: string;
      legalName?: string;
    } | null;
  };
  rails: DashboardPaymentRailDto[];
}

export interface DashboardOrderSplitDto {
  id: string;
  recipientLabel: string;
  recipientRole: string;
  shareBps: number;
  recipientShareMinor: number;
  currency: string;
  settlementStatus: string;
}

export interface DashboardOrderItemDto {
  id: string;
  workspaceId: string;
  productId: string;
  productTitle: string;
  productSlug: string;
  productKind: string;
  buyerEmail: string;
  buyerPhone: string | null;
  railType: string;
  grossMinor: number;
  taxMinor: number;
  bumpMinor: number;
  currency: string;
  status: string;
  gatewayRef: string | null;
  invoiceNumber: string | null;
  utrReference: string | null;
  buyerStateCode: string | null;
  buyerGstin: string | null;
  createdAt: Date;
  splits: DashboardOrderSplitDto[];
}

export interface DashboardOrdersListDto {
  orders: DashboardOrderItemDto[];
}

/**
 * Loads non-secret payment rail configurations (masked `hasSecret` boolean only)
 * and workspace tax/GST profile after enforcing `analyst` RBAC.
 */
export async function getDashboardPaymentsState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardPaymentsStateDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const [workspace] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      currencyDefault: workspaces.currencyDefault,
      taxProfileJson: workspaces.taxProfileJson,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!workspace) {
    throw new UserFacingError("Workspace not found");
  }

  const railRows = await db
    .select({
      id: paymentRails.id,
      railType: paymentRails.railType,
      label: paymentRails.label,
      publicConfigJson: paymentRails.publicConfigJson,
      hasSecret: sql<boolean>`(${paymentRails.encryptedSecrets} IS NOT NULL AND length(trim(${paymentRails.encryptedSecrets})) > 0)`,
      isDefault: paymentRails.isDefault,
      isLive: paymentRails.isLive,
      createdAt: paymentRails.createdAt,
    })
    .from(paymentRails)
    .where(eq(paymentRails.workspaceId, workspaceId))
    .orderBy(desc(paymentRails.isDefault), desc(paymentRails.createdAt));

  return {
    workspace,
    rails: railRows.map((row) => ({
      id: row.id,
      railType: row.railType as PaymentRailType,
      label: row.label,
      publicConfigJson: row.publicConfigJson ?? {},
      hasSecret: Boolean(row.hasSecret),
      isDefault: row.isDefault,
      isLive: row.isLive,
      createdAt: row.createdAt,
    })),
  };
}

/**
 * Lists recent orders for a workspace joined with offer metadata and split ledger lines
 * after enforcing `analyst` RBAC. Strictly omits capability hashes and payment secrets.
 */
export async function getDashboardOrdersList(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  limit = 50
): Promise<DashboardOrdersListDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const safeLimit = Number.isFinite(limit)
    ? Math.min(Math.max(1, Math.trunc(limit)), MAX_ORDERS_LIMIT)
    : 50;

  const orderRows = await db
    .select({
      id: orders.id,
      workspaceId: orders.workspaceId,
      productId: orders.productId,
      productTitle: products.title,
      productSlug: products.slug,
      productKind: products.kind,
      buyerEmail: orders.buyerEmail,
      buyerPhone: orders.buyerPhone,
      railType: orders.railType,
      grossMinor: orders.grossMinor,
      taxMinor: orders.taxMinor,
      bumpMinor: orders.bumpMinor,
      currency: orders.currency,
      status: orders.status,
      gatewayRef: orders.gatewayRef,
      invoiceNumber: orders.invoiceNumber,
      utrReference: orders.utrReference,
      buyerStateCode: orders.buyerStateCode,
      buyerGstin: orders.buyerGstin,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .innerJoin(products, eq(orders.productId, products.id))
    .where(eq(orders.workspaceId, workspaceId))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(safeLimit);

  if (orderRows.length === 0) {
    return { orders: [] };
  }

  const orderIds = orderRows.map((row) => row.id);
  const splitRows = await db
    .select({
      id: ledgerSplits.id,
      orderId: ledgerSplits.orderId,
      recipientLabel: ledgerSplits.recipientLabel,
      recipientRole: ledgerSplits.recipientRole,
      shareBps: ledgerSplits.shareBps,
      recipientShareMinor: ledgerSplits.recipientShareMinor,
      currency: ledgerSplits.currency,
      settlementStatus: ledgerSplits.settlementStatus,
    })
    .from(ledgerSplits)
    .where(inArray(ledgerSplits.orderId, orderIds));

  const splitsByOrderId = new Map<string, DashboardOrderSplitDto[]>();
  for (const split of splitRows) {
    const existing = splitsByOrderId.get(split.orderId) ?? [];
    existing.push({
      id: split.id,
      recipientLabel: split.recipientLabel,
      recipientRole: split.recipientRole,
      shareBps: split.shareBps,
      recipientShareMinor: split.recipientShareMinor,
      currency: split.currency,
      settlementStatus: split.settlementStatus,
    });
    splitsByOrderId.set(split.orderId, existing);
  }

  return {
    orders: orderRows.map((row) => ({
      ...row,
      splits: splitsByOrderId.get(row.id) ?? [],
    })),
  };
}

/**
 * Computes closed-window (`7d` | `30d` | `90d`) paid-only revenue, GST, funnel, and channel ROAS metrics
 * after enforcing `analyst` RBAC.
 */
export async function getDashboardAnalyticsState(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  days: 7 | 30 | 90 = 30
): Promise<ClosedWindowAnalyticsSummary> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");
  const safeDays = days === 7 || days === 90 ? days : 30;
  const to = new Date();
  const from = new Date(to.getTime() - safeDays * DAY_MS);
  return computeClosedWindowAnalytics(db, workspaceId, { from, to });
}
