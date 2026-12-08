"use client";

import { Printer } from "lucide-react";
import { useId, type CSSProperties } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import type { OrderDetailsDto } from "@/modules/commerce/order-queries";

interface GstInvoiceCardProps {
  details: OrderDetailsDto;
}

function formatUtcDate(dateInput: Date | string): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return new Intl.DateTimeFormat("en-IN", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  }).format(date);
}

function formatGstSummary(
  taxBreakdown: OrderDetailsDto["order"]["taxBreakdownJson"],
  currency: string
): string {
  if (!taxBreakdown || taxBreakdown.taxRateBps === 0) {
    return `Exempt (0%) · ${formatMinorCurrency(0, currency)}`;
  }
  const totalPct = (taxBreakdown.taxRateBps / 100).toFixed(
    taxBreakdown.taxRateBps % 100 === 0 ? 0 : 2
  );
  if (taxBreakdown.cgstMinor > 0 || taxBreakdown.sgstMinor > 0) {
    const halfPct = (taxBreakdown.taxRateBps / 200).toFixed(
      taxBreakdown.taxRateBps % 200 === 0 ? 0 : 2
    );
    return `CGST ${halfPct}% (${formatMinorCurrency(taxBreakdown.cgstMinor, currency)}) + SGST ${halfPct}% (${formatMinorCurrency(taxBreakdown.sgstMinor, currency)})`;
  }
  return `IGST ${totalPct}% (${formatMinorCurrency(taxBreakdown.igstMinor, currency)})`;
}

export function GstInvoiceCard({ details }: GstInvoiceCardProps) {
  const captionId = useId();
  const { order, workspace, product, bumpProduct } = details;
  const taxBreakdown = order.taxBreakdownJson;
  const taxableMinor = taxBreakdown?.taxableMinor ?? order.grossMinor - order.taxMinor;
  const gstSummary = formatGstSummary(taxBreakdown, order.currency);

  const tableLabelVars = {
    "--label-1": '"Item"',
    "--label-2": '"Taxable Value"',
    "--label-3": '"GST Tax"',
    "--label-4": '"Total"',
  } as CSSProperties;

  return (
    <section
      aria-label="Tax invoice and receipt"
      className="rounded-3xl border border-border bg-background p-6 shadow-xs print:rounded-none print:border-none print:p-0 print:shadow-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {order.invoiceNumber ? "Tax Invoice" : "Proforma Order Summary"}
          </p>
          <h2 className="mt-1 font-mono text-xl font-semibold tabular-nums text-foreground">
            {order.invoiceNumber ?? order.id}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Issued {formatUtcDate(order.createdAt)} · Order{" "}
            <span className="font-mono">{order.id}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background print:hidden"
        >
          <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Print Invoice</span>
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 border-b border-border pb-5 sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface-subtle p-4 print:bg-white">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Supplier
          </p>
          <p className="mt-1.5 text-sm font-semibold text-foreground">
            {workspace.taxProfileJson?.legalName?.trim() || workspace.displayName}
          </p>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">@{workspace.handle}</p>
          {workspace.taxProfileJson?.gstin ? (
            <p className="mt-1.5 font-mono text-xs text-foreground">
              GSTIN: {workspace.taxProfileJson.gstin}
            </p>
          ) : null}
          {workspace.taxProfileJson?.stateCode ? (
            <p className="font-mono text-xs text-muted-foreground">
              State Code: {workspace.taxProfileJson.stateCode}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-border bg-surface-subtle p-4 print:bg-white">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Billed To
          </p>
          <p className="mt-1.5 break-all font-mono text-sm font-semibold text-foreground">
            {order.buyerEmail}
          </p>
          {order.buyerGstin ? (
            <p className="mt-1.5 font-mono text-xs text-foreground">
              Buyer GSTIN: {order.buyerGstin}
            </p>
          ) : null}
          {order.buyerStateCode ? (
            <p className="font-mono text-xs text-muted-foreground">
              Place of Supply: {order.buyerStateCode}
            </p>
          ) : null}
          <p className="mt-1.5 font-mono text-xs text-muted-foreground">
            Rail: {order.railType}
            {order.utrReference ? ` · UTR ${order.utrReference}` : ""}
            {order.gatewayRef ? ` · Ref ${order.gatewayRef}` : ""}
          </p>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="table-wrapper mt-5"
      >
        <table style={tableLabelVars} className="tf-invoice-table text-sm">
          <caption id={captionId} className="sr-only">
            GST Invoice line items and tax breakdown
          </caption>
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-left text-xs font-semibold text-muted-foreground print:bg-white">
              <th scope="col" className="px-3 py-2.5">
                Item
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Taxable Value
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                GST Tax
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <th scope="row" className="px-3 py-3 text-left font-medium text-foreground">
                <span className="block">{product.title}</span>
                {bumpProduct && order.bumpMinor > 0 ? (
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    + Order Bump: {bumpProduct.title} (
                    {formatMinorCurrency(order.bumpMinor, order.currency)})
                  </span>
                ) : null}
              </th>
              <td className="px-3 py-3 text-right font-mono tabular-nums text-foreground">
                {formatMinorCurrency(taxableMinor, order.currency)}
              </td>
              <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {gstSummary}
              </td>
              <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-foreground">
                {formatMinorCurrency(order.grossMinor, order.currency)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-5 flex flex-col items-end gap-1.5 text-xs">
        <div className="flex w-full max-w-xs justify-between text-muted-foreground">
          <span>Taxable Subtotal</span>
          <span className="font-mono tabular-nums">
            {formatMinorCurrency(taxableMinor, order.currency)}
          </span>
        </div>
        {taxBreakdown && (taxBreakdown.cgstMinor > 0 || taxBreakdown.sgstMinor > 0) ? (
          <>
            <div className="flex w-full max-w-xs justify-between text-muted-foreground">
              <span>CGST</span>
              <span className="font-mono tabular-nums">
                {formatMinorCurrency(taxBreakdown.cgstMinor, order.currency)}
              </span>
            </div>
            <div className="flex w-full max-w-xs justify-between text-muted-foreground">
              <span>SGST</span>
              <span className="font-mono tabular-nums">
                {formatMinorCurrency(taxBreakdown.sgstMinor, order.currency)}
              </span>
            </div>
          </>
        ) : (
          <div className="flex w-full max-w-xs justify-between text-muted-foreground">
            <span>IGST / Tax</span>
            <span className="font-mono tabular-nums">
              {formatMinorCurrency(order.taxMinor, order.currency)}
            </span>
          </div>
        )}
        <div className="mt-1 flex w-full max-w-xs justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
          <span>Total Paid</span>
          <span className="font-mono tabular-nums">
            {formatMinorCurrency(order.grossMinor, order.currency)}
          </span>
        </div>
      </div>
    </section>
  );
}
