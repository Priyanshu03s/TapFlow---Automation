"use client";

import Link from "next/link";
import { Check, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";
import {
  PRICING_PLANS,
  computeFeeComparison,
  computePlanPricing,
  formatWholeCurrency,
  type BillingCycle,
  type CurrencyCode,
  type PlanTierId,
} from "@/lib/pricing";

const GMV_CONFIG: Record<CurrencyCode, { min: number; max: number; step: number; defaultVal: number }> = {
  INR: { min: 10000, max: 500000, step: 5000, defaultVal: 100000 },
  USD: { min: 500, max: 25000, step: 250, defaultVal: 3000 },
};

const COMPETITOR_RATES = [5, 7, 10] as const;

export function PricingCalculator() {
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [billing, setBilling] = useState<BillingCycle>("annual");
  const [calcPlan, setCalcPlan] = useState<PlanTierId>("pro");
  const [competitorPct, setCompetitorPct] = useState<number>(7);
  const [monthlyGmv, setMonthlyGmv] = useState<number>(GMV_CONFIG.INR.defaultVal);
  const gmvInputId = useId();
  const planSelectId = useId();

  function handleCurrencySwitch(next: CurrencyCode) {
    if (next === currency) return;
    setCurrency(next);
    setMonthlyGmv(GMV_CONFIG[next].defaultVal);
  }

  const rangeCfg = GMV_CONFIG[currency];
  const savings = computeFeeComparison({
    monthlyGmv,
    currency,
    billing,
    competitorCommissionPct: competitorPct,
    planId: calcPlan,
  });

  return (
    <div className="space-y-16">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div
          role="group"
          aria-label="Currency selector"
          className="inline-flex rounded-full border border-border bg-[#f0f1f2] p-1"
        >
          {(["INR", "USD"] as const).map((code) => {
            const active = currency === code;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={active}
                onClick={() => handleCurrencySwitch(code)}
                className={
                  active
                    ? "inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground shadow-xs"
                    : "inline-flex min-h-[44px] items-center rounded-full px-5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                }
              >
                {code === "INR" ? "INR ₹" : "USD $"}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Billing cycle selector"
          className="inline-flex rounded-full border border-border bg-[#f0f1f2] p-1"
        >
          {(
            [
              { id: "monthly", label: "Monthly" },
              { id: "annual", label: "Annual (20% off)" },
            ] as const
          ).map((opt) => {
            const active = billing === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setBilling(opt.id)}
                className={
                  active
                    ? "inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground shadow-xs"
                    : "inline-flex min-h-[44px] items-center rounded-full px-5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {PRICING_PLANS.map((plan) => {
          const baseMonthly = plan.monthlyPrice[currency];
          const computed = computePlanPricing(baseMonthly, billing);
          const isHighlighted = Boolean(plan.highlighted);

          return (
            <article
              key={plan.id}
              className={
                isHighlighted
                  ? "flex flex-col justify-between rounded-3xl border-2 border-primary bg-background p-7 shadow-sm"
                  : "flex flex-col justify-between rounded-3xl border border-border bg-surface-subtle p-7"
              }
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold text-foreground">{plan.name}</h2>
                  {isHighlighted ? (
                    <span className="rounded-full bg-primary/10 px-3 py-1 font-mono text-xs font-semibold text-primary">
                      Most Popular
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 min-h-[44px] text-sm leading-relaxed text-muted-foreground">
                  {plan.tagline}
                </p>

                <div className="mt-6 border-y border-border py-5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-foreground">
                      {formatWholeCurrency(computed.monthlyEquivalent, currency)}
                    </span>
                    <span className="text-sm text-muted-foreground">/mo</span>
                  </div>
                  <p className="mt-2 font-mono text-xs text-muted-foreground tabular-nums">
                    {baseMonthly === 0
                      ? "Free forever · 0% TapFlow transaction fee"
                      : billing === "annual"
                        ? `${formatWholeCurrency(computed.billedTotal, currency)} billed yearly · Save ${formatWholeCurrency(computed.annualSavings, currency)}/yr`
                        : `Billed monthly · ${formatWholeCurrency(computePlanPricing(baseMonthly, "annual").monthlyEquivalent, currency)}/mo when billed yearly`}
                  </p>
                </div>

                <ul className="mt-6 space-y-3">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-foreground">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-verified"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8">
                <Link
                  href={`${plan.ctaHref}&currency=${currency}&billing=${billing}`}
                  className={
                    isHighlighted
                      ? "inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
                      : "inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-surface-subtle active:scale-[0.97]"
                  }
                >
                  {plan.ctaLabel}
                </Link>
              </div>
            </article>
          );
        })}
      </div>

      <section
        aria-labelledby="fee-disclosure-heading"
        className="rounded-2xl border border-verified/30 bg-verified-surface px-6 py-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-verified" aria-hidden="true" />
            <div>
              <h2 id="fee-disclosure-heading" className="text-sm font-semibold text-foreground">
                0% Platform Transaction Fee Disclosure
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                TapFlow takes <strong className="font-semibold text-foreground">0%</strong>{" "}
                commission on every plan tier. Direct UPI settles directly to your UPI ID at ₹0
                gateway fee; BYO Razorpay, Cashfree, or Stripe accounts incur only your processor&apos;s
                standard rate directly in your gateway account.
              </p>
            </div>
          </div>
          <span className="shrink-0 self-start rounded-full bg-background px-3.5 py-1.5 font-mono text-xs font-semibold text-verified-ink sm:self-center">
            0% TapFlow Cut
          </span>
        </div>
      </section>

      <section
        aria-labelledby="calculator-heading"
        className="rounded-3xl border border-border bg-surface-warm p-6 sm:p-10"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <p className="font-mono text-xs font-medium text-muted-foreground">
              Interactive Take-Home Calculator
            </p>
            <h2
              id="calculator-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              See how much 0% platform fees save you every year.
            </h2>

            <div className="mt-6 space-y-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={gmvInputId} className="text-sm font-medium text-foreground">
                    Monthly Storefront Sales
                  </label>
                  <span className="font-mono text-lg font-semibold tabular-nums text-foreground">
                    {formatWholeCurrency(monthlyGmv, currency)}
                  </span>
                </div>
                <input
                  id={gmvInputId}
                  type="range"
                  min={rangeCfg.min}
                  max={rangeCfg.max}
                  step={rangeCfg.step}
                  value={monthlyGmv}
                  onChange={(e) => setMonthlyGmv(Number(e.target.value))}
                  className="mt-2 min-h-[44px] w-full cursor-pointer accent-primary"
                />
                <div className="mt-1 flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
                  <span>{formatWholeCurrency(rangeCfg.min, currency)}</span>
                  <span>{formatWholeCurrency(rangeCfg.max, currency)}</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={planSelectId}
                    className="block text-sm font-medium text-foreground"
                  >
                    TapFlow Plan
                  </label>
                  <select
                    id={planSelectId}
                    value={calcPlan}
                    onChange={(e) => setCalcPlan(e.target.value as PlanTierId)}
                    className="mt-2 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm font-medium text-foreground"
                  >
                    {PRICING_PLANS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (
                        {formatWholeCurrency(
                          computePlanPricing(p.monthlyPrice[currency], billing).monthlyEquivalent,
                          currency
                        )}
                        /mo)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <p className="text-sm font-medium text-foreground">
                    Competitor Commission Rate
                  </p>
                  <div
                    role="group"
                    aria-label="Competitor commission rate"
                    className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-background p-1"
                  >
                    {COMPETITOR_RATES.map((rate) => {
                      const active = competitorPct === rate;
                      return (
                        <button
                          key={rate}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCompetitorPct(rate)}
                          className={
                            active
                              ? "min-h-[44px] rounded-lg bg-foreground font-mono text-xs font-semibold text-background"
                              : "min-h-[44px] rounded-lg font-mono text-xs font-medium text-muted-foreground hover:text-foreground"
                          }
                        >
                          {rate}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-border bg-background p-6 shadow-xs">
              <dl className="space-y-4">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <dt className="text-sm text-muted-foreground">TapFlow Platform Fee (0%)</dt>
                  <dd className="font-mono text-base font-semibold tabular-nums text-verified-ink">
                    {formatWholeCurrency(savings.tapflowPlatformFee, currency)}/mo
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <dt className="text-sm text-muted-foreground">
                    TapFlow {PRICING_PLANS.find((p) => p.id === calcPlan)?.name} Subscription (
                    {billing === "annual" ? "Annual rate" : "Monthly rate"})
                  </dt>
                  <dd className="font-mono text-base font-semibold tabular-nums text-foreground">
                    {formatWholeCurrency(savings.tapflowSubscription, currency)}/mo
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <dt className="text-sm text-muted-foreground">
                    {competitorPct}% Commission Alternative
                  </dt>
                  <dd className="font-mono text-base font-semibold tabular-nums text-foreground">
                    {formatWholeCurrency(savings.competitorFee, currency)}/mo
                  </dd>
                </div>
                <div
                  className={
                    savings.monthlySavings >= 0
                      ? "rounded-xl bg-verified-surface p-4"
                      : "rounded-xl border border-border bg-surface-subtle p-4"
                  }
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-sm font-semibold text-foreground">
                      {savings.monthlySavings >= 0
                        ? "Net Annual Savings on TapFlow"
                        : "Estimated Plan Difference"}
                    </dt>
                    <dd
                      className={
                        savings.monthlySavings >= 0
                          ? "font-mono text-2xl font-semibold tabular-nums text-verified-ink"
                          : "font-mono text-2xl font-semibold tabular-nums text-foreground"
                      }
                    >
                      {savings.annualSavings >= 0 ? "+" : ""}
                      {formatWholeCurrency(savings.annualSavings, currency)}/yr
                    </dd>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                    {savings.monthlySavings >= 0
                      ? `+${formatWholeCurrency(savings.monthlySavings, currency)} saved every month vs a ${competitorPct}% platform fee`
                      : `Sales volume is below this flat plan's break-even point — Starter (${formatWholeCurrency(0, currency)}/mo) keeps 100% of sales at zero fixed cost.`}
                  </p>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="tier-table-heading">
        <h2 id="tier-table-heading" className="text-2xl font-semibold tracking-tight text-foreground">
          Plan Breakdown
        </h2>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-background">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <caption className="sr-only">
              TapFlow plan comparison across Starter, Pro, and Agency
            </caption>
            <thead className="border-b border-border bg-surface-subtle text-xs font-semibold text-muted-foreground">
              <tr>
                <th scope="col" className="px-5 py-4">
                  Feature
                </th>
                {PRICING_PLANS.map((plan) => (
                  <th key={plan.id} scope="col" className="px-5 py-4 text-foreground">
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  {billing === "annual" ? "Monthly equivalent (billed yearly)" : "Monthly price"}
                </th>
                {PRICING_PLANS.map((plan) => {
                  const computed = computePlanPricing(plan.monthlyPrice[currency], billing);
                  return (
                    <td
                      key={plan.id}
                      className="px-5 py-4 font-mono font-semibold tabular-nums text-foreground"
                    >
                      {formatWholeCurrency(computed.monthlyEquivalent, currency)}/mo
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  Platform transaction fee
                </th>
                {PRICING_PLANS.map((plan) => (
                  <td
                    key={plan.id}
                    className="px-5 py-4 font-mono font-semibold text-verified-ink"
                  >
                    {plan.limits.platformFee}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  Storefronts &amp; Workspaces
                </th>
                {PRICING_PLANS.map((plan) => (
                  <td key={plan.id} className="px-5 py-4 text-muted-foreground">
                    {plan.limits.workspaces}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  AutoDM Volume
                </th>
                {PRICING_PLANS.map((plan) => (
                  <td key={plan.id} className="px-5 py-4 text-muted-foreground">
                    {plan.limits.monthlyAutoDms}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  Payment Rails
                </th>
                {PRICING_PLANS.map((plan) => (
                  <td key={plan.id} className="px-5 py-4 text-muted-foreground">
                    {plan.limits.paymentRails}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-5 py-4 font-medium text-foreground">
                  Remote MCP &amp; WebMCP
                </th>
                {PRICING_PLANS.map((plan) => (
                  <td key={plan.id} className="px-5 py-4 text-muted-foreground">
                    {plan.limits.mcpAccess}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
