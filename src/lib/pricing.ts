export type CurrencyCode = "INR" | "USD";
export type BillingCycle = "monthly" | "annual";
export type PlanTierId = "starter" | "pro" | "agency";

export const ANNUAL_DISCOUNT_RATE = 0.2;

export interface PricingPlan {
  id: PlanTierId;
  name: string;
  tagline: string;
  monthlyPrice: Record<CurrencyCode, number>;
  ctaLabel: string;
  ctaHref: string;
  highlighted?: boolean;
  highlights: string[];
  limits: {
    workspaces: string;
    monthlyAutoDms: string;
    platformFee: string;
    paymentRails: string;
    mcpAccess: string;
  };
}

export const PRICING_PLANS: readonly PricingPlan[] = [
  {
    id: "starter",
    name: "Starter",
    tagline: "Launch your handle, digital offers, and first DM workflow with zero upfront cost.",
    monthlyPrice: { INR: 0, USD: 0 },
    ctaLabel: "Start Free",
    ctaHref: "/signup?plan=starter",
    highlights: [
      "1 creator storefront at tapflow.bio/@handle",
      "Up to 3 published digital offers or bookings",
      "Direct UPI & test rail checkout (0% TapFlow fee)",
      "250 automated comment-to-DM replies / month",
      "Zero-key Prompt-to-Store & Story SVG cards",
    ],
    limits: {
      workspaces: "1 storefront",
      monthlyAutoDms: "250 DMs / mo",
      platformFee: "0%",
      paymentRails: "Direct UPI + Sandbox",
      mcpAccess: "Read-only preview",
    },
  },
  {
    id: "pro",
    name: "Pro",
    tagline: "Full WhatsApp & Instagram AutoDM automation, BYO gateways, and ROAS attribution.",
    monthlyPrice: { INR: 699, USD: 24 },
    ctaLabel: "Start Pro Free for 14 Days",
    ctaHref: "/signup?plan=pro",
    highlighted: true,
    highlights: [
      "Unlimited products, 1:1 slots, cohorts & pay-what-you-want",
      "WhatsApp Business, Instagram & Telegram AutoDM",
      "Dry-run Live Simulator + fuzzy Hinglish keyword triggers",
      "BYO Razorpay, Cashfree, or Stripe (0% TapFlow fee)",
      "First-party attribution & GST-ready tax invoices",
    ],
    limits: {
      workspaces: "1 storefront",
      monthlyAutoDms: "Unlimited DMs",
      platformFee: "0%",
      paymentRails: "UPI + BYO Razorpay/Cashfree/Stripe",
      mcpAccess: "Approval-gated MCP",
    },
  },
  {
    id: "agency",
    name: "Agency",
    tagline: "Manage up to 15 creator storefronts with RBAC roles, co-creator splits, and MCP.",
    monthlyPrice: { INR: 1999, USD: 69 },
    ctaLabel: "Launch Agency Workspace",
    ctaHref: "/signup?plan=agency",
    highlights: [
      "Up to 15 creator workspaces under one Agency login",
      "Owner, Agency Admin, Editor & Analyst RBAC roles",
      "Automated co-creator & manager ledger splits",
      "Remote MCP + WebMCP human-in-the-loop diff approvals",
      "Dedicated webhook observability & audit history",
    ],
    limits: {
      workspaces: "Up to 15 storefronts",
      monthlyAutoDms: "Unlimited across roster",
      platformFee: "0%",
      paymentRails: "All rails + ledger splits",
      mcpAccess: "Multi-workspace MCP + audit",
    },
  },
] as const;

export interface ComputedPlanPricing {
  monthlyEquivalent: number;
  billedTotal: number;
  annualSavings: number;
  discountPercent: number;
}

/**
 * Computes consistent monthly/annual pricing using the 20% annual discount rate.
 */
export function computePlanPricing(
  monthlyPrice: number,
  billing: BillingCycle
): ComputedPlanPricing {
  if (monthlyPrice <= 0 || billing === "monthly") {
    return {
      monthlyEquivalent: monthlyPrice,
      billedTotal: monthlyPrice,
      annualSavings: 0,
      discountPercent: 0,
    };
  }

  const monthlyEquivalent = Math.round(monthlyPrice * (1 - ANNUAL_DISCOUNT_RATE));
  const billedTotal = monthlyEquivalent * 12;
  const annualSavings = (monthlyPrice - monthlyEquivalent) * 12;

  return {
    monthlyEquivalent,
    billedTotal,
    annualSavings,
    discountPercent: Math.round(ANNUAL_DISCOUNT_RATE * 100),
  };
}

export interface FeeComparisonInput {
  monthlyGmv: number;
  currency: CurrencyCode;
  billing: BillingCycle;
  competitorCommissionPct: number;
  planId: PlanTierId;
}

export interface FeeComparisonResult {
  tapflowPlatformFee: number;
  tapflowSubscription: number;
  tapflowTotal: number;
  competitorFee: number;
  monthlySavings: number;
  annualSavings: number;
}

/**
 * Compares TapFlow's 0% platform commission + flat subscription against commission-taking alternatives.
 */
export function computeFeeComparison(input: FeeComparisonInput): FeeComparisonResult {
  const plan = PRICING_PLANS.find((p) => p.id === input.planId) ?? PRICING_PLANS[1];
  const baseMonthly = plan.monthlyPrice[input.currency];
  const { monthlyEquivalent } = computePlanPricing(baseMonthly, input.billing);

  const safeGmv = Math.max(0, input.monthlyGmv);
  const safeRate = Math.max(0, input.competitorCommissionPct) / 100;
  const competitorFee = Math.round(safeGmv * safeRate);
  const tapflowPlatformFee = 0;
  const tapflowTotal = monthlyEquivalent + tapflowPlatformFee;
  const monthlySavings = competitorFee - tapflowTotal;

  return {
    tapflowPlatformFee,
    tapflowSubscription: monthlyEquivalent,
    tapflowTotal,
    competitorFee,
    monthlySavings,
    annualSavings: monthlySavings * 12,
  };
}

/**
 * Formats whole currency numbers using Indian (`en-IN`) or US (`en-US`) grouping.
 */
export function formatWholeCurrency(amount: number, currency: CurrencyCode): string {
  const absFormatted = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    maximumFractionDigits: 0,
  }).format(Math.abs(Math.round(amount)));
  const symbol = currency === "INR" ? "₹" : "$";
  return amount < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

/**
 * Formats minor currency units (paise / cents) into concise display strings.
 */
export function formatMinorCurrency(minorAmount: number, currency: string): string {
  if (minorAmount <= 0) return "Free";
  const normalizedCurrency = currency.toUpperCase() === "USD" ? "USD" : "INR";
  const major = minorAmount / 100;
  const hasFraction = minorAmount % 100 !== 0;
  const formatted = new Intl.NumberFormat(normalizedCurrency === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(major);
  return `${normalizedCurrency === "INR" ? "₹" : "$"}${formatted}`;
}
