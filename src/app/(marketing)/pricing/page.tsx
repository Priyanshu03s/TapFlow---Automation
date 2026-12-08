import type { Metadata } from "next";
import type { FAQPage, Graph, SoftwareApplication } from "schema-dts";
import { PricingCalculator } from "@/components/marketing/PricingCalculator";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";

export const metadata: Metadata = {
  title: "Pricing — 0% Platform Fee Plans in INR & USD",
  description:
    "Simple flat pricing in INR and USD with 20% annual savings and 0% platform transaction fees on Direct UPI and BYO gateways.",
  alternates: {
    canonical: "/pricing",
  },
};

const FAQ_ITEMS = [
  {
    question: "Does TapFlow really charge a 0% platform transaction fee?",
    answer:
      "Yes. Across Starter, Pro, and Agency plans, TapFlow adds 0% commission on your orders. On Direct UPI, payments go straight to your UPI ID with zero TapFlow cut. When connecting BYO Razorpay, Cashfree, or Stripe, you pay only your gateway's standard settlement fee directly to them.",
  },
  {
    question: "How does the 20% annual billing discount work?",
    answer:
      "Switching from Monthly to Annual discounts your subscription by 20%—Pro drops from ₹699/mo to ₹559/mo (₹6,708 billed yearly) in INR, or $24/mo to $19/mo ($228 billed yearly) in USD.",
  },
  {
    question: "Can I automate WhatsApp and Instagram DMs without risking bans?",
    answer:
      "Yes. TapFlow uses official channel adapters, message deduplication so no buyer receives duplicate replies, and a dry-run Live Simulator so you can verify every keyword and Hinglish rule before publishing live.",
  },
  {
    question: "How does the Agency plan handle team permissions and payouts?",
    answer:
      "Agency supports up to 15 creator storefronts under a single login with Owner, Agency Admin, Editor, and Analyst RBAC roles, plus configurable co-creator revenue split ledgers.",
  },
] as const;

export default function PricingPage() {
  const baseUrl = getPublicBaseUrl();
  const pageUrl = `${baseUrl}/pricing`;

  const softwareApp: SoftwareApplication = {
    "@type": "SoftwareApplication",
    "@id": `${pageUrl}#software`,
    name: "TapFlow",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: pageUrl,
    description:
      "Creator storefront builder, native WhatsApp/Instagram/Telegram AutoDM, and Direct UPI / BYO checkout at 0% TapFlow platform transaction fee.",
    offers: [
      {
        "@type": "Offer",
        name: "Starter (Launch)",
        price: "0",
        priceCurrency: "INR",
        url: `${baseUrl}/signup?plan=starter`,
      },
      {
        "@type": "Offer",
        name: "Pro (Annual)",
        price: "559",
        priceCurrency: "INR",
        url: `${baseUrl}/signup?plan=pro`,
      },
      {
        "@type": "Offer",
        name: "Pro (Monthly)",
        price: "699",
        priceCurrency: "INR",
        url: `${baseUrl}/signup?plan=pro`,
      },
      {
        "@type": "Offer",
        name: "Agency (Annual)",
        price: "1599",
        priceCurrency: "INR",
        url: `${baseUrl}/signup?plan=agency`,
      },
    ],
  };

  const faqPage: FAQPage = {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: FAQ_ITEMS.map((item) => ({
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
      <div className="max-w-2xl">
        <p className="font-mono text-xs font-medium text-muted-foreground">
          Transparent Creator Pricing
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          Predictable plans,{" "}
          <span className="font-serif font-normal italic text-primary">
            zero revenue skimming
          </span>
          .
        </h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
          Start free with 0% platform transaction fees, switch between INR and USD, and upgrade
          only when you need unlimited AutoDMs, BYO gateways, or multi-creator agency workflows.
        </p>
      </div>

      <div className="mt-10">
        <PricingCalculator />
      </div>

      <section id="faq" aria-labelledby="faq-heading" className="mt-20 border-t border-border pt-14">
        <h2 id="faq-heading" className="text-2xl font-semibold tracking-tight text-foreground">
          Frequently Asked Questions
        </h2>
        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {FAQ_ITEMS.map((item) => (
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
