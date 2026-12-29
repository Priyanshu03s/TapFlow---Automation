import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { parseStorefrontHandleParam } from "@/lib/handle-routing";
import { formatMinorCurrency } from "@/lib/pricing";
import { getPublicOfferPageByHandleAndSlug } from "@/modules/storefront/queries";

export const dynamic = "force-dynamic";

interface StandaloneOfferPageProps {
  params: Promise<{ handle: string; slug: string }>;
}

export async function generateMetadata({
  params,
}: StandaloneOfferPageProps): Promise<Metadata> {
  const { handle, slug } = await params;
  const decodedHandle = parseStorefrontHandleParam(handle);
  if (!decodedHandle) return { title: "Offer Not Found" };

  const db = await getInitializedDb();
  const result = await getPublicOfferPageByHandleAndSlug(db, decodedHandle, slug);
  if (!result) return { title: "Offer Not Found" };

  const { storefront, offer } = result;
  return {
    title: `${offer.title} — ${storefront.workspace.displayName} (@${storefront.workspace.handle})`,
    description:
      offer.description.trim() ||
      `Unlock ${offer.title} directly from @${storefront.workspace.handle} with 0% TapFlow platform fee.`,
  };
}

export default async function StandaloneOfferPage({ params }: StandaloneOfferPageProps) {
  const { handle, slug } = await params;
  const decodedHandle = parseStorefrontHandleParam(handle);
  if (!decodedHandle) notFound();

  const db = await getInitializedDb();
  const env = loadEnvConfig();
  const result = await getPublicOfferPageByHandleAndSlug(db, decodedHandle, slug);
  if (!result) notFound();

  const { storefront, offer } = result;
  const offerReviews = storefront.reviews.filter((r) => r.productTitle === offer.title);
  const priceText = formatMinorCurrency(offer.priceMinor, offer.currency);

  return (
    <div className="min-h-dvh bg-surface-subtle">
      <div className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background px-4 py-3 text-xs shadow-xs">
          <Link
            href={`/@${storefront.workspace.handle}`}
            className="inline-flex min-h-[36px] items-center gap-1.5 font-semibold text-foreground hover:text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to @{storefront.workspace.handle} Storefront</span>
          </Link>

          <div className="flex items-center gap-2 font-mono text-[11px] text-verified-ink">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Direct Checkout · 0% Platform Fee</span>
          </div>
        </div>

        <section
          aria-label="Locked content preview"
          className="mt-5 rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8"
        >
          <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] md:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 py-1 font-mono text-[11px] font-semibold text-primary">
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>Pay-to-Unlock Access · {priceText}</span>
              </span>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {offer.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {offer.description ||
                  "Complete instant checkout below to unlock your private link, file access, and downloadable GST invoice."}
              </p>

              <ul className="mt-4 space-y-2 text-xs text-foreground">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
                  <span>Instant unlock link &amp; order portal immediately after confirmation</span>
                </li>
                {offer.fulfillmentJson?.bonusTitle ? (
                  <li className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>Includes Share-to-Unlock Bonus: {offer.fulfillmentJson.bonusTitle}</span>
                  </li>
                ) : null}
              </ul>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-subtle p-5">
              <div aria-hidden="true" className="select-none space-y-2.5 blur-[5px] opacity-60">
                <div className="h-4 w-3/4 rounded-full bg-foreground/20" />
                <div className="h-3 w-full rounded-full bg-foreground/15" />
                <div className="h-3 w-5/6 rounded-full bg-foreground/15" />
                <div className="h-10 w-full rounded-xl bg-primary/20" />
              </div>
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/55 p-4 text-center backdrop-blur-[2px]">
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-primary shadow-xs">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </div>
                <p className="mt-2 text-xs font-semibold text-foreground">Content Locked</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Tap &ldquo;Get instant access&rdquo; below to unlock
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>

      <StorefrontShell
        workspace={storefront.workspace}
        products={[offer, ...storefront.products.filter((p) => p.id !== offer.id && p.id === offer.bumpProductId)]}
        paymentCapabilities={storefront.paymentCapabilities}
        reviews={offerReviews.length > 0 ? offerReviews : storefront.reviews.slice(0, 2)}
        allowSandboxFallback={env.nodeEnv !== "production"}
      />
    </div>
  );
}
