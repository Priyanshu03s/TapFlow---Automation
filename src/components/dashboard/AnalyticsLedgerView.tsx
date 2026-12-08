"use client";

import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { useId } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import type { ClosedWindowAnalyticsSummary } from "@/modules/attribution";

interface AnalyticsLedgerViewProps {
  workspaceHandle: string;
  defaultCurrency: string;
  activeDays: 7 | 30 | 90;
  summary: ClosedWindowAnalyticsSummary;
}

const WINDOW_OPTIONS: ReadonlyArray<{ days: 7 | 30 | 90; label: string }> = [
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
];

function formatStatMinor(minor: number, currency: string): string {
  if (minor === 0) {
    return currency.toUpperCase() === "USD" ? "$0" : "₹0";
  }
  return formatMinorCurrency(minor, currency);
}

export function AnalyticsLedgerView({
  workspaceHandle,
  defaultCurrency,
  activeDays,
  summary,
}: AnalyticsLedgerViewProps) {
  const tableCaptionId = useId();
  const primaryCurrency = summary.currencyBreakdown[0]?.currency ?? defaultCurrency;
  const conversionPct = (summary.funnel.conversionRateBps / 100).toFixed(1);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <BarChart3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>Settled Paid Ledger Only</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Revenue &amp; Attribution Analytics
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Closed-window revenue, GST collected, checkout conversion rate, and first-party
              channel &amp; keyword ROAS attribution. Excludes pending and refunded orders.
            </p>
          </div>

          <nav aria-label="Analytics time window" className="flex flex-wrap items-center gap-1.5">
            {WINDOW_OPTIONS.map((opt) => {
              const isCurrent = opt.days === activeDays;
              return (
                <Link
                  key={opt.days}
                  href={`/dashboard/analytics?days=${opt.days}`}
                  aria-current={isCurrent ? "page" : undefined}
                  className={
                    isCurrent
                      ? "inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-4 font-mono text-xs font-semibold text-primary-foreground"
                      : "inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-4 font-mono text-xs font-medium text-foreground transition-colors hover:bg-background"
                  }
                >
                  {opt.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">
              Settled Revenue ({activeDays}d)
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {summary.currencyBreakdown.length > 1
                ? summary.currencyBreakdown
                    .map((c) => formatStatMinor(c.paidRevenueMinor, c.currency))
                    .join(" + ")
                : formatStatMinor(summary.paidRevenueMinor, primaryCurrency)}
            </dd>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Paid Orders</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {summary.paidOrdersCount}
            </dd>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">GST Collected</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatStatMinor(summary.paidTaxMinor, primaryCurrency)}
            </dd>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Checkout Conversion</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-verified-ink">
              {conversionPct}%
            </dd>
            <p className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
              {summary.funnel.checkoutCompletedCount} / {summary.funnel.checkoutStartedCount} checkouts
            </p>
          </div>
        </dl>
      </section>

      <section className="rounded-3xl border border-border bg-background p-4 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Channel &amp; Keyword ROAS Attribution
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              First-party <span className="font-mono">utm_source</span>,{" "}
              <span className="font-mono">kw</span>, and referral touches mapped to settled orders.
            </p>
          </div>

          <span className="rounded-full border border-border bg-surface-subtle px-3 py-1 font-mono text-xs tabular-nums text-muted-foreground">
            {summary.totalTouchesCount} total touches
          </span>
        </div>

        {summary.channels.length === 0 && summary.directOrdersCount === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface-subtle p-8 text-center">
            <p className="text-sm font-semibold text-foreground">
              No attribution touches or settled orders in the last {activeDays} days
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Share links with <span className="font-mono">?utm_source=whatsapp&amp;kw=MACRO</span>{" "}
              to measure channel and keyword revenue here.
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
                Channel and keyword attribution performance over the selected closed window
              </caption>
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th scope="col" className="px-3 py-3">
                    Channel
                  </th>
                  <th scope="col" className="px-3 py-3">
                    Keyword / Ref
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Touches
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Paid Orders
                  </th>
                  <th scope="col" className="px-3 py-3 text-right">
                    Settled Revenue
                  </th>
                </tr>
              </thead>
              <tbody>
                {summary.channels.map((ch) => (
                  <tr
                    key={`${ch.sourceChannel}-${ch.postOrKeywordRef ?? "none"}-${ch.currency}`}
                    className="border-b border-border"
                  >
                    <th scope="row" className="px-3 py-3 font-mono font-semibold text-foreground">
                      {ch.sourceChannel}
                    </th>
                    <td data-label="Keyword / Ref" className="px-3 py-3 font-mono text-muted-foreground">
                      {ch.postOrKeywordRef ?? "—"}
                    </td>
                    <td
                      data-label="Touches"
                      className="px-3 py-3 text-right font-mono tabular-nums text-foreground"
                    >
                      {ch.touchesCount}
                    </td>
                    <td
                      data-label="Paid Orders"
                      className="px-3 py-3 text-right font-mono tabular-nums text-foreground"
                    >
                      {ch.paidOrdersCount}
                    </td>
                    <td
                      data-label="Settled Revenue"
                      className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-foreground"
                    >
                      {formatStatMinor(ch.paidRevenueMinor, ch.currency)}
                    </td>
                  </tr>
                ))}

                {summary.directOrdersCount > 0 ? (
                  <tr className="border-b border-border bg-surface-subtle/50">
                    <th scope="row" className="px-3 py-3 font-mono font-semibold text-foreground">
                      direct
                    </th>
                    <td data-label="Keyword / Ref" className="px-3 py-3 font-mono text-muted-foreground">
                      unattributed
                    </td>
                    <td
                      data-label="Touches"
                      className="px-3 py-3 text-right font-mono tabular-nums text-muted-foreground"
                    >
                      —
                    </td>
                    <td
                      data-label="Paid Orders"
                      className="px-3 py-3 text-right font-mono tabular-nums text-foreground"
                    >
                      {summary.directOrdersCount}
                    </td>
                    <td
                      data-label="Settled Revenue"
                      className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-foreground"
                    >
                      {formatStatMinor(summary.directRevenueMinor, primaryCurrency)}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
