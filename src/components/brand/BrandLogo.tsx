import { TAPFLOW_BADGE_RADIUS, TAPFLOW_MARK_PATHS, TAPFLOW_MARK_VIEWBOX } from "@/lib/brand-identity";

export type BrandLogoVariant = "badge" | "light" | "dark" | "ice";
export type BrandLogoSize = "sm" | "md" | "lg";

interface BrandMarkProps {
  size?: number;
  variant?: BrandLogoVariant;
  className?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, { containerPx: number; boxClass: string; textClass: string; gapClass: string }> = {
  sm: {
    containerPx: 24,
    boxClass: "h-6 w-6 rounded-lg",
    textClass: "text-[15px]",
    gapClass: "gap-2",
  },
  md: {
    containerPx: 32,
    boxClass: "h-8 w-8 rounded-xl",
    textClass: "text-[17px]",
    gapClass: "gap-2.5",
  },
  lg: {
    containerPx: 40,
    boxClass: "h-10 w-10 rounded-xl",
    textClass: "text-xl",
    gapClass: "gap-3",
  },
};

/**
 * Pure vector twin-chevron TapFlow emblem derived from official Stitch brand geometry.
 */
export function BrandMark({ size = 32, variant = "badge", className }: BrandMarkProps) {
  const showContainer = variant === "badge" || variant === "ice";
  const containerFill = variant === "ice" ? "#CDDFFF" : "#001389";
  const glyphFill =
    variant === "badge"
      ? "#E8F0FF"
      : variant === "dark"
        ? "#CDDFFF"
        : "#001389";

  return (
    <svg
      width={size}
      height={size}
      viewBox={TAPFLOW_MARK_VIEWBOX}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {showContainer ? (
        <rect width="100" height="100" rx={TAPFLOW_BADGE_RADIUS} fill={containerFill} />
      ) : null}
      <path d={TAPFLOW_MARK_PATHS[0]} fill={glyphFill} />
      <path d={TAPFLOW_MARK_PATHS[1]} fill={glyphFill} />
    </svg>
  );
}

interface BrandLogoProps {
  size?: BrandLogoSize;
  variant?: BrandLogoVariant;
  showWordmark?: boolean;
  descriptor?: string;
  className?: string;
}

/**
 * Shared TapFlow brand lockup combining the twin-chevron emblem and geometric wordmark.
 */
export function BrandLogo({
  size = "md",
  variant = "badge",
  showWordmark = true,
  descriptor,
  className = "",
}: BrandLogoProps) {
  const config = SIZE_CLASSES[size];
  const wordmarkColor = variant === "dark" ? "text-white" : "text-foreground";
  const descriptorColor = variant === "dark" ? "text-white/70" : "text-muted-foreground";

  return (
    <span className={`inline-flex shrink-0 items-center ${config.gapClass} ${className}`.trim()}>
      <span className={`inline-flex shrink-0 items-center justify-center shadow-xs ${config.boxClass}`}>
        <BrandMark size={config.containerPx} variant={variant} />
      </span>
      {showWordmark ? (
        <span className="inline-flex items-baseline gap-2">
          <span className={`font-semibold tracking-tight ${config.textClass} ${wordmarkColor}`}>
            TapFlow
          </span>
          {descriptor ? (
            <span className={`font-mono text-[11px] font-medium ${descriptorColor}`}>
              {descriptor}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
