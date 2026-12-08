import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FileText, KeyRound, ShieldCheck } from "lucide-react";
import type { FAQPage, Graph, SoftwareApplication } from "schema-dts";
import { McpPortalExplorer } from "@/components/marketing/McpPortalExplorer";
import {
  DUAL_SAFE_GATE_SUMMARY,
  MCP_FAQ_ITEMS,
  MCP_SCOPE_CATALOG,
  REMOTE_MCP_TOOLS,
  WEBMCP_TOOLS,
  getPublicBaseUrl,
} from "@/modules/mcp/catalog";

export const metadata: Metadata = {
  title: "MCP & WebMCP Portal — Safe Remote AI Tooling",
  description:
    "Connect Claude Desktop, Cursor, or VS Code to TapFlow's stateless /api/mcp Streamable HTTP server and browser WebMCP tools protected by Dual Safe Gate approvals.",
  alternates: {
    canonical: "/mcp",
  },
};

export default function McpPortalPage() {
  const baseUrl = getPublicBaseUrl();
  const pageUrl = `${baseUrl}/mcp`;

  const softwareApp: SoftwareApplication = {
    "@type": "SoftwareApplication",
    "@id": `${pageUrl}#software`,
    name: "TapFlow Remote MCP & WebMCP",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web, macOS, Windows, Linux",
    url: pageUrl,
    description:
      "Stateless Streamable HTTP MCP v2 server (/api/mcp) and browser WebMCP tools for creator storefronts, AutoDM drafts, and Dual Safe Gate proposals.",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "INR",
      url: `${baseUrl}/dashboard/ai`,
    },
    featureList: [
      `${REMOTE_MCP_TOOLS.length} authenticated Remote MCP v2 tools over Streamable HTTP`,
      `${WEBMCP_TOOLS.length} browser-native WebMCP tools (useWebMCP + declarative simulator form)`,
      "Dual Safe Gate human-in-the-loop before/after JSON ChangeProposals",
      "SHA-256 hashed Bearer tokens in mcp_tokens with Cache-Control: no-store",
    ],
  };

  const faqPage: FAQPage = {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: MCP_FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  const structuredData: Graph = {
    "@context": "https://schema.org",
    "@graph": [softwareApp, faqPage],
  };

  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />

      <header className="max-w-3xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
          <span>Dual Safe Gate · Streamable HTTP /api/mcp + Browser WebMCP</span>
        </div>

        <h1 className="mt-5 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          AI storefront tooling with{" "}
          <span className="font-serif font-normal italic text-primary">
            human-approved diffs
          </span>
          .
        </h1>

        <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
          Connect external AI clients to <code className="font-mono text-foreground">/api/mcp</code>{" "}
          or invoke browser-native WebMCP tools inside your dashboard. Drafts stay safely in{" "}
          <code className="font-mono text-foreground">draft</code> and live edits always queue as
          auditable <code className="font-mono text-foreground">pending_approval</code> diffs.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/dashboard/ai"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
          >
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Mint MCP Token in Dashboard</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
          <a
            href="/mcp.md"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
          >
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>View /mcp.md</span>
          </a>
          <a
            href="/llms.txt"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
          >
            <span>View /llms.txt</span>
          </a>
        </div>
      </header>

      {/* Dual Safe Gate Summary Grid */}
      <section
        aria-labelledby="dual-safe-gate-heading"
        className="mt-10 rounded-3xl border border-border bg-surface-warm p-6 sm:p-8"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-xl">
            <h2
              id="dual-safe-gate-heading"
              className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
            >
              Dual Safe Gate &amp; /api/mcp Architecture
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Every Bearer token (<code className="font-mono text-foreground">tf_mcp_...</code>) is
              SHA-256 hashed in <code className="font-mono text-foreground">mcp_tokens</code>, verified
              against live workspace RBAC membership, rate-limited at 60 req/min, and served with{" "}
              <code className="font-mono text-foreground">Cache-Control: no-store</code>.
            </p>
          </div>

          <dl className="grid flex-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-background p-4">
              <dt className="font-mono text-xs text-muted-foreground">Endpoint &amp; Auth</dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-foreground">
                {DUAL_SAFE_GATE_SUMMARY.endpoint} · {DUAL_SAFE_GATE_SUMMARY.authHeader}
              </dd>
            </div>
            <div className="rounded-2xl border border-border bg-background p-4">
              <dt className="font-mono text-xs text-muted-foreground">Risk Classifications</dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-foreground">
                {DUAL_SAFE_GATE_SUMMARY.riskLevels.join(" · ")}
              </dd>
            </div>
          </dl>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MCP_SCOPE_CATALOG.map((item) => (
            <div
              key={item.scope}
              className="rounded-2xl border border-border bg-background p-4"
            >
              <code className="font-mono text-xs font-semibold text-primary">{item.scope}</code>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <div className="mt-12">
        <McpPortalExplorer baseUrl={baseUrl} />
      </div>

      {/* Visible Q&A matching FAQPage JSON-LD strictly */}
      <section
        id="mcp-faq"
        aria-labelledby="mcp-faq-heading"
        className="mt-16 border-t border-border pt-12"
      >
        <h2
          id="mcp-faq-heading"
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          MCP &amp; Security Questions
        </h2>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {MCP_FAQ_ITEMS.map((item) => (
            <article
              key={item.question}
              className="rounded-2xl border border-border bg-surface-subtle p-6"
            >
              <h3 className="text-base font-semibold text-foreground">{item.question}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
