import type { CSSProperties } from "react";
import {
  computeHexLuminance,
  resolveContrastForegroundHex,
  resolveSurfaceContrastPalette,
  resolveThemeAppearance,
  type ResolvedThemeAppearance,
  type StoreAnimatedStyle,
  type StorePatternId,
  type WorkspaceThemeConfig,
} from "@/modules/storefront/settings";

export interface StorefrontVisualClasses {
  appearance: ResolvedThemeAppearance;
  surfaceStyle: CSSProperties;
  headingFontStyle: CSSProperties;
  surfaceAnimationClass: string;
  fontClass: string;
  headingFontClass: string;
  cardClass: string;
  featuredCardClass: string;
  buttonRadiusClass: string;
  pillRadiusClass: string;
  ctaButtonClass: string;
}

export const FONT_PAIR_SPECS: Record<
  WorkspaceThemeConfig["fontPair"] & string,
  { bodyFamily: string; headingFamily: string; weightClass: string }
> = {
  jakarta: {
    bodyFamily: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif',
    headingFamily: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif',
    weightClass: "font-semibold tracking-tight",
  },
  poppins: {
    bodyFamily: 'var(--font-poppins), "Poppins", system-ui, sans-serif',
    headingFamily: 'var(--font-poppins), "Poppins", system-ui, sans-serif',
    weightClass: "font-semibold tracking-tight",
  },
  dm_sans: {
    bodyFamily: 'var(--font-dm-sans), "DM Sans", system-ui, sans-serif',
    headingFamily: 'var(--font-dm-sans), "DM Sans", system-ui, sans-serif',
    weightClass: "font-semibold tracking-tight",
  },
  space_grotesk: {
    bodyFamily: 'var(--font-space-grotesk), "Space Grotesk", system-ui, sans-serif',
    headingFamily: 'var(--font-space-grotesk), "Space Grotesk", system-ui, sans-serif',
    weightClass: "font-semibold tracking-tight",
  },
  oswald: {
    bodyFamily: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif',
    headingFamily: 'var(--font-oswald), "Oswald", system-ui, sans-serif',
    weightClass: "font-semibold tracking-wide",
  },
  serif: {
    bodyFamily: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif',
    headingFamily: 'var(--font-instrument), "Instrument Serif", Georgia, serif',
    weightClass: "font-normal tracking-tight",
  },
  lora: {
    bodyFamily: 'var(--font-lora), "Lora", Georgia, serif',
    headingFamily: 'var(--font-lora), "Lora", Georgia, serif',
    weightClass: "font-semibold tracking-tight",
  },
  playfair: {
    bodyFamily: 'var(--font-jakarta), "Plus Jakarta Sans", system-ui, sans-serif',
    headingFamily: 'var(--font-playfair), "Playfair Display", Georgia, serif',
    weightClass: "font-semibold tracking-tight",
  },
  roboto_slab: {
    bodyFamily: 'var(--font-roboto-slab), "Roboto Slab", Georgia, serif',
    headingFamily: 'var(--font-roboto-slab), "Roboto Slab", Georgia, serif',
    weightClass: "font-semibold tracking-tight",
  },
  mono: {
    bodyFamily: 'var(--font-jetbrains), "JetBrains Mono", monospace',
    headingFamily: 'var(--font-jetbrains), "JetBrains Mono", monospace',
    weightClass: "font-semibold tracking-tight",
  },
  kalam: {
    bodyFamily: 'var(--font-kalam), "Kalam", cursive, sans-serif',
    headingFamily: 'var(--font-kalam), "Kalam", cursive, sans-serif',
    weightClass: "font-bold tracking-normal",
  },
  patrick_hand: {
    bodyFamily: 'var(--font-patrick-hand), "Patrick Hand", cursive, sans-serif',
    headingFamily: 'var(--font-patrick-hand), "Patrick Hand", cursive, sans-serif',
    weightClass: "font-normal tracking-normal",
  },
};

export interface ArtisticPatternSwatch {
  id: StorePatternId;
  label: string;
  isDark: boolean;
  backgroundColor: string;
  backgroundImage: string;
  backgroundSize?: string;
}

export const ARTISTIC_PATTERN_SWATCHES: ReadonlyArray<ArtisticPatternSwatch> = [
  {
    id: "cornered_stairs",
    label: "Cornered Stairs",
    isDark: true,
    backgroundColor: "#141414",
    backgroundImage:
      "repeating-linear-gradient(135deg, #2b2b2b 0px, #2b2b2b 18px, #1a1a1a 18px, #1a1a1a 36px, #3a3a3a 36px, #3a3a3a 54px)",
  },
  {
    id: "sunset_mountains",
    label: "Flat Mountains",
    isDark: true,
    backgroundColor: "#9a1d32",
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%23ff7a00'/%3E%3Cstop offset='100%25' stop-color='%23ff3b30'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='120' height='120' fill='url(%23g)'/%3E%3Cpath d='M0 90 L30 58 L55 82 L88 46 L120 84 L120 120 L0 120 Z' fill='%23b91c1c'/%3E%3Cpath d='M0 105 L42 74 L74 96 L120 68 L120 120 L0 120 Z' fill='%237f1d1d'/%3E%3C/svg%3E")`,
    backgroundSize: "cover",
  },
  {
    id: "mint_zigzag",
    label: "Mint Zigzag",
    isDark: false,
    backgroundColor: "#d9f99d",
    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='16' viewBox='0 0 32 16'%3E%3Cpath d='M0 12 L8 4 L16 12 L24 4 L32 12' fill='none' stroke='%2386efac' stroke-width='3'/%3E%3C/svg%3E")`,
    backgroundSize: "32px 16px",
  },
  {
    id: "golden_waves",
    label: "Liquid Gold",
    isDark: false,
    backgroundColor: "#facc15",
    backgroundImage:
      "radial-gradient(circle at 80% 20%, #fef08a 0%, #facc15 40%, #eab308 100%)",
  },
  {
    id: "neon_mesh",
    label: "Quantum Gradient",
    isDark: true,
    backgroundColor: "#581c87",
    backgroundImage:
      "repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 14px), linear-gradient(160deg, #ec4899 0%, #8b5cf6 52%, #3b0764 100%)",
  },
  {
    id: "terracotta_rings",
    label: "Terracotta Rings",
    isDark: true,
    backgroundColor: "#7c2d12",
    backgroundImage:
      "repeating-radial-gradient(circle at 20% 20%, #9a3412 0, #9a3412 22px, #7f1d1d 22px, #7f1d1d 44px, #581c87 44px, #581c87 66px)",
  },
  {
    id: "rose_dusk",
    label: "Rose Petals",
    isDark: true,
    backgroundColor: "#831843",
    backgroundImage:
      "radial-gradient(circle at 50% 85%, #fb7185 0%, #be185d 42%, #701a75 100%)",
  },
  {
    id: "crimson_steps",
    label: "Slanted Crimson",
    isDark: true,
    backgroundColor: "#111111",
    backgroundImage:
      "linear-gradient(155deg, #09090b 0%, #450a0a 45%, #991b1b 78%, #dc2626 100%)",
  },
  {
    id: "tangerine_grid",
    label: "Tangerine Weave",
    isDark: true,
    backgroundColor: "#c2410c",
    backgroundImage:
      "repeating-linear-gradient(45deg, rgba(255,255,255,0.12) 0, rgba(255,255,255,0.12) 2px, transparent 2px, transparent 10px), repeating-linear-gradient(-45deg, rgba(0,0,0,0.12) 0, rgba(0,0,0,0.12) 2px, transparent 2px, transparent 10px), linear-gradient(180deg, #f97316, #c2410c)",
  },
  {
    id: "midnight_diagonal",
    label: "Midnight Beam",
    isDark: true,
    backgroundColor: "#020617",
    backgroundImage:
      "linear-gradient(125deg, #020617 0%, #0f172a 42%, #1d4ed8 54%, #020617 68%)",
  },
];

const SIMPLE_PATTERN_SVG_MAP: Record<"waves" | "stairs" | "terrain", string> = {
  waves:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='32' viewBox='0 0 64 32'%3E%3Cpath d='M0 16 Q16 4 32 16 T64 16' fill='none' stroke='%238896ab' stroke-opacity='0.22' stroke-width='1.5'/%3E%3C/svg%3E",
  stairs:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 40 40'%3E%3Cpath d='M0 40 L0 20 L20 20 L20 0 L40 0' fill='none' stroke='%238896ab' stroke-opacity='0.2' stroke-width='1.5'/%3E%3C/svg%3E",
  terrain:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='48' viewBox='0 0 80 48'%3E%3Cpath d='M0 44 L22 18 L40 34 L58 14 L80 44' fill='none' stroke='%238896ab' stroke-opacity='0.2' stroke-width='1.5'/%3E%3C/svg%3E",
};

export function resolveAnimatedBackgroundCss(
  animatedStyle: StoreAnimatedStyle,
  tintHex: string
): {
  backgroundColor: string;
  backgroundImage: string;
  backgroundSize: string;
  animationClass: string;
  isDark: boolean;
} {
  const isDark = computeHexLuminance(tintHex) <= 0.34;
  if (animatedStyle === "sunburst") {
    return {
      backgroundColor: tintHex,
      backgroundImage: `repeating-conic-gradient(from 0deg at 50% 35%, color-mix(in oklch, ${tintHex} 88%, #ffffff) 0deg 15deg, ${tintHex} 15deg 30deg)`,
      backgroundSize: "145% 145%",
      animationClass: "tf-anim-sunburst",
      isDark,
    };
  }
  if (animatedStyle === "tessellation") {
    return {
      backgroundColor: tintHex,
      backgroundImage: `linear-gradient(30deg, color-mix(in oklch, ${tintHex} 78%, #ffffff) 12%, transparent 12.5%, transparent 87%, color-mix(in oklch, ${tintHex} 78%, #ffffff) 87.5%, color-mix(in oklch, ${tintHex} 78%, #ffffff)), linear-gradient(150deg, color-mix(in oklch, ${tintHex} 78%, #ffffff) 12%, transparent 12.5%, transparent 87%, color-mix(in oklch, ${tintHex} 78%, #ffffff) 87.5%, color-mix(in oklch, ${tintHex} 78%, #ffffff)), linear-gradient(60deg, color-mix(in oklch, ${tintHex} 84%, #000000) 25%, transparent 25.5%, transparent 75%, color-mix(in oklch, ${tintHex} 84%, #000000) 75%, color-mix(in oklch, ${tintHex} 84%, #000000))`,
      backgroundSize: "48px 84px",
      animationClass: "tf-anim-tessellation",
      isDark,
    };
  }
  if (animatedStyle === "diamonds") {
    return {
      backgroundColor: tintHex,
      backgroundImage: `radial-gradient(circle at 25% 25%, color-mix(in oklch, ${tintHex} 70%, #ffffff) 2px, transparent 2.5px), radial-gradient(circle at 75% 75%, color-mix(in oklch, ${tintHex} 70%, #ffffff) 2px, transparent 2.5px)`,
      backgroundSize: "28px 28px",
      animationClass: "tf-anim-diamonds",
      isDark,
    };
  }
  const stripeLight = `color-mix(in oklch, ${tintHex} 84%, #ffffff)`;
  return {
    backgroundColor: tintHex,
    backgroundImage: `linear-gradient(135deg, ${stripeLight} 25%, ${tintHex} 25%, ${tintHex} 50%, ${stripeLight} 50%, ${stripeLight} 75%, ${tintHex} 75%, ${tintHex} 100%)`,
    backgroundSize: "56px 56px",
    animationClass: "tf-anim-stripes",
    isDark,
  };
}

export function resolveStorefrontSurfaceStyle(
  appearance: ResolvedThemeAppearance,
  baseVars: Record<string, string>
): { style: CSSProperties; animationClass: string } {
  const style: Record<string, string> = { ...baseVars };
  let animationClass = "";

  if (appearance.accentHex) {
    style["--store-accent"] = appearance.accentHex;
    style["--store-accent-fg"] = resolveContrastForegroundHex(appearance.accentHex);
  }

  const applyContrastFromDarkFlag = (isDark: boolean) => {
    const palette = resolveSurfaceContrastPalette(isDark);
    style["--store-ink"] = palette.ink;
    style["--store-muted"] = palette.muted;
    style["--store-card"] = palette.card;
    style["--store-border"] = palette.border;
  };

  style.backgroundColor = "var(--store-bg)";

  if (appearance.bgMode === "solid") {
    if (appearance.bgColorHex) {
      style["--store-bg"] = appearance.bgColorHex;
      style.backgroundColor = appearance.bgColorHex;
      applyContrastFromDarkFlag(computeHexLuminance(appearance.bgColorHex) <= 0.34);
    }
  } else if (appearance.bgMode === "gradient") {
    const start = appearance.gradientStartHex;
    const end = appearance.gradientEndHex;
    const avgLuminance = (computeHexLuminance(start) + computeHexLuminance(end)) / 2;
    style.backgroundImage = `linear-gradient(${appearance.gradientAngle}deg, ${start} 0%, ${end} 100%)`;
    applyContrastFromDarkFlag(avgLuminance <= 0.34);
  } else if (appearance.bgMode === "mesh") {
    style.backgroundImage = [
      "radial-gradient(at 15% 10%, color-mix(in oklch, var(--store-accent) 22%, transparent) 0px, transparent 52%)",
      "radial-gradient(at 88% 18%, color-mix(in oklch, var(--store-ink) 10%, transparent) 0px, transparent 48%)",
      "radial-gradient(at 50% 90%, color-mix(in oklch, var(--store-accent) 14%, transparent) 0px, transparent 55%)",
    ].join(", ");
  } else if (appearance.bgMode === "animated") {
    const tint = appearance.animatedColorHex ?? appearance.accentHex ?? "#262930";
    const anim = resolveAnimatedBackgroundCss(appearance.animatedStyle, tint);
    style.backgroundColor = anim.backgroundColor;
    style.backgroundImage = anim.backgroundImage;
    style.backgroundSize = anim.backgroundSize;
    animationClass = anim.animationClass;
    applyContrastFromDarkFlag(anim.isDark);
  } else if (appearance.bgMode === "pattern") {
    const artistic = ARTISTIC_PATTERN_SWATCHES.find((p) => p.id === appearance.patternId);
    if (artistic) {
      style.backgroundColor = artistic.backgroundColor;
      style.backgroundImage = artistic.backgroundImage;
      if (artistic.backgroundSize) style.backgroundSize = artistic.backgroundSize;
      applyContrastFromDarkFlag(artistic.isDark);
    } else if (appearance.patternId === "grid") {
      style.backgroundImage =
        "linear-gradient(to right, color-mix(in oklch, var(--store-border) 55%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklch, var(--store-border) 55%, transparent) 1px, transparent 1px)";
      style.backgroundSize = "24px 24px";
    } else if (appearance.patternId === "diagonal") {
      style.backgroundImage =
        "repeating-linear-gradient(135deg, color-mix(in oklch, var(--store-border) 48%, transparent) 0, color-mix(in oklch, var(--store-border) 48%, transparent) 1px, transparent 1px, transparent 14px)";
    } else if (
      appearance.patternId === "waves" ||
      appearance.patternId === "stairs" ||
      appearance.patternId === "terrain"
    ) {
      style.backgroundImage = `url("${SIMPLE_PATTERN_SVG_MAP[appearance.patternId]}")`;
      style.backgroundRepeat = "repeat";
    } else {
      style.backgroundImage =
        "radial-gradient(color-mix(in oklch, var(--store-border) 88%, transparent) 1.35px, transparent 1.35px)";
      style.backgroundSize = "18px 18px";
    }
  } else if (appearance.bgMode === "image" && appearance.bgImageUrl) {
    const scrimAlpha = (appearance.bgScrimPct / 100).toFixed(2);
    style.backgroundImage = `linear-gradient(rgba(15, 23, 42, ${scrimAlpha}), rgba(15, 23, 42, ${scrimAlpha})), url("${encodeURI(appearance.bgImageUrl)}")`;
    style.backgroundSize = "cover";
    style.backgroundPosition = "center";
    if (appearance.bgScrimPct >= 35) {
      applyContrastFromDarkFlag(true);
    }
  }

  return { style: style as CSSProperties, animationClass };
}

export function resolveStorefrontVisualClasses(
  themeConfig: Partial<WorkspaceThemeConfig> | undefined,
  baseVars: Record<string, string>
): StorefrontVisualClasses {
  const appearance = resolveThemeAppearance(themeConfig);
  const surface = resolveStorefrontSurfaceStyle(appearance, baseVars);
  const fontSpec = FONT_PAIR_SPECS[appearance.fontPair] ?? FONT_PAIR_SPECS.jakarta;

  const surfaceStyleWithFont: CSSProperties = {
    ...surface.style,
    fontFamily: fontSpec.bodyFamily,
  };
  const headingFontStyle: CSSProperties = {
    fontFamily: fontSpec.headingFamily,
  };

  const fontClass = appearance.fontPair === "mono" ? "tracking-tight" : "";
  const headingFontClass = fontSpec.weightClass;

  const radiusTokens =
    appearance.buttonShape === "sharp"
      ? { card: "rounded-lg", after: "after:rounded-lg", cta: "rounded-md" }
      : appearance.buttonShape === "pill"
        ? { card: "rounded-3xl", after: "after:rounded-3xl", cta: "rounded-full" }
        : { card: "rounded-2xl", after: "after:rounded-2xl", cta: "rounded-xl" };

  let cardSurface = "border border-[var(--store-border)] bg-[var(--store-card)]";
  if (appearance.cardStyle === "outline") {
    cardSurface = "border-2 border-[var(--store-border)] bg-[var(--store-bg)]/88";
  } else if (appearance.cardStyle === "soft_shadow") {
    cardSurface =
      "border border-[var(--store-border)] bg-[var(--store-card)] shadow-[0_10px_28px_-10px_color-mix(in_oklch,var(--store-ink)_16%,transparent)]";
  } else if (appearance.cardStyle === "hard_shadow") {
    cardSurface =
      "border-2 border-[var(--store-ink)]/80 bg-[var(--store-card)] shadow-[4px_4px_0_0_var(--store-border)]";
  } else if (appearance.cardStyle === "glass") {
    cardSurface =
      "border border-[var(--store-border)]/80 bg-[var(--store-card)]/75 backdrop-blur-md shadow-xs";
  }

  const baseCardInteraction = `group relative flex w-full cursor-pointer flex-col justify-between ${radiusTokens.card} ${cardSurface} text-left transition-[transform,border-color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 hover:border-[var(--store-accent)] has-[button:focus-visible]:border-[var(--store-accent)] has-[button:active]:scale-[0.985]`;

  const ctaButtonClass =
    appearance.buttonFill === "filled"
      ? `inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between bg-[var(--store-accent)] px-4 text-xs font-semibold text-[var(--store-accent-fg)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--store-accent)] after:absolute after:inset-0 after:content-[''] ${radiusTokens.cta} ${radiusTokens.after}`
      : `inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between text-xs font-semibold text-[var(--store-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--store-accent)] after:absolute after:inset-0 after:content-[''] ${radiusTokens.after}`;

  return {
    appearance,
    surfaceStyle: surfaceStyleWithFont,
    headingFontStyle,
    surfaceAnimationClass: surface.animationClass,
    fontClass,
    headingFontClass,
    cardClass: `${baseCardInteraction} min-h-[116px] p-5`,
    featuredCardClass: `${baseCardInteraction} min-h-[140px] p-6 sm:col-span-2`,
    buttonRadiusClass: radiusTokens.after,
    pillRadiusClass: radiusTokens.cta,
    ctaButtonClass,
  };
}
