import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Minus } from "lucide-react";
import type { WebPage, WithContext } from "schema-dts";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";

export const metadata: Metadata = {
  title: "Compare TapFlow vs SuperProfile, Stan Store, Topmate, Linktree & ManyChat",
  description:
    "Side-by-side comparison of TapFlow against SuperProfile, Stan Store, Topmate, Linktree, and ManyChat across transaction fees, WhatsApp AutoDM, Direct UPI, and MCP safety.",
  alternates: {
    canonical: "/compare",
  },
};

interface MatrixCell {
  supported: boolean;
  label: string;
}

interface ComparisonRow {
  capability: string;
  detail: string;
  tapflow: MatrixCell;
  superprofile: MatrixCell;
  stan: MatrixCell;
  topmate: MatrixCell;
  linktree: MatrixCell;
  manychat: MatrixCell;
}

const COMPARISON_ROWS: readonly ComparisonRow[] = [
  {
    capability: "Platform transaction fee",
    detail: "TapFlow cut on digital offers, bookings & courses",
    tapflow: { supported: true, label: "0% on all plans" },
    superprofile: { supported: false, label: "5% + GST (IN) / 0% (USD)" },
    stan: { supported: true, label: "0% (USD / PayPal)" },
    topmate: { supported: false, label: "10% links / 20% market" },
    linktree: { supported: false, label: "Varies by tier (no IN)" },
    manychat: { supported: false, label: "No storefront checkout" },
  },
  {
    capability: "Native WhatsApp DM automation",
    detail: "Keyword triggers + fuzzy Hinglish matching",
    tapflow: { supported: true, label: "Built-in" },
    superprofile: { supported: false, label: "No" },
    stan: { supported: false, label: "No" },
    topmate: { supported: false, label: "Notifications only" },
    linktree: { supported: false, label: "No" },
    manychat: { supported: true, label: "Pro tier required" },
  },
  {
    capability: "Direct UPI settlement ($0 / ₹0 fee)",
    detail: "Instant buyer payment directly to creator UPI ID",
    tapflow: { supported: true, label: "Included (0%)" },
    superprofile: { supported: false, label: "Pooled payout (KYC)" },
    stan: { supported: false, label: "No UPI" },
    topmate: { supported: false, label: "Pooled payout" },
    linktree: { supported: false, label: "No UPI" },
    manychat: { supported: false, label: "No checkout" },
  },
  {
    capability: "BYO gateway (Razorpay, Cashfree, Stripe)",
    detail: "Use your own merchant account at 0% markup",
    tapflow: { supported: true, label: "0% markup" },
    superprofile: { supported: false, label: "Managed only" },
    stan: { supported: false, label: "Stripe / PayPal" },
    topmate: { supported: false, label: "Managed only" },
    linktree: { supported: false, label: "Stripe (select countries)" },
    manychat: { supported: false, label: "External gateway" },
  },
  {
    capability: "Live Sandbox Simulator",
    detail: "Dry-run DM & storefront flows before publishing",
    tapflow: { supported: true, label: "Included" },
    superprofile: { supported: false, label: "No" },
    stan: { supported: false, label: "No" },
    topmate: { supported: false, label: "No" },
    linktree: { supported: false, label: "No" },
    manychat: { supported: true, label: "Basic preview" },
  },
  {
    capability: "Human-safe MCP & WebMCP diffs",
    detail: "Inspectable before/after approvals for AI edits",
    tapflow: { supported: true, label: "Approval-gated" },
    superprofile: { supported: false, label: "Live MCP, 0 WebMCP" },
    stan: { supported: false, label: "3-tool read-only MCP" },
    topmate: { supported: false, label: "No MCP documented" },
    linktree: { supported: false, label: "No" },
    manychat: { supported: false, label: "No" },
  },
  {
    capability: "Instagram & Telegram AutoDM + ROAS",
    detail: "First-party attribution from DM touch to settled order",
    tapflow: { supported: true, label: "IG + TG + ROAS" },
    superprofile: { supported: true, label: "IG + FB + TG (no WA)" },
    stan: { supported: false, label: "IG DM only (no TG)" },
    topmate: { supported: true, label: "IG + TG (no Messenger)" },
    linktree: { supported: false, label: "Capped IG only" },
    manychat: { supported: true, label: "DM flows (no store)" },
  },
  {
    capability: "Agency multi-workspace RBAC & splits",
    detail: "Manage up to 15 creators with co-creator splits",
    tapflow: { supported: true, label: "Up to 15 seats" },
    superprofile: { supported: false, label: "Private agency scopes" },
    stan: { supported: false, label: "Single account" },
    topmate: { supported: false, label: "Single account" },
    linktree: { supported: false, label: "Link teams only" },
    manychat: { supported: false, label: "No payouts" },
  },
] as const;

function StatusCell({ cell, emphasize = false }: { cell: MatrixCell; emphasize?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {cell.supported ? (
        <span
          aria-hidden="true"
          className={
            emphasize
              ? "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-verified-surface text-verified"
              : "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-foreground"
          }
        >
          <Check className="h-3.5 w-3.5" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-muted-foreground"
        >
          <Minus className="h-3.5 w-3.5" />
        </span>
      )}
      <span
        className={
          emphasize
            ? "font-mono text-xs font-semibold text-foreground"
            : cell.supported
              ? "text-xs font-medium text-foreground"
              : "text-xs text-muted-foreground"
        }
      >
        {cell.label}
      </span>
    </div>
  );
}

export default function ComparePage() {
  const baseUrl = getPublicBaseUrl();
  const pageUrl = `${baseUrl}/compare`;

  const structuredData: WithContext<WebPage> = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${pageUrl}#webpage`,
    url: pageUrl,
    name: "Compare TapFlow vs SuperProfile, Stan Store, Topmate, Linktree & ManyChat",
    description:
      "Side-by-side comparison of TapFlow against SuperProfile, Stan Store, Topmate, Linktree, and ManyChat across transaction fees, WhatsApp AutoDM, Direct UPI, and MCP safety.",
    about: {
      "@type": "SoftwareApplication",
      name: "TapFlow",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
    },
  };

  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <div className="max-w-2xl">
        <p className="font-mono text-xs font-medium text-muted-foreground">
          Platform Feature Matrix
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          One direct storefront instead of{" "}
          <span className="font-serif font-normal italic text-primary">
            three stitched tools
          </span>
          .
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
          Compare TapFlow against SuperProfile, Stan Store, Topmate, Linktree, and ManyChat across
          checkout fees, native DM automation, Direct UPI, and AI safety.
        </p>
      </div>

      <div className="mt-10 overflow-x-auto rounded-3xl border border-border bg-background shadow-xs">
        <table className="w-full min-w-[920px] border-collapse text-left">
          <caption className="sr-only">
            Feature comparison between TapFlow and competing creator monetization and DM tools
          </caption>
          <thead className="border-b border-border bg-surface-subtle">
            <tr>
              <th scope="col" className="w-64 px-5 py-4 text-xs font-semibold text-muted-foreground">
                Capability
              </th>
              <th
                scope="col"
                className="bg-primary/[0.06] px-5 py-4 text-sm font-semibold text-primary"
              >
                TapFlow
              </th>
              <th scope="col" className="px-4 py-4 text-xs font-semibold text-foreground">
                SuperProfile
              </th>
              <th scope="col" className="px-4 py-4 text-xs font-semibold text-foreground">
                Stan Store
              </th>
              <th scope="col" className="px-4 py-4 text-xs font-semibold text-foreground">
                Topmate
              </th>
              <th scope="col" className="px-4 py-4 text-xs font-semibold text-foreground">
                Linktree
              </th>
              <th scope="col" className="px-4 py-4 text-xs font-semibold text-foreground">
                ManyChat
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {COMPARISON_ROWS.map((row) => (
              <tr key={row.capability} className="align-top">
                <th scope="row" className="px-5 py-4">
                  <p className="text-sm font-semibold text-foreground">{row.capability}</p>
                  <p className="mt-0.5 text-xs font-normal text-muted-foreground">{row.detail}</p>
                </th>
                <td className="bg-primary/[0.03] px-5 py-4">
                  <StatusCell cell={row.tapflow} emphasize />
                </td>
                <td className="px-4 py-4">
                  <StatusCell cell={row.superprofile} />
                </td>
                <td className="px-4 py-4">
                  <StatusCell cell={row.stan} />
                </td>
                <td className="px-4 py-4">
                  <StatusCell cell={row.topmate} />
                </td>
                <td className="px-4 py-4">
                  <StatusCell cell={row.linktree} />
                </td>
                <td className="px-4 py-4">
                  <StatusCell cell={row.manychat} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="mt-14 rounded-3xl border border-border bg-surface-warm p-6 sm:p-10">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-xl">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              Switch in under 5 minutes without losing your margin.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Keep 100% of every Direct UPI order, run WhatsApp and Instagram DMs from one rule
              builder, and test everything safely in the Live Simulator.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
            >
              <span>Claim Your @handle</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-6 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              View Pricing
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
