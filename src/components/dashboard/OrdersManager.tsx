"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CheckCircle2, MessageCircle, Receipt, RotateCcw } from "lucide-react";
import { useId, useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import { approveUpiOrderAction, refundOrderAction } from "@/modules/commerce/actions";
import type { DashboardOrderItemDto } from "@/modules/commerce/dashboard-queries";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface OrdersManagerProps {
  workspaceId: string;
  workspaceHandle: string;
  appUrl: string;
  initialOrders: DashboardOrderItemDto[];
  role: WorkspaceRole;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  paid: "border-verified/35 bg-verified-surface text-verified-ink",
  awaiting_proof: "border-amber-300 bg-amber-50 text-amber-900",
  pending: "border-border bg-surface-subtle text-foreground",
  settling: "border-border bg-surface-subtle text-foreground",
  refunded: "border-red-300 bg-red-50 text-red-800",
  failed: "border-red-300 bg-red-50 text-red-800",
};

function buildWhatsAppReceiptHref(
  order: DashboardOrderItemDto,
  appUrl: string
): string | null {
  if (!order.buyerPhone) return null;
  const digits = order.buyerPhone.replace(/[^\d]/g, "");
  if (digits.length < 8) return null;
  const cleanUrl = appUrl.replace(/\/+$/, "");
  const message = `Hi! Your TapFlow receipt for ${order.productTitle} (${formatMinorCurrency(order.grossMinor, order.currency)}) is ready: ${cleanUrl}/orders/${order.id}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function OrdersManager({
  workspaceId,
  workspaceHandle,
  appUrl,
  initialOrders,
  role,
}: OrdersManagerProps) {
  const router = useRouter();
  const tableCaptionId = useId();
  const canApproveUpi = role !== "analyst";
  const canRefund = role === "owner" || role === "agency_admin";

  const [orders, setOrders] = useState<DashboardOrderItemDto[]>(initialOrders);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const paidCount = orders.filter((o) => o.status === "paid").length;
  const awaitingApprovalCount = orders.filter(
    (o) => o.railType === "upi_direct" && (o.status === "pending" || o.status === "awaiting_proof")
  ).length;

  async function handleApproveUpi(order: DashboardOrderItemDto) {
    if (!canApproveUpi || busyOrderId) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyOrderId(order.id);

    try {
      const res = await approveUpiOrderAction(workspaceId, order.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: res.data.order.status,
                invoiceNumber: res.data.invoiceNumber || item.invoiceNumber,
                gatewayRef: res.data.order.gatewayRef,
                splits: res.data.splits.map((s) => ({
                  id: s.id,
                  recipientLabel: s.recipientLabel,
                  recipientRole: s.recipientRole,
                  shareBps: s.shareBps,
                  recipientShareMinor: s.recipientShareMinor,
                  currency: s.currency,
                  settlementStatus: s.settlementStatus,
                })),
              }
            : item
        )
      );
      setStatusMsg(
        `Approved order ${order.id} · Invoice ${res.data.invoiceNumber} issued and entitlements unlocked.`
      );
      router.refresh();
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleRefund(order: DashboardOrderItemDto) {
    if (!canRefund || busyOrderId) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyOrderId(order.id);

    try {
      const res = await refundOrderAction(workspaceId, order.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setOrders((prev) =>
        prev.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: "refunded",
                splits: item.splits.map((split) => ({
                  ...split,
                  settlementStatus: "reversed",
                })),
              }
            : item
        )
      );
      setStatusMsg(
        `Refunded order ${order.id}, revoked buyer entitlements, and reversed split ledger entries.`
      );
      router.refresh();
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <Receipt className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>UPI Verification &amp; Split Ledger</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Orders &amp; Split Ledger
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Review Direct UPI UTR proofs, issue sequential GST invoices, reconcile Owner and
              Co-Creator split payouts, or process refunds.
            </p>
          </div>

          <dl className="flex flex-wrap gap-3">
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">Paid Orders</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {paidCount}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5">
              <dt className="text-[11px] font-medium text-muted-foreground">UPI Pending Review</dt>
              <dd className="font-mono text-lg font-semibold tabular-nums text-foreground">
                {awaitingApprovalCount}
              </dd>
            </div>
          </dl>
        </div>

        {!canApproveUpi ? (
          <div
            role="note"
            className="mt-4 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted-foreground"
          >
            Read-only view for <span className="font-mono font-semibold">{role}</span>.{" "}
            <span className="font-mono font-semibold">editor</span>+ is required to approve UPI
            orders and <span className="font-mono font-semibold">agency_admin</span>+ is required
            to issue refunds.
          </div>
        ) : !canRefund ? (
          <div
            role="note"
            className="mt-4 rounded-2xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted-foreground"
          >
            Role <span className="font-mono font-semibold">{role}</span> can approve Direct UPI
            orders. Refunds require <span className="font-mono font-semibold">agency_admin</span>{" "}
            or <span className="font-mono font-semibold">owner</span>.
          </div>
        ) : null}

        {statusMsg ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 flex items-center gap-2 rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{statusMsg}</span>
          </div>
        ) : null}

        {errorMsg ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-border bg-background p-4 shadow-xs sm:p-6">
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface-subtle p-8 text-center">
            <p className="text-sm font-semibold text-foreground">No orders yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Orders from Direct UPI, Sandbox, or BYO gateway checkouts will appear here.
            </p>
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="table-wrapper"
          >
            <table className="tf-data-table text-left text-xs">
              <caption id={tableCaptionId} className="sr-only">
                Workspace orders, UTR proofs, split ledger breakdown, and fulfillment actions
              </caption>
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="px-3 py-3">
                    Order &amp; Buyer
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Status &amp; Proof
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Amount
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Split Ledger
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const canApproveThis =
                    order.railType === "upi_direct" &&
                    (order.status === "pending" || order.status === "awaiting_proof");
                  const canRefundThis = order.status === "paid";
                  const whatsappHref = buildWhatsAppReceiptHref(order, appUrl);
                  const badgeClass =
                    STATUS_BADGE_MAP[order.status] ??
                    "border-border bg-surface-subtle text-foreground";

                  return (
                    <tr key={order.id} className="border-b border-border align-top">
                      <th scope="row" className="px-3 py-3.5 font-normal text-foreground">
                        <p className="font-semibold text-foreground">{order.productTitle}</p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">
                          {order.buyerEmail}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                          {order.id}
                          {order.invoiceNumber ? ` · ${order.invoiceNumber}` : ""}
                        </p>
                      </th>

                      <td data-label="Status & Proof" className="px-3 py-3.5">
                        <div className="space-y-1 text-left sm:text-left">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${badgeClass}`}
                          >
                            {order.status}
                          </span>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {order.railType}
                            {order.utrReference ? ` · UTR ${order.utrReference}` : ""}
                          </p>
                        </div>
                      </td>

                      <td data-label="Amount" className="px-3 py-3.5 text-right">
                        <div className="space-y-0.5">
                          <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                            {formatMinorCurrency(order.grossMinor, order.currency)}
                          </p>
                          {order.taxMinor > 0 ? (
                            <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                              Incl. {formatMinorCurrency(order.taxMinor, order.currency)} tax
                            </p>
                          ) : null}
                        </div>
                      </td>

                      <td data-label="Split Ledger" className="px-3 py-3.5">
                        {order.splits.length === 0 ? (
                          <span className="font-mono text-[11px] text-muted-foreground">
                            Pending settlement
                          </span>
                        ) : (
                          <ul className="space-y-1 text-left">
                            {order.splits.map((split) => (
                              <li
                                key={split.id}
                                className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-foreground"
                              >
                                <span className="truncate">
                                  {split.recipientLabel} ({split.recipientRole} ·{" "}
                                  {(split.shareBps / 100).toFixed(0)}%)
                                </span>
                                <span className="font-semibold tabular-nums">
                                  {formatMinorCurrency(split.recipientShareMinor, split.currency)}
                                  {split.settlementStatus === "reversed" ? " (reversed)" : ""}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>

                      <td data-label="Actions" className="px-3 py-3.5 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {canApproveThis ? (
                            <button
                              type="button"
                              disabled={!canApproveUpi || busyOrderId !== null}
                              onClick={() => handleApproveUpi(order)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {busyOrderId === order.id ? "Approving..." : "Approve & Deliver"}
                              </span>
                            </button>
                          ) : null}

                          {canRefundThis ? (
                            <button
                              type="button"
                              disabled={!canRefund || busyOrderId !== null}
                              onClick={() => handleRefund(order)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                {busyOrderId === order.id ? "Refunding..." : "Refund & Revoke"}
                              </span>
                            </button>
                          ) : null}

                          <Link
                            href={`/orders/${order.id}`}
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
                          >
                            <span>Receipt</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          </Link>

                          {whatsappHref ? (
                            <a
                              href={whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-background"
                            >
                              <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>WhatsApp</span>
                            </a>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
