import { ImageResponse } from "next/og";
import { TAPFLOW_BRAND, TAPFLOW_COLORS, TAPFLOW_MARK_PATHS, TAPFLOW_MARK_VIEWBOX } from "@/lib/brand-identity";

export const alt = "TapFlow — Creator Storefronts, Native AutoDM & 0% Fee Payments";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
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
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 16,
                backgroundColor: "rgba(232, 240, 255, 0.14)",
                border: "1px solid rgba(205, 223, 255, 0.35)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <svg width="46" height="46" viewBox={TAPFLOW_MARK_VIEWBOX} fill="none">
                <path d={TAPFLOW_MARK_PATHS[0]} fill={TAPFLOW_COLORS.iceLight} />
                <path d={TAPFLOW_MARK_PATHS[1]} fill={TAPFLOW_COLORS.iceLight} />
              </svg>
            </div>
            <span
              style={{
                fontSize: 42,
                fontWeight: 700,
                letterSpacing: "-0.03em",
                color: TAPFLOW_COLORS.white,
              }}
            >
              {TAPFLOW_BRAND.name}
            </span>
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
            0% Platform Fee
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.035em",
              color: TAPFLOW_COLORS.white,
            }}
          >
            Creator storefronts, native AutoDM, direct payouts.
          </div>
          <div
            style={{
              fontSize: 28,
              fontWeight: 400,
              lineHeight: 1.4,
              color: TAPFLOW_COLORS.iceTint,
            }}
          >
            Automate WhatsApp, Instagram, and Telegram DMs and settle directly via UPI or your own
            gateway.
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
          <span>tapflow.bio/@your-handle</span>
          <span>Direct UPI · BYO Razorpay / Cashfree / Stripe · Human-Safe MCP</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
