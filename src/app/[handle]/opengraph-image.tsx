import { ImageResponse } from "next/og";
import { getInitializedDb } from "@/db";
import { TAPFLOW_BRAND, TAPFLOW_COLORS, TAPFLOW_MARK_PATHS, TAPFLOW_MARK_VIEWBOX, resolveBrandAttribution } from "@/lib/brand-identity";
import { parseStorefrontHandleParam } from "@/lib/handle-routing";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";

export const runtime = "nodejs";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";
export const alt = "TapFlow Creator Storefront";

export default async function HandleOpenGraphImage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const decoded = parseStorefrontHandleParam(handle);
  const storefront = decoded
    ? await getPublicStorefrontByHandle(await getInitializedDb(), decoded)
    : null;

  const displayName = storefront?.workspace.displayName ?? "TapFlow Creator";
  const cleanHandle = storefront?.workspace.handle ?? (decoded || "creator");
  const bio =
    storefront?.workspace.bio?.trim() ||
    `Direct digital offers, sessions, and instant delivery from @${cleanHandle}.`;
  const productCount = storefront?.products.length ?? 0;

  const attribution = resolveBrandAttribution({
    planTier: storefront?.workspace.planTier,
    hideBrandBadge: storefront?.workspace.themeConfigJson.hideBrandBadge,
  });

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "60px 72px",
          backgroundColor: TAPFLOW_COLORS.cobaltDeep,
          color: TAPFLOW_COLORS.white,
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: 999,
              padding: "10px 22px",
              backgroundColor: "rgba(232, 240, 255, 0.14)",
              border: "1px solid rgba(205, 223, 255, 0.35)",
              fontSize: 24,
              fontWeight: 600,
              color: TAPFLOW_COLORS.iceLight,
            }}
          >
            @{cleanHandle}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: 999,
              padding: "10px 22px",
              backgroundColor: TAPFLOW_COLORS.iceTint,
              color: TAPFLOW_COLORS.cobaltDeep,
              fontSize: 20,
              fontWeight: 700,
            }}
          >
            {productCount > 0
              ? `${productCount} ${productCount === 1 ? "Offer" : "Offers"} · Direct Checkout`
              : "0% Platform Fee"}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 68,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
              color: TAPFLOW_COLORS.white,
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 400,
              lineHeight: 1.38,
              color: TAPFLOW_COLORS.iceTint,
            }}
          >
            {bio.slice(0, 140)}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(205, 223, 255, 0.25)",
            paddingTop: 26,
            fontSize: 22,
            color: TAPFLOW_COLORS.iceLight,
          }}
        >
          <span>
            {TAPFLOW_BRAND.domain}/@{cleanHandle}
          </span>
          {attribution.showBadge ? (
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <svg width="28" height="28" viewBox={TAPFLOW_MARK_VIEWBOX} fill="none">
                <path d={TAPFLOW_MARK_PATHS[0]} fill={TAPFLOW_COLORS.iceLight} />
                <path d={TAPFLOW_MARK_PATHS[1]} fill={TAPFLOW_COLORS.iceLight} />
              </svg>
              <span>Powered by {TAPFLOW_BRAND.name}</span>
            </div>
          ) : (
            <span>Direct Creator Checkout</span>
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
