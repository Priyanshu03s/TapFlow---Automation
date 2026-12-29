export const LEAD_MAGNET_THEME_STYLES = [
  "light_cobalt",
  "minimal_paper",
  "midnight_dark",
] as const;

export type LeadMagnetThemeStyle = (typeof LEAD_MAGNET_THEME_STYLES)[number];

export const CUSTOM_FIELD_TYPES = [
  "text",
  "number",
  "link",
  "single_select",
  "yes_no",
] as const;

export type LeadMagnetCustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export interface LeadMagnetCustomField {
  id: string;
  label: string;
  type: LeadMagnetCustomFieldType;
  required: boolean;
  options?: string[];
}

export const AUTOMATION_HOOK_CHANNELS = [
  "whatsapp",
  "instagram",
  "telegram",
  "email",
] as const;

export type AutomationHookChannel = (typeof AUTOMATION_HOOK_CHANNELS)[number];

export interface CoverPresetSpec {
  id: string;
  label: string;
  cssBackground: string;
}

export const LEAD_MAGNET_COVER_PRESETS: ReadonlyArray<CoverPresetSpec> = [
  {
    id: "preset:cobalt_wave",
    label: "TapFlow Cobalt",
    cssBackground:
      "radial-gradient(circle at 20% 20%, #0052FF 0%, #001389 55%, #060921 100%)",
  },
  {
    id: "preset:sunset_silk",
    label: "Coral Silk",
    cssBackground:
      "linear-gradient(135deg, #f97316 0%, #ec4899 55%, #7c3aed 100%)",
  },
  {
    id: "preset:emerald_aura",
    label: "Emerald Wave",
    cssBackground:
      "radial-gradient(circle at 80% 20%, #34d399 0%, #059669 45%, #022c22 100%)",
  },
  {
    id: "preset:midnight_grid",
    label: "Midnight Tech",
    cssBackground:
      "repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0 1px, transparent 1px 16px), linear-gradient(160deg, #1e1b4b 0%, #0f172a 60%, #020617 100%)",
  },
  {
    id: "preset:ice_minimal",
    label: "Ice Studio",
    cssBackground:
      "linear-gradient(135deg, #CDDFFF 0%, #E8F0FF 52%, #F5F9FF 100%)",
  },
];

export const THEME_STYLE_SPECS: Record<
  LeadMagnetThemeStyle,
  {
    label: string;
    desc: string;
    pageBgClass: string;
    cardClass: string;
    titleClass: string;
    mutedClass: string;
    inputClass: string;
    ctaClass: string;
  }
> = {
  light_cobalt: {
    label: "TapFlow Cobalt",
    desc: "Crisp white card on Ice Cobalt canvas",
    pageBgClass: "bg-brand-ice-surface text-foreground",
    cardClass: "border-border bg-background text-foreground shadow-sm",
    titleClass: "text-foreground",
    mutedClass: "text-muted-foreground",
    inputClass: "border-border bg-background text-foreground",
    ctaClass: "bg-primary text-primary-foreground hover:bg-primary-hover",
  },
  minimal_paper: {
    label: "Minimal Paper",
    desc: "Editorial off-white & ink black",
    pageBgClass: "bg-[#faf9f5] text-[#141413]",
    cardClass: "border-[#e8e6dc] bg-white text-[#141413] shadow-xs",
    titleClass: "text-[#141413]",
    mutedClass: "text-[#57564f]",
    inputClass: "border-[#dcd9ce] bg-[#faf9f5] text-[#141413]",
    ctaClass: "bg-[#141413] text-[#faf9f5] hover:bg-[#2a2926]",
  },
  midnight_dark: {
    label: "Midnight Dark",
    desc: "High-contrast dark studio card",
    pageBgClass: "bg-[#090b12] text-white",
    cardClass: "border-white/15 bg-[#121624] text-white shadow-lg",
    titleClass: "text-white",
    mutedClass: "text-slate-300",
    inputClass: "border-white/20 bg-[#1a2033] text-white placeholder:text-slate-400",
    ctaClass: "bg-[#2F45FF] text-white hover:bg-[#4257ff]",
  },
};

export function resolveCoverVisual(coverImageUrl: string | null | undefined): {
  type: "preset" | "image";
  cssBackground?: string;
  imageUrl?: string;
} {
  const clean = (coverImageUrl ?? "").trim();
  const preset = LEAD_MAGNET_COVER_PRESETS.find((p) => p.id === clean);
  if (preset) {
    return { type: "preset", cssBackground: preset.cssBackground };
  }
  if (
    clean.startsWith("https://") ||
    clean.startsWith("data:image/png;base64,") ||
    clean.startsWith("data:image/jpeg;base64,") ||
    clean.startsWith("data:image/jpg;base64,") ||
    clean.startsWith("data:image/webp;base64,") ||
    clean.startsWith("data:image/gif;base64,")
  ) {
    return { type: "image", imageUrl: clean };
  }
  return {
    type: "preset",
    cssBackground: LEAD_MAGNET_COVER_PRESETS[0]!.cssBackground,
  };
}
