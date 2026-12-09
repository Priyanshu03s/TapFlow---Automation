import type { CSSProperties } from "react";
import {
  resolveThemeAppearance,
  type ResolvedThemeAppearance,
  type WorkspaceThemeConfig,
} from "@/modules/storefront/settings";

export interface StorefrontVisualClasses {
  surfaceStyle: CSSProperties;
  fontClass: string;
  headingFontClass: string;
  cardClass: string;
  featuredCardClass: string;
  buttonRadiusClass: string;
  pillRadiusClass: string;
}

export function resolveStorefrontSurfaceStyle(
  appearance: ResolvedThemeAppearance,
  baseVars: Record<string, string>
): CSSProperties {
  const style: Record<string, string> = { ...baseVars };

  if (appearance.bgMode === "gradient") {
    style.backgroundColor = "var(--store-bg)";
    style.backgroundImage =
      "radial-gradient(circle at 50% 0%, color-mix(in oklch, var(--store-accent) 12%, var(--store-bg)) 0%, var(--store-bg) 62%)";
  } else if (appearance.bgMode === "pattern") {
    style.backgroundColor = "var(--store-bg)";
    if (appearance.patternId === "grid") {
      style.backgroundImage =
        "linear-gradient(to right, color-mix(in oklch, var(--store-border) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklch, var(--store-border) 55%, transparent) 1px, transparent 1px)";
      style.backgroundSize = "24px 24px";
    } else if (appearance.patternId === "diagonal") {
      style.backgroundImage =
        "repeating-linear-gradient(135deg, color-mix(in oklch, var(--store-border) 45%, transparent) 0, color-mix(in oklch, var(--store-border) 45%, transparent) 1px, transparent 1px, transparent 14px)";
    } else {
      style.backgroundImage =
        "radial-gradient(color-mix(in oklch, var(--store-border) 85%, transparent) 1.25px, transparent 1.25px)";
      style.backgroundSize = "18px 18px";
    }
  }

  return style as CSSProperties;
}

export function resolveStorefrontVisualClasses(
  themeConfig: Partial<WorkspaceThemeConfig> | undefined,
  baseVars: Record<string, string>
): StorefrontVisualClasses {
  const appearance = resolveThemeAppearance(themeConfig);

  const fontClass =
    appearance.fontPair === "mono" ? "font-mono tracking-tight" : "font-sans";
  const headingFontClass =
    appearance.fontPair === "serif"
      ? "font-serif font-normal tracking-tight"
      : appearance.fontPair === "mono"
        ? "font-mono font-semibold tracking-tight"
        : "font-sans font-semibold tracking-tight";

  const radiusTokens =
    appearance.buttonShape === "sharp"
      ? { card: "rounded-lg", after: "after:rounded-lg", cta: "rounded-md" }
      : appearance.buttonShape === "pill"
        ? { card: "rounded-3xl", after: "after:rounded-3xl", cta: "rounded-full" }
        : { card: "rounded-2xl", after: "after:rounded-2xl", cta: "rounded-xl" };

  let cardSurface = "border border-[var(--store-border)] bg-[var(--store-card)]";
  if (appearance.cardStyle === "outline") {
    cardSurface = "border-2 border-[var(--store-border)] bg-[var(--store-bg)]/85";
  } else if (appearance.cardStyle === "soft_shadow") {
    cardSurface =
      "border border-[var(--store-border)] bg-[var(--store-card)] shadow-[0_8px_24px_-10px_color-mix(in_oklch,var(--store-ink)_16%,transparent)]";
  } else if (appearance.cardStyle === "hard_shadow") {
    cardSurface =
      "border-2 border-[var(--store-ink)]/80 bg-[var(--store-card)] shadow-[4px_4px_0_0_var(--store-border)]";
  }

  const baseCardInteraction = `group relative flex w-full cursor-pointer flex-col justify-between ${radiusTokens.card} ${cardSurface} text-left transition-[transform,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[var(--store-accent)] has-[button:focus-visible]:border-[var(--store-accent)] has-[button:active]:scale-[0.98]`;

  return {
    surfaceStyle: resolveStorefrontSurfaceStyle(appearance, baseVars),
    fontClass,
    headingFontClass,
    cardClass: `${baseCardInteraction} min-h-[116px] p-5`,
    featuredCardClass: `${baseCardInteraction} min-h-[140px] p-6 sm:col-span-2`,
    buttonRadiusClass: radiusTokens.after,
    pillRadiusClass: radiusTokens.cta,
  };
}
