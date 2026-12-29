"use client";

import {
  CheckCircle2,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Waves,
} from "lucide-react";
import { useState } from "react";
import {
  ARTISTIC_PATTERN_SWATCHES,
  FONT_PAIR_SPECS,
  resolveAnimatedBackgroundCss,
} from "@/components/storefront/storefront-visuals";
import {
  resolveContrastForegroundHex,
  resolveThemeAppearance,
  sanitizeOptionalHexColor,
  type StoreAnimatedStyle,
  type StoreBgMode,
  type StoreButtonFill,
  type StoreButtonShape,
  type StoreCardStyle,
  type StoreFontPair,
  type StoreHeaderStyle,
  type StorePatternId,
  type StoreSocialStyle,
  type WorkspaceThemeConfig,
} from "@/modules/storefront/settings";
import type { StoreLayoutMode, StorePresetId } from "@/modules/storefront/themes";
import { ProColorPicker } from "./ProColorPicker";

export const PRESET_OPTIONS: ReadonlyArray<{
  id: StorePresetId;
  label: string;
  vibe: string;
  swatchBg: string;
  swatchAccent: string;
  accentHex: string;
}> = [
  {
    id: "studio_paper",
    label: "Studio Paper",
    vibe: "Clean cobalt & bright white",
    swatchBg: "bg-[#fafbfd]",
    swatchAccent: "bg-[#2f45ff]",
    accentHex: "#2F45FF",
  },
  {
    id: "minimal_mono",
    label: "Minimal Mono",
    vibe: "Editorial black & paper",
    swatchBg: "bg-white",
    swatchAccent: "bg-[#141418]",
    accentHex: "#141418",
  },
  {
    id: "sandstone_warm",
    label: "Sandstone Warm",
    vibe: "Warm cream & studio ink",
    swatchBg: "bg-[#fbf5ee]",
    swatchAccent: "bg-[#2f45ff]",
    accentHex: "#2F45FF",
  },
  {
    id: "midnight_slate",
    label: "Midnight Slate",
    vibe: "High-contrast dark mode",
    swatchBg: "bg-[#1f2024]",
    swatchAccent: "bg-[#5b6dff]",
    accentHex: "#5B6DFF",
  },
];

export type ThemeUpdatePatch = {
  preset?: StorePresetId;
  layout?: StoreLayoutMode;
  bgMode?: StoreBgMode;
  patternId?: StorePatternId;
  buttonShape?: StoreButtonShape;
  buttonFill?: StoreButtonFill;
  cardStyle?: StoreCardStyle;
  fontPair?: StoreFontPair;
  headerStyle?: StoreHeaderStyle;
  socialStyle?: StoreSocialStyle;
  accentHex?: string | null;
  bannerColorHex?: string | null;
  bgColorHex?: string | null;
  gradientStartHex?: string | null;
  gradientEndHex?: string | null;
  gradientAngle?: number;
  animatedStyle?: StoreAnimatedStyle;
  animatedColorHex?: string | null;
  bgImageUrl?: string | null;
  bgScrimPct?: number;
};

interface CuratedStudioBundle {
  id: string;
  label: string;
  vibe: string;
  miniBg: string;
  miniCard: string;
  miniAccent: string;
  patch: ThemeUpdatePatch;
}

const CURATED_BUNDLES: ReadonlyArray<CuratedStudioBundle> = [
  {
    id: "studio_paper_clean",
    label: "Studio Paper",
    vibe: "Crisp & universal",
    miniBg: "#FAFBFD",
    miniCard: "#FFFFFF",
    miniAccent: "#2F45FF",
    patch: {
      preset: "studio_paper",
      bgMode: "solid",
      cardStyle: "filled",
      buttonShape: "rounded",
      buttonFill: "outline",
      fontPair: "jakarta",
      headerStyle: "classic",
      accentHex: null,
      bannerColorHex: null,
    },
  },
  {
    id: "sandstone_editorial",
    label: "Sandstone Warm",
    vibe: "Calm editorial serif",
    miniBg: "#FBF5EE",
    miniCard: "#FFFDF9",
    miniAccent: "#2F45FF",
    patch: {
      preset: "sandstone_warm",
      bgMode: "gradient",
      cardStyle: "soft_shadow",
      buttonShape: "rounded",
      buttonFill: "outline",
      fontPair: "serif",
      headerStyle: "classic",
      accentHex: null,
    },
  },
  {
    id: "midnight_aurora",
    label: "Glass Aurora",
    vibe: "Dark mesh & frosted cards",
    miniBg: "#1F2024",
    miniCard: "#2A2C33",
    miniAccent: "#5B6DFF",
    patch: {
      preset: "midnight_slate",
      bgMode: "mesh",
      cardStyle: "glass",
      buttonShape: "pill",
      buttonFill: "filled",
      fontPair: "jakarta",
      headerStyle: "banner",
      accentHex: "#5B6DFF",
      bannerColorHex: "#1E293B",
    },
  },
  {
    id: "creator_sage",
    label: "Creator Sage",
    vibe: "Organic calm + dots",
    miniBg: "#FAFBFD",
    miniCard: "#FFFFFF",
    miniAccent: "#15803D",
    patch: {
      preset: "studio_paper",
      bgMode: "pattern",
      patternId: "dots",
      cardStyle: "soft_shadow",
      buttonShape: "pill",
      buttonFill: "filled",
      fontPair: "serif",
      headerStyle: "banner",
      accentHex: "#15803D",
      bannerColorHex: "#14532D",
    },
  },
  {
    id: "terracotta_coach",
    label: "Warm Clay",
    vibe: "Coaching & wellness",
    miniBg: "#FBF5EE",
    miniCard: "#FFFFFF",
    miniAccent: "#B45309",
    patch: {
      preset: "sandstone_warm",
      bgMode: "gradient",
      cardStyle: "filled",
      buttonShape: "rounded",
      buttonFill: "filled",
      fontPair: "jakarta",
      headerStyle: "split",
      accentHex: "#B45309",
    },
  },
  {
    id: "neo_brutal_pop",
    label: "Neo-Brutal Pop",
    vibe: "Bold & structured",
    miniBg: "#FFFFFF",
    miniCard: "#FFFFFF",
    miniAccent: "#001389",
    patch: {
      preset: "minimal_mono",
      bgMode: "pattern",
      patternId: "grid",
      cardStyle: "hard_shadow",
      buttonShape: "sharp",
      buttonFill: "filled",
      fontPair: "mono",
      headerStyle: "classic",
      accentHex: "#001389",
    },
  },
  {
    id: "midnight_slate_pro",
    label: "Midnight Slate",
    vibe: "Dark & high contrast",
    miniBg: "#1F2024",
    miniCard: "#26282E",
    miniAccent: "#5B6DFF",
    patch: {
      preset: "midnight_slate",
      bgMode: "solid",
      cardStyle: "outline",
      buttonShape: "rounded",
      buttonFill: "outline",
      fontPair: "jakarta",
      headerStyle: "classic",
      accentHex: null,
    },
  },
  {
    id: "minimal_mono_pro",
    label: "Minimal Mono",
    vibe: "Clean black & ink",
    miniBg: "#FFFFFF",
    miniCard: "#F8FAFC",
    miniAccent: "#141418",
    patch: {
      preset: "minimal_mono",
      bgMode: "solid",
      cardStyle: "outline",
      buttonShape: "sharp",
      buttonFill: "outline",
      fontPair: "jakarta",
      headerStyle: "split",
      accentHex: null,
    },
  },
];

const QUICK_ACCENT_SWATCHES = [
  { hex: "#2F45FF", name: "Studio Cobalt" },
  { hex: "#001389", name: "TapFlow Navy" },
  { hex: "#15803D", name: "Forest Green" },
  { hex: "#B45309", name: "Warm Amber" },
  { hex: "#BE123C", name: "Creator Rose" },
  { hex: "#141418", name: "Carbon Ink" },
] as const;

const BG_MODE_TABS: ReadonlyArray<{
  id: StoreBgMode;
  label: string;
  icon: typeof Square;
}> = [
  { id: "solid", label: "Solid", icon: Square },
  { id: "gradient", label: "Gradient", icon: SlidersHorizontal },
  { id: "pattern", label: "Pattern", icon: Grid2x2 },
  { id: "animated", label: "Animated", icon: Waves },
  { id: "image", label: "Image", icon: ImageIcon },
  { id: "mesh", label: "Aurora", icon: Sparkles },
];

const CURATED_GRADIENTS: ReadonlyArray<{ label: string; start: string; end: string; angle: number }> = [
  { label: "Graphite", start: "#3D444B", end: "#000000", angle: 180 },
  { label: "Cobalt Mist", start: "#E0EAFF", end: "#F8FAFC", angle: 165 },
  { label: "Warm Peach", start: "#FDE68A", end: "#FCA5A5", angle: 135 },
  { label: "Midnight Indigo", start: "#0F172A", end: "#1E1B4B", angle: 150 },
];

const ANIMATED_CARDS: ReadonlyArray<{ id: StoreAnimatedStyle; label: string }> = [
  { id: "sunburst", label: "Sunburst" },
  { id: "tessellation", label: "Tessellate" },
  { id: "stripes", label: "Stripes" },
  { id: "diamonds", label: "Diamonds" },
];

const SIMPLE_PATTERNS: ReadonlyArray<{ id: StorePatternId; label: string }> = [
  { id: "dots", label: "Minimal Dots" },
  { id: "grid", label: "Fine Grid" },
  { id: "diagonal", label: "Hairline" },
  { id: "waves", label: "Waves" },
];

const HEADER_OPTIONS: ReadonlyArray<{ id: StoreHeaderStyle; label: string; desc: string }> = [
  { id: "classic", label: "Classic Centered", desc: "Avatar & bio centered" },
  { id: "banner", label: "Cover Banner", desc: "Color strip + overlap" },
  { id: "split", label: "Split Minimal", desc: "Avatar beside bio" },
];

const CARD_STYLE_OPTIONS: ReadonlyArray<{
  id: StoreCardStyle;
  label: string;
  desc: string;
  previewClass: string;
}> = [
  { id: "filled", label: "Filled", desc: "Elevated clean card", previewClass: "border border-border bg-background" },
  { id: "outline", label: "Crisp Outline", desc: "Border-first minimalist", previewClass: "border-2 border-foreground/40 bg-transparent" },
  { id: "soft_shadow", label: "Soft Shadow", desc: "Airy card elevation", previewClass: "border border-border bg-background shadow-md" },
  { id: "hard_shadow", label: "Hard Shadow", desc: "Bold creator pop", previewClass: "border-2 border-foreground bg-background shadow-[3px_3px_0_0_currentColor]" },
  { id: "glass", label: "Frosted Glass", desc: "Translucent blur", previewClass: "border border-foreground/20 bg-background/60 backdrop-blur-xs" },
];

const BUTTON_SHAPE_OPTIONS: ReadonlyArray<{ id: StoreButtonShape; label: string; radiusClass: string }> = [
  { id: "sharp", label: "Sharp", radiusClass: "rounded-md" },
  { id: "rounded", label: "Rounded", radiusClass: "rounded-xl" },
  { id: "pill", label: "Pill", radiusClass: "rounded-full" },
];

const FONT_PAIR_OPTIONS: ReadonlyArray<{
  id: StoreFontPair;
  label: string;
  desc: string;
}> = [
  { id: "jakarta", label: "Modern Sans", desc: "Plus Jakarta Sans" },
  { id: "poppins", label: "Poppins", desc: "Geometric & friendly" },
  { id: "dm_sans", label: "DM Sans", desc: "Crisp studio clarity" },
  { id: "space_grotesk", label: "Space Grotesk", desc: "Modern tech display" },
  { id: "oswald", label: "Oswald", desc: "Bold condensed titles" },
  { id: "serif", label: "Editorial Serif", desc: "Instrument Serif" },
  { id: "lora", label: "Lora", desc: "Warm literary serif" },
  { id: "playfair", label: "Playfair Display", desc: "High-contrast luxury" },
  { id: "roboto_slab", label: "Roboto Slab", desc: "Structured slab serif" },
  { id: "mono", label: "Creator Tech", desc: "JetBrains Mono" },
  { id: "kalam", label: "Kalam", desc: "Casual creator marker" },
  { id: "patrick_hand", label: "Patrick Hand", desc: "Friendly handwritten" },
];

type AppearanceSubTab = "themes" | "header" | "background" | "cards_type";

const APPEARANCE_SUBTABS: ReadonlyArray<{ id: AppearanceSubTab; label: string }> = [
  { id: "themes", label: "Themes" },
  { id: "header", label: "Header" },
  { id: "background", label: "Background" },
  { id: "cards_type", label: "Cards & Type" },
];

const TILE_TRANSITION =
  "transition-[transform,border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98]";

interface StoreAppearanceTabProps {
  themeConfig: WorkspaceThemeConfig;
  canEdit: boolean;
  canUndo: boolean;
  busyAction: string | null;
  onThemeUpdate: (patch: ThemeUpdatePatch) => void;
  onUndoTheme: () => void;
  onResetTheme: () => void;
}

export function StoreAppearanceTab({
  themeConfig,
  canEdit,
  canUndo,
  busyAction,
  onThemeUpdate,
  onUndoTheme,
  onResetTheme,
}: StoreAppearanceTabProps) {
  const appearance = resolveThemeAppearance(themeConfig);
  const currentAccent =
    appearance.accentHex ??
    PRESET_OPTIONS.find((p) => p.id === themeConfig.preset)?.accentHex ??
    "#2F45FF";
  const computedAccentFg = resolveContrastForegroundHex(currentAccent);

  const [subTab, setSubTab] = useState<AppearanceSubTab>("themes");
  const [hexInput, setHexInput] = useState(currentAccent);
  const [bannerHexInput, setBannerHexInput] = useState(appearance.bannerColorHex ?? currentAccent);
  const [bgImageInput, setBgImageInput] = useState(appearance.bgImageUrl ?? "");
  const [bgImageError, setBgImageError] = useState<string | null>(null);

  const isLocked = !canEdit || busyAction === "generate";

  function applyCustomAccent(raw: string) {
    setHexInput(raw);
    const valid = sanitizeOptionalHexColor(raw);
    if (valid) {
      onThemeUpdate({ accentHex: valid });
    }
  }

  function applyBannerHex(raw: string) {
    setBannerHexInput(raw);
    const valid = sanitizeOptionalHexColor(raw);
    if (valid) {
      onThemeUpdate({ bannerColorHex: valid });
    }
  }

  function applyBackgroundImage() {
    const trimmed = bgImageInput.trim();
    if (!trimmed) {
      setBgImageError(null);
      onThemeUpdate({ bgImageUrl: null, bgMode: "solid" });
      return;
    }
    if (!trimmed.startsWith("https://")) {
      setBgImageError("Background image URL must start with https://");
      return;
    }
    setBgImageError(null);
    onThemeUpdate({ bgImageUrl: trimmed, bgMode: "image" });
  }

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-border bg-background p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Appearance sections">
            {APPEARANCE_SUBTABS.map((item) => {
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSubTab(item.id)}
                  className={
                    active
                      ? `min-h-[40px] rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs ${TILE_TRANSITION}`
                      : `min-h-[40px] rounded-full border border-border bg-surface-subtle px-4 text-xs font-medium text-muted-foreground hover:bg-background hover:text-foreground ${TILE_TRANSITION}`
                  }
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && canUndo ? (
              <button
                type="button"
                disabled={isLocked}
                onClick={onUndoTheme}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-semibold text-foreground hover:bg-background disabled:opacity-60 ${TILE_TRANSITION}`}
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Undo</span>
              </button>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                disabled={isLocked}
                onClick={onResetTheme}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60 ${TILE_TRANSITION}`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {subTab === "themes" ? (
        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>1-Click Designer Themes</span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Pick a full aesthetic preset below — updates live instantaneously with WCAG AA contrast.
            </p>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CURATED_BUNDLES.map((bundle) => {
              const isSelected =
                themeConfig.preset === bundle.patch.preset &&
                appearance.bgMode === (bundle.patch.bgMode ?? "solid") &&
                appearance.cardStyle === (bundle.patch.cardStyle ?? "filled") &&
                appearance.headerStyle === (bundle.patch.headerStyle ?? "classic");

              return (
                <button
                  key={bundle.id}
                  type="button"
                  disabled={isLocked}
                  aria-pressed={isSelected}
                  onClick={() => {
                    onThemeUpdate(bundle.patch);
                    if (bundle.patch.accentHex) setHexInput(bundle.patch.accentHex);
                    if (bundle.patch.bannerColorHex) setBannerHexInput(bundle.patch.bannerColorHex);
                  }}
                  className={
                    isSelected
                      ? `flex flex-col rounded-2xl border-2 border-primary bg-surface-subtle p-2.5 text-left ${TILE_TRANSITION}`
                      : `flex flex-col rounded-2xl border border-border bg-background p-2.5 text-left hover:border-primary/60 hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                  }
                >
                  <div
                    style={{ backgroundColor: bundle.miniBg }}
                    className="flex h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-black/10 p-2"
                  >
                    <div
                      style={{ backgroundColor: bundle.miniAccent }}
                      className="h-3 w-3 rounded-full"
                    />
                    <div
                      style={{ backgroundColor: bundle.miniCard, borderColor: bundle.miniAccent }}
                      className="h-4 w-4/5 rounded-md border"
                    />
                    <div
                      style={{ backgroundColor: bundle.miniAccent }}
                      className="h-2.5 w-3/5 rounded-full opacity-90"
                    />
                  </div>
                  <span className="mt-2 text-xs font-semibold text-foreground">{bundle.label}</span>
                  <span className="text-[11px] text-muted-foreground">{bundle.vibe}</span>
                </button>
              );
            })}
          </div>

          <fieldset className="mt-5 border-t border-border pt-4">
            <legend className="text-xs font-semibold text-foreground">Base color palette</legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
              {PRESET_OPTIONS.map((preset) => {
                const selected = themeConfig.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isLocked}
                    aria-pressed={selected}
                    onClick={() => onThemeUpdate({ preset: preset.id })}
                    className={
                      selected
                        ? `flex min-h-[52px] items-center justify-between rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2 text-left ${TILE_TRANSITION}`
                        : `flex min-h-[52px] items-center justify-between rounded-2xl border border-border bg-background px-3.5 py-2 text-left hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                    }
                  >
                    <div>
                      <p className="text-xs font-semibold text-foreground">{preset.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{preset.vibe}</p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className={`h-4 w-4 rounded-full border border-border ${preset.swatchBg}`} />
                      <span className={`h-4 w-4 rounded-full ${preset.swatchAccent}`} />
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="mt-4 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-foreground">
                Custom brand accent color
              </legend>
              <span
                style={{ backgroundColor: currentAccent, color: computedAccentFg }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
              >
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span>Auto-Contrast Safe</span>
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
              <input
                type="color"
                aria-label="Pick custom brand accent color"
                disabled={isLocked}
                value={currentAccent}
                onChange={(e) => applyCustomAccent(e.target.value.toUpperCase())}
                className="h-10 w-12 cursor-pointer rounded-xl border border-border bg-background p-1 disabled:opacity-60"
              />
              <input
                type="text"
                aria-label="Custom brand accent hex code"
                disabled={isLocked}
                value={hexInput}
                onChange={(e) => applyCustomAccent(e.target.value)}
                placeholder="#2F45FF"
                className="min-h-[42px] w-28 rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase text-foreground"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_ACCENT_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.hex}
                    type="button"
                    disabled={isLocked}
                    aria-label={`Use ${swatch.name} accent`}
                    onClick={() => applyCustomAccent(swatch.hex)}
                    style={{ backgroundColor: swatch.hex }}
                    className={`h-7 w-7 rounded-full border border-black/15 hover:scale-110 ${TILE_TRANSITION}`}
                  />
                ))}
              </div>
            </div>
          </fieldset>
        </section>
      ) : null}

      {subTab === "header" ? (
        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-foreground">Header &amp; Socials</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Choose how your profile avatar, bio, and social links appear at the top of your page.
            </p>
          </div>

          <fieldset className="border-0 p-0">
            <legend className="text-xs font-semibold text-foreground">Header profile layout</legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
              {HEADER_OPTIONS.map((hdr) => {
                const active = appearance.headerStyle === hdr.id;
                return (
                  <button
                    key={hdr.id}
                    type="button"
                    disabled={isLocked}
                    aria-pressed={active}
                    onClick={() => onThemeUpdate({ headerStyle: hdr.id })}
                    className={
                      active
                        ? `flex flex-col items-start rounded-2xl border-2 border-primary bg-surface-subtle p-3 text-left ${TILE_TRANSITION}`
                        : `flex flex-col items-start rounded-2xl border border-border bg-background p-3 text-left hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                    }
                  >
                    <div className="mb-2 flex h-10 w-full items-center justify-center rounded-lg border border-border bg-background p-1.5">
                      {hdr.id === "banner" ? (
                        <div className="relative h-full w-full overflow-hidden rounded-sm">
                          <div className="h-4 w-full bg-primary/80" />
                          <div className="mx-auto -mt-2 h-3.5 w-3.5 rounded-full border-2 border-background bg-foreground" />
                        </div>
                      ) : hdr.id === "split" ? (
                        <div className="flex w-full items-center gap-2 px-1">
                          <div className="h-4 w-4 shrink-0 rounded-full bg-primary/80" />
                          <div className="h-2 flex-1 rounded-full bg-foreground/25" />
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-1">
                          <div className="h-3.5 w-3.5 rounded-full bg-primary/80" />
                          <div className="h-1.5 w-10 rounded-full bg-foreground/25" />
                        </div>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-foreground">{hdr.label}</span>
                    <span className="text-[11px] text-muted-foreground">{hdr.desc}</span>
                  </button>
                );
              })}
            </div>

            {appearance.headerStyle === "banner" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2.5 rounded-2xl border border-border bg-surface-subtle p-3">
                <span className="text-xs font-medium text-foreground">Banner color:</span>
                <input
                  type="color"
                  aria-label="Pick header banner color"
                  disabled={isLocked}
                  value={bannerHexInput}
                  onChange={(e) => applyBannerHex(e.target.value.toUpperCase())}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-border bg-background p-0.5"
                />
                <input
                  type="text"
                  aria-label="Header banner hex code"
                  disabled={isLocked}
                  value={bannerHexInput}
                  onChange={(e) => applyBannerHex(e.target.value)}
                  className="min-h-[38px] w-24 rounded-lg border border-border bg-background px-2.5 font-mono text-xs uppercase text-foreground"
                />
              </div>
            ) : null}
          </fieldset>

          <fieldset className="border-t border-border pt-4">
            <legend className="text-xs font-semibold text-foreground">Social icon colors</legend>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isLocked}
                aria-pressed={appearance.socialStyle === "themed"}
                onClick={() => onThemeUpdate({ socialStyle: "themed" })}
                className={
                  appearance.socialStyle === "themed"
                    ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                    : `min-h-[44px] rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground ${TILE_TRANSITION}`
                }
              >
                Match Theme
              </button>
              <button
                type="button"
                disabled={isLocked}
                aria-pressed={appearance.socialStyle === "original"}
                onClick={() => onThemeUpdate({ socialStyle: "original" })}
                className={
                  appearance.socialStyle === "original"
                    ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                    : `min-h-[44px] rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground ${TILE_TRANSITION}`
                }
              >
                Original Brand
              </button>
            </div>
          </fieldset>
        </section>
      ) : null}

      {subTab === "background" ? (
        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Background Studio</span>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a solid color, custom gradient, full-color pattern orb, animated motion, or photo backdrop.
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Background surface modes"
            className="flex flex-wrap items-center gap-1.5"
          >
            {BG_MODE_TABS.map((mode) => {
              const Icon = mode.icon;
              const active = appearance.bgMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  disabled={isLocked}
                  aria-pressed={active}
                  onClick={() => onThemeUpdate({ bgMode: mode.id })}
                  className={
                    active
                      ? `inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-surface-subtle border-2 border-primary px-4 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                      : `inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60 ${TILE_TRANSITION}`
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>

          {appearance.bgMode === "solid" ? (
            <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">Solid Surface Color</span>
                {appearance.bgColorHex ? (
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => onThemeUpdate({ bgColorHex: null })}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Use theme default
                  </button>
                ) : null}
              </div>
              <ProColorPicker
                label="Solid background color"
                value={appearance.bgColorHex ?? "#FAFBFD"}
                disabled={isLocked}
                quickSwatches={["#FAFBFD", "#FFFFFF", "#FBF5EE", "#1F2024", "#0F172A", "#001389"]}
                onChange={(hex) => onThemeUpdate({ bgMode: "solid", bgColorHex: hex })}
              />
            </div>
          ) : null}

          {appearance.bgMode === "gradient" ? (
            <div className="space-y-4 rounded-2xl border border-border bg-surface-subtle p-4">
              <div
                style={{
                  backgroundImage: `linear-gradient(${appearance.gradientAngle}deg, ${appearance.gradientStartHex} 0%, ${appearance.gradientEndHex} 100%)`,
                }}
                className="h-24 w-full rounded-2xl border border-border shadow-inner"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2">
                  <span className="font-mono text-xs text-muted-foreground">Color 1</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Gradient start hex"
                      disabled={isLocked}
                      value={appearance.gradientStartHex}
                      onChange={(e) => {
                        const clean = sanitizeOptionalHexColor(e.target.value);
                        if (clean) onThemeUpdate({ gradientStartHex: clean });
                      }}
                      className="w-20 bg-transparent text-right font-mono text-xs uppercase text-foreground focus:outline-none"
                    />
                    <input
                      type="color"
                      aria-label="Pick gradient start color"
                      disabled={isLocked}
                      value={appearance.gradientStartHex}
                      onChange={(e) =>
                        onThemeUpdate({ gradientStartHex: e.target.value.toUpperCase() })
                      }
                      className="h-7 w-7 cursor-pointer rounded-lg border border-border bg-transparent p-0"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2">
                  <span className="font-mono text-xs text-muted-foreground">Color 2</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Gradient end hex"
                      disabled={isLocked}
                      value={appearance.gradientEndHex}
                      onChange={(e) => {
                        const clean = sanitizeOptionalHexColor(e.target.value);
                        if (clean) onThemeUpdate({ gradientEndHex: clean });
                      }}
                      className="w-20 bg-transparent text-right font-mono text-xs uppercase text-foreground focus:outline-none"
                    />
                    <input
                      type="color"
                      aria-label="Pick gradient end color"
                      disabled={isLocked}
                      value={appearance.gradientEndHex}
                      onChange={(e) =>
                        onThemeUpdate({ gradientEndHex: e.target.value.toUpperCase() })
                      }
                      className="h-7 w-7 cursor-pointer rounded-lg border border-border bg-transparent p-0"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-3.5 py-2.5">
                <label htmlFor="gradient-angle-slider" className="text-xs font-medium text-foreground">
                  Angle
                </label>
                <input
                  id="gradient-angle-slider"
                  type="range"
                  min={0}
                  max={360}
                  step={5}
                  disabled={isLocked}
                  value={appearance.gradientAngle}
                  onChange={(e) => onThemeUpdate({ gradientAngle: Number(e.target.value) })}
                  className="flex-1 accent-primary"
                />
                <span className="w-14 text-right font-mono text-xs text-muted-foreground">
                  {appearance.gradientAngle} deg
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">Quick pairs:</span>
                {CURATED_GRADIENTS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    disabled={isLocked}
                    onClick={() =>
                      onThemeUpdate({
                        bgMode: "gradient",
                        gradientStartHex: g.start,
                        gradientEndHex: g.end,
                        gradientAngle: g.angle,
                      })
                    }
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[11px] font-medium text-foreground hover:border-primary ${TILE_TRANSITION}`}
                  >
                    <span
                      style={{
                        backgroundImage: `linear-gradient(${g.angle}deg, ${g.start}, ${g.end})`,
                      }}
                      className="h-3.5 w-3.5 rounded-full border border-black/15"
                    />
                    <span>{g.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {appearance.bgMode === "pattern" ? (
            <div className="space-y-4 rounded-2xl border border-border bg-surface-subtle p-4">
              <div>
                <p className="text-xs font-semibold text-foreground">Artistic Pattern Orbs</p>
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {ARTISTIC_PATTERN_SWATCHES.map((pat) => {
                    const active = appearance.patternId === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        disabled={isLocked}
                        aria-label={pat.label}
                        aria-pressed={active}
                        onClick={() => onThemeUpdate({ bgMode: "pattern", patternId: pat.id })}
                        className={`flex flex-col items-center gap-1.5 rounded-2xl p-1.5 ${
                          active ? "bg-background ring-2 ring-primary" : "hover:bg-background/60"
                        } ${TILE_TRANSITION}`}
                      >
                        <span
                          style={{
                            backgroundColor: pat.backgroundColor,
                            backgroundImage: pat.backgroundImage,
                            backgroundSize: pat.backgroundSize ?? "cover",
                          }}
                          className="h-14 w-14 rounded-full border border-black/15 shadow-xs"
                        />
                        <span className="text-center text-[10px] font-medium leading-tight text-muted-foreground">
                          {pat.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-border pt-3">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Minimal neutral textures:
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SIMPLE_PATTERNS.map((pat) => {
                    const active = appearance.patternId === pat.id;
                    return (
                      <button
                        key={pat.id}
                        type="button"
                        disabled={isLocked}
                        aria-pressed={active}
                        onClick={() => onThemeUpdate({ bgMode: "pattern", patternId: pat.id })}
                        className={
                          active
                            ? `min-h-[36px] rounded-full border-2 border-primary bg-background px-3.5 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                            : `min-h-[36px] rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground ${TILE_TRANSITION}`
                        }
                      >
                        {pat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {appearance.bgMode === "animated" ? (
            <div className="space-y-4 rounded-2xl border border-border bg-surface-subtle p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {ANIMATED_CARDS.map((card) => {
                  const active = appearance.animatedStyle === card.id;
                  const animPreview = resolveAnimatedBackgroundCss(
                    card.id,
                    appearance.animatedColorHex ?? "#262930"
                  );
                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={isLocked}
                      aria-pressed={active}
                      onClick={() =>
                        onThemeUpdate({ bgMode: "animated", animatedStyle: card.id })
                      }
                      className={`flex flex-col items-center gap-1.5 rounded-2xl border p-1.5 ${
                        active
                          ? "border-2 border-primary bg-background"
                          : "border-border bg-background/70 hover:border-primary/60"
                      } ${TILE_TRANSITION}`}
                    >
                      <span
                        style={{
                          backgroundColor: animPreview.backgroundColor,
                          backgroundImage: animPreview.backgroundImage,
                          backgroundSize: animPreview.backgroundSize,
                        }}
                        className={`h-24 w-full rounded-xl border border-black/10 ${animPreview.animationClass}`}
                      />
                      <span className="text-[11px] font-semibold text-foreground">{card.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-border pt-3">
                <p className="mb-2 text-xs font-semibold text-foreground">Motion Base Color</p>
                <ProColorPicker
                  label="Animated background tint"
                  value={appearance.animatedColorHex ?? "#262930"}
                  disabled={isLocked}
                  quickSwatches={["#262930", "#001389", "#7C2D12", "#4C1D95", "#064E3B", "#FDE047"]}
                  onChange={(hex) =>
                    onThemeUpdate({ bgMode: "animated", animatedColorHex: hex })
                  }
                />
              </div>
            </div>
          ) : null}

          {appearance.bgMode === "image" ? (
            <div className="space-y-4 rounded-2xl border border-border bg-surface-subtle p-4">
              <div
                style={
                  appearance.bgImageUrl
                    ? {
                        backgroundImage: `linear-gradient(rgba(15,23,42,${(appearance.bgScrimPct / 100).toFixed(2)}), rgba(15,23,42,${(appearance.bgScrimPct / 100).toFixed(2)})), url("${encodeURI(appearance.bgImageUrl)}")`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }
                    : { backgroundColor: "#001389" }
                }
                className="flex h-36 w-full flex-col items-center justify-center rounded-2xl border border-border p-4 text-center"
              >
                <span className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm">
                  {appearance.bgImageUrl ? "Backdrop Active" : "TapFlow Backdrop"}
                </span>
                <p className="mt-2 text-[11px] text-white/85">
                  Paste any HTTPS image link below and tune the scrim slider for crisp text contrast.
                </p>
              </div>

              <div>
                <label htmlFor="bg-image-url" className="block text-xs font-semibold text-foreground">
                  Background image URL (HTTPS only)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="bg-image-url"
                    type="url"
                    disabled={isLocked}
                    value={bgImageInput}
                    onChange={(e) => setBgImageInput(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="min-h-[42px] flex-1 rounded-xl border border-border bg-background px-3 text-xs text-foreground"
                  />
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={applyBackgroundImage}
                    className={`min-h-[42px] rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover ${TILE_TRANSITION}`}
                  >
                    Apply
                  </button>
                </div>
                {bgImageError ? (
                  <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {bgImageError}
                  </p>
                ) : null}
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="bg-scrim-slider" className="font-semibold text-foreground">
                    Scrim readability overlay
                  </label>
                  <span className="font-mono text-muted-foreground">{appearance.bgScrimPct}%</span>
                </div>
                <input
                  id="bg-scrim-slider"
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  disabled={isLocked}
                  value={appearance.bgScrimPct}
                  onChange={(e) => onThemeUpdate({ bgScrimPct: Number(e.target.value) })}
                  style={{
                    background: "linear-gradient(to right, rgba(15,23,42,0.08), rgba(15,23,42,0.92))",
                  }}
                  className="mt-2 h-3 w-full cursor-pointer appearance-none rounded-full border border-border accent-white"
                />
              </div>
            </div>
          ) : null}

          {appearance.bgMode === "mesh" ? (
            <div className="rounded-2xl border border-border bg-surface-subtle p-4 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">Mesh Aurora Active</p>
              <p className="mt-1">
                Automatically blends your base palette and custom brand accent color into a soft multi-point radial backdrop.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {subTab === "cards_type" ? (
        <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-foreground">Cards, Buttons &amp; Typography</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Customize offer card elevation, CTA button fill, corner shape, typography, and grid layout.
            </p>
          </div>

          <fieldset className="border-0 p-0">
            <legend className="text-xs font-semibold text-foreground">Offer card style</legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {CARD_STYLE_OPTIONS.map((item) => {
                const active = appearance.cardStyle === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isLocked}
                    aria-pressed={active}
                    onClick={() => onThemeUpdate({ cardStyle: item.id })}
                    className={
                      active
                        ? `flex flex-col items-start rounded-2xl border-2 border-primary bg-surface-subtle p-3 text-left ${TILE_TRANSITION}`
                        : `flex flex-col items-start rounded-2xl border border-border bg-background p-3 text-left hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                    }
                  >
                    <span className={`mb-2 h-6 w-full rounded-lg ${item.previewClass}`} />
                    <span className="text-xs font-semibold text-foreground">{item.label}</span>
                    <span className="mt-0.5 text-[11px] text-muted-foreground">{item.desc}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <fieldset className="border-0 p-0">
              <legend className="text-xs font-semibold text-foreground">Button fill style</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isLocked}
                  aria-pressed={appearance.buttonFill === "filled"}
                  onClick={() => onThemeUpdate({ buttonFill: "filled" })}
                  className={
                    appearance.buttonFill === "filled"
                      ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                      : `min-h-[44px] rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground ${TILE_TRANSITION}`
                  }
                >
                  Filled CTA
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  aria-pressed={appearance.buttonFill === "outline"}
                  onClick={() => onThemeUpdate({ buttonFill: "outline" })}
                  className={
                    appearance.buttonFill === "outline"
                      ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                      : `min-h-[44px] rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground ${TILE_TRANSITION}`
                  }
                >
                  Clean Outline
                </button>
              </div>
            </fieldset>

            <fieldset className="border-0 p-0">
              <legend className="text-xs font-semibold text-foreground">Corner radius</legend>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {BUTTON_SHAPE_OPTIONS.map((shape) => {
                  const active = appearance.buttonShape === shape.id;
                  return (
                    <button
                      key={shape.id}
                      type="button"
                      disabled={isLocked}
                      aria-pressed={active}
                      onClick={() => onThemeUpdate({ buttonShape: shape.id })}
                      className={
                        active
                          ? `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border-2 border-primary bg-surface-subtle px-2 py-1.5 ${TILE_TRANSITION}`
                          : `flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-background px-2 py-1.5 hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                      }
                    >
                      <span className={`h-3 w-8 border border-foreground/40 ${shape.radiusClass}`} />
                      <span className="text-[11px] font-semibold text-foreground">{shape.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <fieldset className="border-t border-border pt-4">
            <legend className="text-xs font-semibold text-foreground">
              Typography style ({FONT_PAIR_OPTIONS.length} fonts)
            </legend>
            <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {FONT_PAIR_OPTIONS.map((font) => {
                const active = appearance.fontPair === font.id;
                const spec = FONT_PAIR_SPECS[font.id];
                return (
                  <button
                    key={font.id}
                    type="button"
                    disabled={isLocked}
                    aria-pressed={active}
                    onClick={() => onThemeUpdate({ fontPair: font.id })}
                    className={
                      active
                        ? `min-h-[60px] rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2 text-left ${TILE_TRANSITION}`
                        : `min-h-[60px] rounded-2xl border border-border bg-background px-3.5 py-2 text-left hover:bg-surface-subtle disabled:opacity-60 ${TILE_TRANSITION}`
                    }
                  >
                    <span
                      style={{ fontFamily: spec.headingFamily }}
                      className={`block text-base text-foreground ${spec.weightClass}`}
                    >
                      {font.label}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{font.desc}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="border-t border-border pt-4">
            <legend className="text-xs font-semibold text-foreground">
              Desktop storefront grid layout
            </legend>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isLocked}
                aria-pressed={themeConfig.layout === "list"}
                onClick={() => onThemeUpdate({ layout: "list" })}
                className={
                  themeConfig.layout === "list"
                    ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                    : `min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60 ${TILE_TRANSITION}`
                }
              >
                Classic List
              </button>
              <button
                type="button"
                disabled={isLocked}
                aria-pressed={themeConfig.layout === "bento_pro"}
                onClick={() => onThemeUpdate({ layout: "bento_pro" })}
                className={
                  themeConfig.layout === "bento_pro"
                    ? `min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground ${TILE_TRANSITION}`
                    : `min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60 ${TILE_TRANSITION}`
                }
              >
                Bento Pro
              </button>
            </div>
          </fieldset>
        </section>
      ) : null}
    </div>
  );
}
