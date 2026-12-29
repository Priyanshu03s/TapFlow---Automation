import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, Gift, Sparkles, Trophy, Users } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { PublicLeadMagnetForm } from "@/components/lead-magnets/PublicLeadMagnetForm";
import { getInitializedDb } from "@/db";
import { parseStorefrontHandleParam } from "@/lib/handle-routing";
import { resolveCoverVisual, THEME_STYLE_SPECS } from "@/modules/lead-magnets/presets";
import { getPublicLeadMagnetByHandleAndSlug } from "@/modules/lead-magnets/service";

export const dynamic = "force-dynamic";

interface PublicLeadMagnetPageProps {
  params: Promise<{ handle: string; slug: string }>;
  searchParams: Promise<{ ref?: string }>;
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

function isSafeAvatar(url: string | null): url is string {
  if (!url) return false;
  return (
    url.startsWith("https://") ||
    (url.startsWith("/") && !url.startsWith("//")) ||
    SAFE_RASTER_DATA_URI_RE.test(url)
  );
}

export default async function PublicLeadMagnetPage({
  params,
  searchParams,
}: PublicLeadMagnetPageProps) {
  const [{ handle: rawHandle, slug }, resolvedSearch] = await Promise.all([params, searchParams]);
  const refCode = typeof resolvedSearch.ref === "string" ? resolvedSearch.ref.trim() : undefined;
  const decodedHandle = parseStorefrontHandleParam(rawHandle);
  if (!decodedHandle) {
    notFound();
  }

  const db = await getInitializedDb();
  const data = await getPublicLeadMagnetByHandleAndSlug(db, decodedHandle, slug);
  if (!data) {
    notFound();
  }

  const { workspace, campaign } = data;
  const isExpired = Boolean(campaign.endsAt && campaign.endsAt.getTime() < Date.now());
  const isClosed = campaign.status !== "active" || isExpired;
  const theme = THEME_STYLE_SPECS[campaign.themeStyle];
  const cover = resolveCoverVisual(campaign.coverImageUrl);

  return (
    <main className={`min-h-dvh px-4 py-10 sm:px-6 sm:py-14 ${theme.pageBgClass}`}>
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href={`/@${workspace.handle}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>@{workspace.handle} Storefront</span>
          </Link>
          <BrandLogo size="sm" variant="badge" />
        </div>

        <section className={`overflow-hidden rounded-3xl border ${theme.cardClass}`}>
          {cover.type === "image" && cover.imageUrl ? (
            <img
              src={cover.imageUrl}
              alt={campaign.title}
              className="h-44 w-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              style={{ background: cover.cssBackground }}
              className="h-40 w-full"
            />
          )}

          <div className="p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="-mt-14 mb-3">
                {isSafeAvatar(workspace.avatarUrl) ? (
                  <img
                    src={workspace.avatarUrl}
                    alt={workspace.displayName}
                    width={64}
                    height={64}
                    className="h-16 w-16 rounded-full border-4 border-background object-cover shadow-sm"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-background bg-brand-cobalt text-base font-semibold text-white shadow-sm"
                  >
                    {workspace.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-ice bg-brand-ice-light px-3 py-1 text-[11px] font-semibold text-brand-cobalt">
                {campaign.campaignType === "giveaway" ? (
                  <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {campaign.campaignType === "giveaway" ? "Creator Giveaway" : "Free Lead Magnet"}
                </span>
              </span>

              <h1 className={`mt-3 text-2xl font-semibold tracking-tight ${theme.titleClass}`}>
                {campaign.title}
              </h1>
              {campaign.description ? (
                <p className={`mt-2 text-sm leading-relaxed ${theme.mutedClass}`}>
                  {campaign.description}
                </p>
              ) : null}

              <div className={`mt-4 flex flex-wrap items-center justify-center gap-3 text-xs ${theme.mutedClass}`}>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border/40 px-3 py-1 font-mono">
                  <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{campaign.entriesCount} joined</span>
                </span>
                {campaign.endsAt ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border/40 px-3 py-1 font-mono">
                    <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    <span>Ends {campaign.endsAt.toLocaleDateString()}</span>
                  </span>
                ) : null}
              </div>
            </div>

            {campaign.winnerSummary ? (
              <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-center">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <Trophy className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  <span>Giveaway Winner Announced</span>
                </div>
                <p className="mt-1 text-base font-semibold text-amber-950">
                  {campaign.winnerSummary.name}
                  {campaign.winnerSummary.socialHandle
                    ? ` (${campaign.winnerSummary.socialHandle})`
                    : ""}
                </p>
              </div>
            ) : null}

            <PublicLeadMagnetForm
              workspaceHandle={workspace.handle}
              campaignId={campaign.id}
              campaignSlug={campaign.slug}
              campaignType={campaign.campaignType}
              rewardLabel={campaign.rewardLabel}
              requirePhone={campaign.requirePhone}
              themeStyle={campaign.themeStyle}
              customFields={campaign.customFieldsJson}
              buttonText={campaign.buttonText}
              buttonColorHex={campaign.buttonColorHex}
              buttonTextColorHex={campaign.buttonTextColorHex}
              refCode={refCode}
              isClosed={isClosed}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
