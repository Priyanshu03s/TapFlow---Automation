import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  IndianRupee,
  LineChart,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import type { Graph, Organization, WebSite } from "schema-dts";
import { HeroSandbox } from "@/components/marketing/HeroSandbox";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";

export const metadata: Metadata = {
  title: {
    absolute: "TapFlow — Creator Storefronts, Native AutoDM & 0% Fee Payments",
  },
  description:
    "Launch your @handle storefront, automate WhatsApp, Instagram & Telegram DMs, and settle payments straight to Direct UPI or your own gateway at 0% platform fee.",
  alternates: {
    canonical: "/",
  },
};

export default function HomePage() {
  const baseUrl = getPublicBaseUrl();

  const organization: Organization = {
    "@type": "Organization",
    "@id": `${baseUrl}/#organization`,
    name: "TapFlow",
    url: baseUrl,
    logo: `${baseUrl}/icon.svg`,
    description:
      "Creator storefronts, native WhatsApp, Instagram & Telegram AutoDM, Direct UPI & BYO gateways at 0% platform transaction fee, and Dual Safe Gate MCP tooling.",
  };

  const website: WebSite = {
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    name: "TapFlow",
    url: baseUrl,
    publisher: { "@id": `${baseUrl}/#organization` },
  };

  const structuredData: Graph = {
    "@context": "https://schema.org",
    "@graph": [organization, website],
  };

  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <HeroSandbox />

      <section
        id="bento"
        aria-labelledby="bento-heading"
        className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-24"
      >
        <div className="rounded-[32px] bg-surface-dark p-6 text-white sm:p-10 lg:p-14">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium text-white/70">
              Built for direct creator economics
            </p>
            <h2
              id="bento-heading"
              className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl"
            >
              Four systems,{" "}
              <span className="font-serif font-normal italic text-white/90">
                one quiet storefront
              </span>
              .
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/75 sm:text-base">
              Replace fragile link trees, disconnected DM bots, and percentage-skimming checkout
              pages with one stack that settles directly to your account.
            </p>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            <article className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                  <MessageSquare className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs text-white/65">
                  Fuzzy Hinglish + Dry-Run
                </span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                WhatsApp + IG AutoDM
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">
                Trigger instant replies from WhatsApp chats, Instagram Reel comments, and Telegram
                groups. Test every step in the Live Simulator before going live—zero spam loops.
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                  <p className="font-mono text-xs text-white/60">Keyword Rule</p>
                  <p className="mt-1 font-mono text-xs text-white">
                    &quot;bhej do&quot; | &quot;guide&quot; | &quot;link&quot;
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/40 p-3.5">
                  <p className="font-mono text-xs text-white/60">Deduplication</p>
                  <p className="mt-1 font-mono text-xs text-emerald-400">
                    1 reply per message ID
                  </p>
                </div>
              </div>
            </article>

            <article className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <IndianRupee className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs text-emerald-300">
                  0% TapFlow Cut
                </span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                0% Direct UPI / BYO
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">
                Collect directly into your UPI handle or connect your own Razorpay, Cashfree, or
                Stripe keys. TapFlow never takes a percentage cut from your sales.
              </p>
              <div className="mt-5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
                <p className="font-mono text-xs text-emerald-200">
                  ₹1,499 order → ₹1,499 yours (Direct UPI)
                </p>
              </div>
            </article>

            <article className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs text-white/65">
                  Human Approval Gate
                </span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                Safe Remote MCP + WebMCP
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">
                Let AI assistants draft offer copy or flow updates as auditable before/after JSON
                diffs. Nothing mutates live until you explicitly approve.
              </p>
              <div className="mt-5 flex items-center gap-2 font-mono text-xs text-white/75">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                <span>pending_approval → human review → apply</span>
              </div>
            </article>

            <article className="rounded-2xl border border-white/12 bg-white/[0.04] p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
                  <LineChart className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="font-mono text-xs text-white/65">
                  HMAC-Signed Touches
                </span>
              </div>
              <h3 className="mt-5 text-xl font-semibold text-white">
                First-Party ROAS
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/75">
                Trace every rupee or dollar back to the exact Reel comment, WhatsApp keyword, or
                Telegram post without third-party tracking cookies.
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <p className="text-xs text-white/60">WhatsApp Keyword</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                    ₹84,500
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <p className="text-xs text-white/60">IG Reel AutoDM</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                    ₹52,900
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <p className="text-xs text-white/60">TapFlow Fee</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-300">
                    ₹0 (0%)
                  </p>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="creator-strip-heading"
        className="border-y border-border bg-surface-warm"
      >
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="font-mono text-xs font-medium text-muted-foreground">
                Creator fee comparison
              </p>
              <h2
                id="creator-strip-heading"
                className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
              >
                Keep what you earn as you scale past ₹1L/month.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Commission-based creator platforms take 5% to 10% on every sale plus extra for
                WhatsApp automation. TapFlow charges a flat predictable plan and 0% transaction cut.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/pricing"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
                >
                  <span>Calculate Your Savings</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/compare"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-6 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-surface-subtle"
                >
                  Compare All 6 Platforms
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-border bg-background p-6 shadow-xs">
                <p className="text-xs font-semibold text-muted-foreground">
                  On ₹1,00,000 monthly Direct UPI sales
                </p>
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-verified/30 bg-verified-surface px-4 py-3">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                      <CheckCircle2 className="h-4 w-4 text-verified" aria-hidden="true" />
                      <span>TapFlow Pro (Annual)</span>
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-verified-ink">
                      ₹559/mo total
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-border bg-surface-subtle px-4 py-3">
                    <span className="text-sm text-muted-foreground">
                      7% Commission Platform
                    </span>
                    <span className="font-mono text-sm font-medium tabular-nums text-foreground">
                      ₹7,000/mo lost
                    </span>
                  </div>
                </div>
                <p className="mt-4 font-mono text-xs text-muted-foreground">
                  Net extra kept on TapFlow: ₹77,292/year
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
