import { notFound, redirect } from "next/navigation";
import { SmartDeepLinkRedirect } from "@/components/links/SmartDeepLinkRedirect";
import { getInitializedDb } from "@/db";
import { resolveAndTrackShortLink, resolveNativeDeepLinkUri } from "@/modules/links/service";

export const dynamic = "force-dynamic";

interface ShortLinkRedirectPageProps {
  params: Promise<{ slug: string }>;
}

export default async function ShortLinkRedirectPage({ params }: ShortLinkRedirectPageProps) {
  const { slug } = await params;
  const db = await getInitializedDb();
  const link = await resolveAndTrackShortLink(db, slug);

  if (!link) {
    notFound();
  }

  const deepLink = resolveNativeDeepLinkUri(link.destinationUrl, link.deepLinkApp);
  if (!deepLink) {
    redirect(link.destinationUrl);
  }

  return (
    <SmartDeepLinkRedirect
      title={link.title}
      destinationUrl={link.destinationUrl}
      nativeUri={deepLink.nativeUri}
      appLabel={deepLink.appLabel}
    />
  );
}
