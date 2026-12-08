import { ImageResponse } from "next/og";
import { TAPFLOW_COLORS, TAPFLOW_MARK_PATHS, TAPFLOW_MARK_VIEWBOX } from "@/lib/brand-identity";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: TAPFLOW_COLORS.cobaltDeep,
          borderRadius: 40,
        }}
      >
        <svg
          width="124"
          height="124"
          viewBox={TAPFLOW_MARK_VIEWBOX}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path d={TAPFLOW_MARK_PATHS[0]} fill={TAPFLOW_COLORS.iceLight} />
          <path d={TAPFLOW_MARK_PATHS[1]} fill={TAPFLOW_COLORS.iceLight} />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
