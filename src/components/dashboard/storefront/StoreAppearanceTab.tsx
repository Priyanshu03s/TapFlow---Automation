"use client";

import { CheckCircle2, Palette, Sparkles } from "lucide-react";
import {
  resolveThemeAppearance,
  type StoreBgMode,
  type StoreButtonShape,
  type StoreCardStyle,
  type StoreFontPair,
  type StorePatternId,
  type WorkspaceThemeConfig,
} from "@/modules/storefront/settings";
import type { StoreLayoutMode, StorePresetId } from "@/modules/storefront/themes";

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

interface StoreAppearanceTabProps {
  themeConfig: WorkspaceThemeConfig;
  canEdit: boolean;
  busyAction: string | null;
  onThemeUpdate: (patch: {
    preset?: StorePresetId;
    layout?: StoreLayoutMode;
    bgMode?: StoreBgMode;
    patternId?: StorePatternId;
    buttonShape?: StoreButtonShape;
    cardStyle?: StoreCardStyle;
    fontPair?: StoreFontPair;
  }) => void;
}

const BG_MODE_CARDS: ReadonlyArray<{ id: StoreBgMode; label: string; desc: string }> = [
  { id: "solid", label: "Solid", desc: "Pure calm surface" },
  { id: "gradient", label: "Soft Gradient", desc: "Subtle ambient top glow" },
  { id: "pattern", label: "Subtle Pattern", desc: "Fine geometric texture" },
];

const PATTERN_OPTIONS: ReadonlyArray<{ id: StorePatternId; label: string }> = [
  { id: "dots", label: "Dots" },
  { id: "grid", label: "Fine Grid" },
  { id: "diagonal", label: "Diagonal" },
];

const CARD_STYLE_OPTIONS: ReadonlyArray<{ id: StoreCardStyle; label: string; desc: string }> = [
  { id: "filled", label: "Filled", desc: "Elevated clean card" },
  { id: "outline", label: "Crisp Outline", desc: "Border-first minimalist" },
  { id: "soft_shadow", label: "Soft Shadow", desc: "Airy depth around cards" },
  { id: "hard_shadow", label: "Hard Shadow", desc: "Bold creator pop" },
];

const BUTTON_SHAPE_OPTIONS: ReadonlyArray<{ id: StoreButtonShape; label: string; preview: string }> = [
  { id: "sharp", label: "Sharp", preview: "rounded-md" },
  { id: "rounded", label: "Rounded", preview: "rounded-xl" },
  { id: "pill", label: "Pill", preview: "rounded-full" },
];

const FONT_PAIR_OPTIONS: ReadonlyArray<{
  id: StoreFontPair;
  label: string;
  sampleClass: string;
  desc: string;
}> = [
  {
    id: "jakarta",
    label: "Modern Sans",
    sampleClass: "font-sans font-semibold",
    desc: "Plus Jakarta Sans — crisp clarity",
  },
  {
    id: "serif",
    label: "Editorial Serif",
    sampleClass: "font-serif",
    desc: "Instrument Serif headings + clean body",
  },
  {
    id: "mono",
    label: "Creator Tech",
    sampleClass: "font-mono font-semibold",
    desc: "JetBrains Mono — structured & bold",
  },
];

export function StoreAppearanceTab({
  themeConfig,
  canEdit,
  busyAction,
  onThemeUpdate,
}: StoreAppearanceTabProps) {
  const appearance = resolveThemeAppearance(themeConfig);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Color Palette &amp; Accessibility</span>
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Every palette pairs high-contrast ink and buttons automatically so text never clashes.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-verified-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-verified-ink">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>WCAG AA Verified</span>
          </span>
        </div>

        <fieldset className="mt-4 border-0 p-0">
          <legend className="text-xs font-semibold text-foreground">Choose base palette</legend>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {PRESET_OPTIONS.map((preset) => {
              const selected = themeConfig.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={selected}
                  onClick={() => onThemeUpdate({ preset: preset.id })}
                  className={
                    selected
                      ? "flex min-h-[56px] items-center justify-between rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2.5 text-left"
                      : "flex min-h-[56px] items-center justify-between rounded-2xl border border-border bg-background px-3.5 py-2.5 text-left transition-colors hover:bg-surface-subtle disabled:opacity-60"
                  }
                >
                  <div>
                    <p className="text-xs font-semibold text-foreground">{preset.label}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{preset.vibe}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className={`h-5 w-5 rounded-full border border-border ${preset.swatchBg}`} />
                    <span className={`h-5 w-5 rounded-full ${preset.swatchAccent}`} />
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>

      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Background &amp; Card Style</span>
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Watch the live phone preview update instantaneously as you test styles.
          </p>
        </div>

        <fieldset className="border-0 p-0">
          <legend className="text-xs font-semibold text-foreground">Background surface</legend>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
            {BG_MODE_CARDS.map((item) => {
              const active = appearance.bgMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={active}
                  onClick={() => onThemeUpdate({ bgMode: item.id })}
                  className={
                    active
                      ? "min-h-[52px] rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2 text-left"
                      : "min-h-[52px] rounded-2xl border border-border bg-background px-3.5 py-2 text-left hover:bg-surface-subtle disabled:opacity-60"
                  }
                >
                  <span className="block text-xs font-semibold text-foreground">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{item.desc}</span>
                </button>
              );
            })}
          </div>

          {appearance.bgMode === "pattern" ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Pattern texture:</span>
              {PATTERN_OPTIONS.map((pat) => {
                const active = appearance.patternId === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    disabled={!canEdit || busyAction !== null}
                    aria-pressed={active}
                    onClick={() => onThemeUpdate({ patternId: pat.id })}
                    className={
                      active
                        ? "min-h-[40px] rounded-full border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                        : "min-h-[40px] rounded-full border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground"
                    }
                  >
                    {pat.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </fieldset>

        <fieldset className="border-t border-border pt-4">
          <legend className="text-xs font-semibold text-foreground">Offer card style</legend>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
            {CARD_STYLE_OPTIONS.map((item) => {
              const active = appearance.cardStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={active}
                  onClick={() => onThemeUpdate({ cardStyle: item.id })}
                  className={
                    active
                      ? "min-h-[52px] rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2 text-left"
                      : "min-h-[52px] rounded-2xl border border-border bg-background px-3.5 py-2 text-left hover:bg-surface-subtle disabled:opacity-60"
                  }
                >
                  <span className="block text-xs font-semibold text-foreground">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{item.desc}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="border-t border-border pt-4">
          <legend className="text-xs font-semibold text-foreground">Corner radius</legend>
          <div className="mt-2 grid grid-cols-3 gap-2.5">
            {BUTTON_SHAPE_OPTIONS.map((shape) => {
              const active = appearance.buttonShape === shape.id;
              return (
                <button
                  key={shape.id}
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={active}
                  onClick={() => onThemeUpdate({ buttonShape: shape.id })}
                  className={
                    active
                      ? "flex min-h-[48px] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-primary bg-surface-subtle px-3 py-2"
                      : "flex min-h-[48px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3 py-2 hover:bg-surface-subtle disabled:opacity-60"
                  }
                >
                  <span className={`h-3.5 w-12 border border-foreground/40 ${shape.preview}`} />
                  <span className="text-xs font-semibold text-foreground">{shape.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="border-t border-border pt-4">
          <legend className="text-xs font-semibold text-foreground">Typography style</legend>
          <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
            {FONT_PAIR_OPTIONS.map((font) => {
              const active = appearance.fontPair === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={active}
                  onClick={() => onThemeUpdate({ fontPair: font.id })}
                  className={
                    active
                      ? "min-h-[60px] rounded-2xl border-2 border-primary bg-surface-subtle px-3.5 py-2.5 text-left"
                      : "min-h-[60px] rounded-2xl border border-border bg-background px-3.5 py-2.5 text-left hover:bg-surface-subtle disabled:opacity-60"
                  }
                >
                  <span className={`block text-sm text-foreground ${font.sampleClass}`}>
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
              disabled={!canEdit || busyAction !== null}
              aria-pressed={themeConfig.layout === "list"}
              onClick={() => onThemeUpdate({ layout: "list" })}
              className={
                themeConfig.layout === "list"
                  ? "min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                  : "min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
              }
            >
              Classic List
            </button>
            <button
              type="button"
              disabled={!canEdit || busyAction !== null}
              aria-pressed={themeConfig.layout === "bento_pro"}
              onClick={() => onThemeUpdate({ layout: "bento_pro" })}
              className={
                themeConfig.layout === "bento_pro"
                  ? "min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                  : "min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
              }
            >
              Bento Pro
            </button>
          </div>
        </fieldset>
      </section>
    </div>
  );
}
