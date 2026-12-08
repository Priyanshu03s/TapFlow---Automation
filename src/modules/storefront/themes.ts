export type StorePresetId = "studio_paper" | "minimal_mono" | "sandstone_warm" | "midnight_slate";
export type StoreLayoutMode = "list" | "bento_pro";

export type StoreThemeVariableKey =
  | "--store-bg"
  | "--store-card"
  | "--store-ink"
  | "--store-muted"
  | "--store-accent"
  | "--store-accent-fg"
  | "--store-border";

export type StoreThemeVariables = Record<StoreThemeVariableKey, string>;

export const THEME_PRESETS: Record<StorePresetId, StoreThemeVariables> = {
  studio_paper: {
    "--store-bg": "oklch(98.5% 0.003 247)",
    "--store-card": "oklch(100% 0 0)",
    "--store-ink": "oklch(12.2% 0.032 272)",
    "--store-muted": "oklch(44% 0.015 264)",
    "--store-accent": "oklch(49.5% 0.24 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(91.5% 0.006 264)",
  },
  minimal_mono: {
    "--store-bg": "oklch(100% 0 0)",
    "--store-card": "oklch(97.5% 0 0)",
    "--store-ink": "oklch(10% 0 0)",
    "--store-muted": "oklch(45% 0 0)",
    "--store-accent": "oklch(10% 0 0)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(88% 0 0)",
  },
  sandstone_warm: {
    "--store-bg": "oklch(96.8% 0.018 48)",
    "--store-card": "oklch(100% 0 0)",
    "--store-ink": "oklch(18% 0.02 35)",
    "--store-muted": "oklch(45% 0.02 45)",
    "--store-accent": "oklch(49.5% 0.24 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(90% 0.02 48)",
  },
  midnight_slate: {
    "--store-bg": "oklch(14.5% 0 0)",
    "--store-card": "oklch(20% 0.005 264)",
    "--store-ink": "oklch(97% 0.005 264)",
    "--store-muted": "oklch(72% 0.01 264)",
    "--store-accent": "oklch(62% 0.20 264)",
    "--store-accent-fg": "oklch(100% 0 0)",
    "--store-border": "oklch(29% 0.01 264)",
  },
};

/**
 * Resolves a workspace theme configuration to whitelisted OKLCH CSS custom properties.
 * Unknown or prototype-inherited preset names safely fall back to `studio_paper`.
 */
export function resolveThemeVariables(config?: { preset?: string; layout?: string }): StoreThemeVariables {
  const presetKey: StorePresetId =
    config?.preset && Object.hasOwn(THEME_PRESETS, config.preset)
      ? (config.preset as StorePresetId)
      : "studio_paper";

  return { ...THEME_PRESETS[presetKey] };
}
