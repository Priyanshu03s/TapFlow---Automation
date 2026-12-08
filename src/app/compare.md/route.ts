import { getPublicBaseUrl } from "@/modules/mcp/catalog";

const MATRIX_ROWS = [
  {
    capability: "Platform transaction fee",
    tapflow: "0% on all plans",
    superprofile: "5% + GST (IN) / 0% (USD)",
    stan: "0% (USD / PayPal)",
    topmate: "10% links / 20% market",
    linktree: "Varies by tier (no IN)",
    manychat: "No storefront checkout",
  },
  {
    capability: "Native WhatsApp DM automation",
    tapflow: "Built-in (fuzzy Hinglish)",
    superprofile: "No",
    stan: "No",
    topmate: "Notifications only",
    linktree: "No",
    manychat: "Pro tier required",
  },
  {
    capability: "Direct UPI settlement (₹0 fee)",
    tapflow: "Included (0%)",
    superprofile: "Pooled payout (KYC)",
    stan: "No UPI",
    topmate: "Pooled payout",
    linktree: "No UPI",
    manychat: "No checkout",
  },
  {
    capability: "BYO gateway (Razorpay, Cashfree, Stripe)",
    tapflow: "0% markup",
    superprofile: "Managed only",
    stan: "Stripe / PayPal",
    topmate: "Managed only",
    linktree: "Stripe (select countries)",
    manychat: "External gateway",
  },
  {
    capability: "Live Sandbox Simulator",
    tapflow: "Included",
    superprofile: "No",
    stan: "No",
    topmate: "No",
    linktree: "No",
    manychat: "Basic preview",
  },
  {
    capability: "Human-safe MCP & WebMCP diffs",
    tapflow: "Approval-gated (Dual Safe Gate)",
    superprofile: "Live MCP, 0 WebMCP",
    stan: "3-tool read-only MCP",
    topmate: "No MCP documented",
    linktree: "No",
    manychat: "No",
  },
  {
    capability: "Instagram & Telegram AutoDM + ROAS",
    tapflow: "IG + TG + ROAS",
    superprofile: "IG + FB + TG (no WA)",
    stan: "IG DM only (no TG)",
    topmate: "IG + TG (no Messenger)",
    linktree: "Capped IG only",
    manychat: "DM flows (no store)",
  },
  {
    capability: "Agency multi-workspace RBAC & splits",
    tapflow: "Up to 15 seats",
    superprofile: "Private agency scopes",
    stan: "Single account",
    topmate: "Single account",
    linktree: "Link teams only",
    manychat: "No payouts",
  },
] as const;

export function GET(): Response {
  const baseUrl = getPublicBaseUrl();
  const tableRows = MATRIX_ROWS.map(
    (row) =>
      `| ${row.capability} | **${row.tapflow}** | ${row.superprofile} | ${row.stan} | ${row.topmate} | ${row.linktree} | ${row.manychat} |`
  ).join("\n");

  const body = `# Compare TapFlow vs SuperProfile, Stan Store, Topmate, Linktree & ManyChat

Canonical URL: ${baseUrl}/compare

TapFlow combines a creator storefront, native WhatsApp + Instagram + Telegram AutoDM, Direct UPI & BYO gateway settlement at **0% platform fee**, and Dual Safe Gate Remote MCP + WebMCP tooling.

## Capability Matrix

| Capability | TapFlow | SuperProfile | Stan Store | Topmate | Linktree | ManyChat |
| --- | --- | --- | --- | --- | --- | --- |
${tableRows}

## Next Steps

- View pricing & savings calculator: ${baseUrl}/pricing
- Explore MCP & WebMCP docs: ${baseUrl}/mcp
- Claim your @handle: ${baseUrl}/signup
`;

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
