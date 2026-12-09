"use client";

import Link from "next/link";
import { ArrowUpRight, BarChart3, Copy, MousePointerClick, TrendingUp } from "lucide-react";
import { useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import type { StorefrontStudioAnalyticsDto } from "@/modules/storefront/studio-analytics";

interface StoreAnalyticsTabProps {
  workspaceHandle: string;
  analytics7d: StorefrontStudioAnalyticsDto;
  analytics30d: StorefrontStudioAnalyticsDto;
  onCopyStoreLink: () => Promise<void>;
}

function formatZeroableMoney(minor: number, currency: string): string {
  if (minor === 0) return currency.toUpperCase() === "USD" ? "$0" : "₹0";
  return formatMinorCurrency(minor, currency);
}

export function StoreAnalyticsTab({
  workspaceHandle,
  analytics7d,
  analytics30d,
  onCopyStoreLink,
}: StoreAnalyticsTabProps) {
  const [windowChoice, setWindowChoice] = useState<"7d" | "30d">("30d");
  const data = windowChoice === "7d" ? analytics7d : analytics30d;

  const ctrPct = (data.ctrBps / 100).toFixed(1);
  const checkoutConvPct = (data.checkoutRateBps / 100).toFixed(1);

  const revenueDisplay =
    data.currencyRevenue.length > 1
      ? data.currencyRevenue
          .map((row) => formatZeroableMoney(row.paidRevenueMinor, row.currency))
          .join(" + ")
      : data.currencyRevenue.length === 1
        ? formatZeroableMoney(data.currencyRevenue[0].paidRevenueMinor, data.currencyRevenue[0].currency)
        : formatZeroableMoney(0, data.defaultCurrency);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Storefront Funnel &amp; Offer Performance</span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Real visits, offer taps, and settled paid orders for @{workspaceHandle}. Zero simulated or placeholder data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-surface-subtle p-0.5">
              <button
                type="button"
                aria-pressed={windowChoice === "7d"}
                onClick={() => setWindowChoice("7d")}
                className={
                  windowChoice === "7d"
                    ? "min-h-[40px] rounded-full bg-background px-3.5 font-mono text-xs font-semibold text-foreground shadow-xs"
                    : "min-h-[40px] rounded-full px-3.5 font-mono text-xs font-medium text-muted-foreground hover:text-foreground"
                }
              >
                Last 7d
              </button>
              <button
                type="button"
                aria-pressed={windowChoice === "30d"}
                onClick={() => setWindowChoice("30d")}
                className={
                  windowChoice === "30d"
                    ? "min-h-[40px] rounded-full bg-background px-3.5 font-mono text-xs font-semibold text-foreground shadow-xs"
                    : "min-h-[40px] rounded-full px-3.5 font-mono text-xs font-medium text-muted-foreground hover:text-foreground"
                }
              >
                Last 30d
              </button>
            </div>

            <Link
              href="/dashboard/analytics"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground hover:border-primary"
            >
              <span>Full Revenue &amp; GST Ledger</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <dl className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Storefront Visits</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {data.storefrontViews}
            </dd>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Unique page loads recorded on /@{workspaceHandle}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Offer Taps</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {data.offerClicks}
            </dd>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Click rate (CTR): <span className="font-mono font-semibold text-foreground">{ctrPct}%</span>
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Paid Orders</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
              {data.paidOrders}
            </dd>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tap-to-paid rate:{" "}
              <span className="font-mono font-semibold text-foreground">{checkoutConvPct}%</span>
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <dt className="text-xs font-medium text-muted-foreground">Settled Revenue</dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums text-verified-ink">
              {revenueDisplay}
            </dd>
            <p className="mt-1 text-[11px] text-muted-foreground">0% TapFlow platform fee</p>
          </div>
        </dl>
      </section>

      {data.storefrontViews === 0 && data.offerClicks === 0 && data.paidOrders === 0 ? (
        <section className="rounded-3xl border border-dashed border-border bg-background p-6 text-center shadow-xs sm:p-8">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-surface-subtle text-primary">
            <MousePointerClick className="h-5 w-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-base font-semibold text-foreground">
            Share your link to record your first real visits
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
            Once people visit tapflow.bio/@{workspaceHandle} from your Instagram bio, YouTube
            description, or WhatsApp Broadcast, real clicks and sales appear right here.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onCopyStoreLink}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Storefront Link</span>
            </button>
            <Link
              href={`/@${workspaceHandle}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground hover:border-primary"
            >
              <span>Preview Live Page</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Top Performing Offers</span>
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Ranked by settled revenue and buyer interest across the selected window.
          </p>

          {data.topOffers.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4 text-xs text-muted-foreground">
              Add an offer on the Store tab to track per-offer taps and sales.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {data.topOffers.map((offer) => (
                <div
                  key={offer.productId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-foreground">{offer.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {formatMinorCurrency(offer.priceMinor, offer.currency)} · {offer.status}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-right font-mono text-xs">
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Taps</span>
                      <span className="font-semibold text-foreground">{offer.clicksCount}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Orders</span>
                      <span className="font-semibold text-foreground">{offer.paidOrdersCount}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">Revenue</span>
                      <span className="font-semibold text-verified-ink">
                        {formatZeroableMoney(offer.revenueMinor, offer.currency)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <h3 className="text-sm font-semibold text-foreground">Top Traffic Sources</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Detected automatically from UTM parameters or direct visits.
          </p>

          {data.topChannels.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4 text-xs text-muted-foreground">
              Tip: Add <code className="font-mono">?utm_source=instagram</code> to links in your Reels bio
              to compare channels.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {data.topChannels.map((ch) => (
                <li
                  key={ch.channel}
                  className="flex items-center justify-between rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5 text-xs"
                >
                  <span className="font-mono font-semibold text-foreground">{ch.channel}</span>
                  <span className="font-mono text-muted-foreground">
                    {ch.visitsCount} visit{ch.visitsCount === 1 ? "" : "s"} · {ch.paidOrdersCount} paid
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
