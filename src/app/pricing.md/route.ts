import {
  PRICING_PLANS,
  computePlanPricing,
  formatWholeCurrency,
} from "@/lib/pricing";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";

export function GET(): Response {
  const baseUrl = getPublicBaseUrl();

  const planSections = PRICING_PLANS.map((plan) => {
    const inrAnnual = computePlanPricing(plan.monthlyPrice.INR, "annual");
    const usdAnnual = computePlanPricing(plan.monthlyPrice.USD, "annual");

    const inrLine =
      plan.monthlyPrice.INR === 0
        ? "₹0/mo (Launch Free)"
        : `${formatWholeCurrency(inrAnnual.monthlyEquivalent, "INR")}/mo annual (${formatWholeCurrency(inrAnnual.billedTotal, "INR")}/yr, 20% off) or ${formatWholeCurrency(plan.monthlyPrice.INR, "INR")}/mo monthly`;

    const usdLine =
      plan.monthlyPrice.USD === 0
        ? "$0/mo (Launch Free)"
        : `${formatWholeCurrency(usdAnnual.monthlyEquivalent, "USD")}/mo annual (${formatWholeCurrency(usdAnnual.billedTotal, "USD")}/yr, 20% off) or ${formatWholeCurrency(plan.monthlyPrice.USD, "USD")}/mo monthly`;

    const highlights = plan.highlights.map((h) => `  - ${h}`).join("\n");
    return `## ${plan.name}

${plan.tagline}

- **INR:** ${inrLine}
- **USD:** ${usdLine}
- **Platform Transaction Fee:** ${plan.limits.platformFee}
- **Workspaces:** ${plan.limits.workspaces}
- **Monthly AutoDMs:** ${plan.limits.monthlyAutoDms}
- **Payment Rails:** ${plan.limits.paymentRails}
- **MCP Access:** ${plan.limits.mcpAccess}
- **Highlights:**
${highlights}`;
  }).join("\n\n");

  const body = `# TapFlow Pricing — 0% Platform Fee Plans in INR & USD

Canonical URL: ${baseUrl}/pricing

TapFlow charges a flat predictable subscription with a **0% platform transaction fee** across Starter, Pro, and Agency plans. Creators settle funds directly via Direct UPI or their own BYO gateway keys (Razorpay, Cashfree, Stripe).

${planSections}

## Frequently Asked Questions

### Does TapFlow really charge a 0% platform transaction fee?
Yes. Across Starter, Pro, and Agency plans, TapFlow adds 0% commission on your orders. On Direct UPI, payments go straight to your UPI ID with zero TapFlow cut. When connecting BYO Razorpay, Cashfree, or Stripe, you pay only your gateway's standard settlement fee directly to them.

### How does the 20% annual billing discount work?
Switching from Monthly to Annual discounts your subscription by 20%—Pro drops from ₹699/mo to ₹559/mo (₹6,708 billed yearly) in INR, or $24/mo to $19/mo ($228 billed yearly) in USD.

### Can I automate WhatsApp and Instagram DMs without risking bans?
Yes. TapFlow uses official channel adapters, message deduplication so no buyer receives duplicate replies, and a dry-run Live Simulator so you can verify every keyword and Hinglish rule before publishing live.

### How does the Agency plan handle team permissions and payouts?
Agency supports up to 15 creator storefronts under a single login with Owner, Agency Admin, Editor, and Analyst RBAC roles, plus configurable co-creator revenue split ledgers.
`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
