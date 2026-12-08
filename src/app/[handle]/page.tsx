import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { getInitializedDb } from "@/db";
import { parseStorefrontHandleParam } from "@/lib/handle-routing";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";

export const dynamic = "force-dynamic";

interface HandlePageProps {
  params: Promise<{ handle: string }>;
}

const getCachedStorefront = cache(async (decodedHandle: string) => {
  const db = await getInitializedDb();
  return getPublicStorefrontByHandle(db, decodedHandle);
});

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
  const title = `${workspace.displayName} (@${workspace.handle})`;
  const description =
    workspace.bio.trim() ||
    `Explore digital offers, bookings, and direct checkout from @${workspace.handle} on TapFlow.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "profile",
    },
  };
}

export default async function PublicStorefrontPage({ params }: HandlePageProps) {
  const { handle } = await params;
  const decoded = parseStorefrontHandleParam(handle);
  if (!decoded) {
    notFound();
  }

  const storefront = await getCachedStorefront(decoded);
  if (!storefront) {
    notFound();
  }

  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://tapflow.bio").replace(/\/+$/, "");
  const profileUrl = `${baseUrl}/@${storefront.workspace.handle}`;

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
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
      },
      ...storefront.products.map((product) => ({
        "@type": "Product",
        name: product.title,
        description: product.description || undefined,
        sku: product.slug,
        url: `${profileUrl}#offer-${product.slug}`,
        offers: {
          "@type": "Offer",
          price: (product.priceMinor / 100).toFixed(2),
          priceCurrency: product.currency,
          availability: "https://schema.org/InStock",
          url: `${profileUrl}#offer-${product.slug}`,
        },
      })),
    ],
  };

  const safeJsonLd = JSON.stringify(structuredData).replace(/</g, "\\u003c");

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd }}
      />
      <StorefrontShell
        workspace={storefront.workspace}
        products={storefront.products}
      />
    </>
  );
}
