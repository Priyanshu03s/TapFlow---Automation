import crypto from "node:crypto";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { AggregateRating, Graph, Product, ProfilePage } from "schema-dts";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { StorefrontTrackingPixels } from "@/components/storefront/StorefrontTrackingPixels";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { parseStorefrontHandleParam } from "@/lib/handle-routing";
import { recordShareBonusVisit } from "@/modules/commerce/reviews-referrals";
import { getPublicBaseUrl } from "@/modules/mcp/catalog";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { normalizeStoreSettings, resolveStorefrontSeoMetadata } from "@/modules/storefront/settings";

export const dynamic = "force-dynamic";

interface HandlePageProps {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const SHARE_CODE_REGEX = /^sh_[A-Za-z0-9_-]{4,60}$/;

const getCachedStorefront = cache(async (decodedHandle: string) => {
  const db = await getInitializedDb();
  return getPublicStorefrontByHandle(db, decodedHandle);
});

async function recordReferralVisitIfPresent(rawRef: string | string[] | undefined, handle: string) {
  const refValue = Array.isArray(rawRef) ? rawRef[0] : rawRef;
  const cleanRef = typeof refValue === "string" ? refValue.trim() : "";
  if (!SHARE_CODE_REGEX.test(cleanRef)) {
    return;
  }

  try {
    const [cookieStore, headerList, db] = await Promise.all([
      cookies(),
      headers(),
      getInitializedDb(),
    ]);
    const visitorCookie = cookieStore.get("tf_visitor")?.value?.trim();
    const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || "";
    const ua = headerList.get("user-agent")?.trim() || "";
    const rawVisitor = visitorCookie || `${ip}|${ua}|${handle}` || `anon:${cleanRef}`;
    const visitorHash = crypto.createHash("sha256").update(rawVisitor, "utf8").digest("hex");

    await recordShareBonusVisit(db, {
      shareCode: cleanRef,
      visitorHash,
    });
  } catch {
    // Never fail public storefront rendering on invalid or expired ?ref= share codes.
  }
}

export async function generateMetadata({ params }: HandlePageProps): Promise<Metadata> {
  const { handle } = await params;
  const decoded = parseStorefrontHandleParam(handle);
  if (!decoded) {
    return { title: "Storefront Not Found" };
  }

  const storefront = await getCachedStorefront(decoded);
  if (!storefront) {
    return { title: "Storefront Not Found" };
  }

  const { workspace } = storefront;
  const seo = resolveStorefrontSeoMetadata({
    handle: workspace.handle,
    displayName: workspace.displayName,
    bio: workspace.bio,
    settings: workspace.storeSettingsJson,
  });

  return {
    title: seo.title,
    description: seo.description,
    alternates: {
      canonical: `/@${workspace.handle}`,
    },
    openGraph: {
      title: seo.title,
      description: seo.description,
      type: "profile",
    },
  };
}

export default async function PublicStorefrontPage({ params, searchParams }: HandlePageProps) {
  const [{ handle }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const decoded = parseStorefrontHandleParam(handle);
  if (!decoded) {
    notFound();
  }

  const storefront = await getCachedStorefront(decoded);
  if (!storefront) {
    notFound();
  }

  await recordReferralVisitIfPresent(resolvedSearchParams.ref, storefront.workspace.handle);

  const env = loadEnvConfig();
  const baseUrl = getPublicBaseUrl();
  const profileUrl = `${baseUrl}/@${storefront.workspace.handle}`;
  const ogImageUrl = `${profileUrl}/opengraph-image`;

  const aggregateRating: AggregateRating | undefined =
    storefront.reviews.length > 0
      ? {
          "@type": "AggregateRating",
          ratingValue: Number(
            (
              storefront.reviews.reduce((sum, review) => sum + review.rating, 0) /
              storefront.reviews.length
            ).toFixed(1)
          ),
          reviewCount: storefront.reviews.length,
          bestRating: 5,
          worstRating: 1,
        }
      : undefined;

  const profileNode: ProfilePage = {
    "@type": "ProfilePage",
    "@id": `${profileUrl}#profile`,
    url: profileUrl,
    name: `${storefront.workspace.displayName} (@${storefront.workspace.handle})`,
    mainEntity: {
      "@type": "Person",
      name: storefront.workspace.displayName,
      alternateName: `@${storefront.workspace.handle}`,
      description: storefront.workspace.bio || undefined,
      url: profileUrl,
    },
  };

  const productNodes: Product[] = storefront.products.map((product) => ({
    "@type": "Product",
    name: product.title,
    description: product.description || undefined,
    image: ogImageUrl,
    sku: product.slug,
    url: `${profileUrl}#offer-${product.slug}`,
    offers: {
      "@type": "Offer",
      price: (product.priceMinor / 100).toFixed(2),
      priceCurrency: product.currency,
      availability: "https://schema.org/InStock",
      url: `${profileUrl}#offer-${product.slug}`,
    },
    ...(aggregateRating ? { aggregateRating } : {}),
  }));

  const structuredData: Graph = {
    "@context": "https://schema.org",
    "@graph": [profileNode, ...productNodes],
  };

  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  const cleanSettings = normalizeStoreSettings(storefront.workspace.storeSettingsJson);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <StorefrontTrackingPixels
        gaMeasurementId={cleanSettings.gaMeasurementId}
        metaPixelId={cleanSettings.metaPixelId}
      />
      <StorefrontShell
        workspace={storefront.workspace}
        products={storefront.products}
        leadMagnets={storefront.leadMagnets}
        paymentCapabilities={storefront.paymentCapabilities}
        reviews={storefront.reviews}
        allowSandboxFallback={env.nodeEnv !== "production"}
      />
    </>
  );
}
