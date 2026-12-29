import QRCode from "qrcode";
import { z } from "zod";
import { escapeBrandXml, sanitizeHexColor, TAPFLOW_COLORS } from "@/lib/brand-identity";
import { UserFacingError } from "@/lib/errors";
import type { StoreLayoutMode, StorePresetId } from "./themes";

export const BG_MODES = ["solid", "gradient", "mesh", "pattern", "animated", "image"] as const;
export type StoreBgMode = (typeof BG_MODES)[number];

export const PATTERN_IDS = [
  "dots",
  "grid",
  "diagonal",
  "waves",
  "stairs",
  "terrain",
  "cornered_stairs",
  "sunset_mountains",
  "mint_zigzag",
  "golden_waves",
  "neon_mesh",
  "terracotta_rings",
  "rose_dusk",
  "crimson_steps",
  "tangerine_grid",
  "midnight_diagonal",
] as const;
export type StorePatternId = (typeof PATTERN_IDS)[number];

export const ANIMATED_STYLES = ["sunburst", "tessellation", "stripes", "diamonds"] as const;
export type StoreAnimatedStyle = (typeof ANIMATED_STYLES)[number];

export const BUTTON_SHAPES = ["sharp", "rounded", "pill"] as const;
export type StoreButtonShape = (typeof BUTTON_SHAPES)[number];

export const BUTTON_FILLS = ["filled", "outline"] as const;
export type StoreButtonFill = (typeof BUTTON_FILLS)[number];

export const CARD_STYLES = ["filled", "outline", "soft_shadow", "hard_shadow", "glass"] as const;
export type StoreCardStyle = (typeof CARD_STYLES)[number];

export const FONT_PAIRS = [
  "jakarta",
  "poppins",
  "dm_sans",
  "space_grotesk",
  "oswald",
  "serif",
  "lora",
  "playfair",
  "roboto_slab",
  "mono",
  "kalam",
  "patrick_hand",
] as const;
export type StoreFontPair = (typeof FONT_PAIRS)[number];

export const HEADER_STYLES = ["classic", "banner", "split"] as const;
export type StoreHeaderStyle = (typeof HEADER_STYLES)[number];

export const SOCIAL_STYLES = ["themed", "original"] as const;
export type StoreSocialStyle = (typeof SOCIAL_STYLES)[number];

export const FOOTER_POSITIONS = ["bottom", "pinned"] as const;
export type StoreFooterPosition = (typeof FOOTER_POSITIONS)[number];

export const SOCIAL_LINK_KEYS = [
  "instagram",
  "youtube",
  "x",
  "linkedin",
  "whatsapp",
  "website",
] as const;
export type SocialLinkKey = (typeof SOCIAL_LINK_KEYS)[number];

export interface WorkspaceThemeConfig {
  preset: StorePresetId;
  layout: StoreLayoutMode;
  hideBrandBadge?: boolean;
  bgMode?: StoreBgMode;
  patternId?: StorePatternId;
  buttonShape?: StoreButtonShape;
  buttonFill?: StoreButtonFill;
  cardStyle?: StoreCardStyle;
  fontPair?: StoreFontPair;
  headerStyle?: StoreHeaderStyle;
  socialStyle?: StoreSocialStyle;
  accentHex?: string;
  bannerColorHex?: string;
  bgColorHex?: string;
  gradientStartHex?: string;
  gradientEndHex?: string;
  gradientAngle?: number;
  animatedStyle?: StoreAnimatedStyle;
  animatedColorHex?: string;
  bgImageUrl?: string;
  bgScrimPct?: number;
}

export interface ResolvedThemeAppearance {
  bgMode: StoreBgMode;
  patternId: StorePatternId;
  buttonShape: StoreButtonShape;
  buttonFill: StoreButtonFill;
  cardStyle: StoreCardStyle;
  fontPair: StoreFontPair;
  headerStyle: StoreHeaderStyle;
  socialStyle: StoreSocialStyle;
  accentHex?: string;
  bannerColorHex?: string;
  bgColorHex?: string;
  gradientStartHex: string;
  gradientEndHex: string;
  gradientAngle: number;
  animatedStyle: StoreAnimatedStyle;
  animatedColorHex?: string;
  bgImageUrl?: string;
  bgScrimPct: number;
}

export type StoreSocialLinks = Partial<Record<SocialLinkKey, string>>;

export interface StoreSettingsConfig {
  metaTitle?: string;
  metaDescription?: string;
  sensitiveWarning?: boolean;
  footerPosition?: StoreFooterPosition;
  gaMeasurementId?: string;
  metaPixelId?: string;
  socialLinks?: StoreSocialLinks;
}

export interface NormalizedStoreSettings {
  metaTitle: string;
  metaDescription: string;
  sensitiveWarning: boolean;
  footerPosition: StoreFooterPosition;
  gaMeasurementId: string;
  metaPixelId: string;
  socialLinks: Required<StoreSocialLinks>;
}

const GA_MEASUREMENT_ID_RE = /^G-[A-Z0-9]{6,20}$/;
const META_PIXEL_ID_RE = /^\d{10,20}$/;
const SOCIAL_HANDLE_RE = /^@([a-zA-Z0-9._]{1,40})$/;
const EXPLICIT_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export const SOCIAL_PLATFORMS: ReadonlyArray<{
  key: SocialLinkKey;
  label: string;
  placeholder: string;
  hint: string;
}> = [
  {
    key: "instagram",
    label: "Instagram",
    placeholder: "https://instagram.com/yourname or @yourname",
    hint: "Paste your full Instagram profile link or @username.",
  },
  {
    key: "youtube",
    label: "YouTube",
    placeholder: "https://youtube.com/@yourchannel",
    hint: "Paste your YouTube channel URL (starts with https://).",
  },
  {
    key: "x",
    label: "X (Twitter)",
    placeholder: "https://x.com/yourhandle or @yourhandle",
    hint: "Paste your X profile link or @handle.",
  },
  {
    key: "whatsapp",
    label: "WhatsApp link",
    placeholder: "https://wa.me/919876543210",
    hint: "Use a direct wa.me/ link or WhatsApp Community invite URL.",
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    placeholder: "https://linkedin.com/in/yourname",
    hint: "Paste your LinkedIn profile or company page URL.",
  },
  {
    key: "website",
    label: "Website or Portfolio",
    placeholder: "https://yourdomain.com",
    hint: "Link to your blog, newsletter, or portfolio.",
  },
];

const STRICT_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function computeHexLuminance(hex: string): number {
  const clean = hex.trim();
  if (!STRICT_HEX_COLOR_RE.test(clean)) return 0.9;
  const rRaw = parseInt(clean.slice(1, 3), 16) / 255;
  const gRaw = parseInt(clean.slice(3, 5), 16) / 255;
  const bRaw = parseInt(clean.slice(5, 7), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(rRaw) + 0.7152 * toLinear(gRaw) + 0.0722 * toLinear(bRaw);
}

/**
 * Computes WCAG relative luminance for a `#RRGGBB` hex color and returns
 * a high-contrast foreground text color (`#111827` or `#FFFFFF`).
 */
export function resolveContrastForegroundHex(bgHex: string): "#111827" | "#FFFFFF" {
  if (!STRICT_HEX_COLOR_RE.test(bgHex.trim())) {
    return "#FFFFFF";
  }
  return computeHexLuminance(bgHex) > 0.34 ? "#111827" : "#FFFFFF";
}

/**
 * Computes a complete readable surface token palette (`ink`, `muted`, `card`, `border`)
 * from any light or dark background luminance so custom solid/gradient colors stay WCAG AA safe.
 */
export function resolveSurfaceContrastPalette(isDarkBackground: boolean): {
  ink: string;
  muted: string;
  card: string;
  border: string;
} {
  if (isDarkBackground) {
    return {
      ink: "#F8FAFC",
      muted: "#CBD5E1",
      card: "#222631",
      border: "rgba(255, 255, 255, 0.16)",
    };
  }
  return {
    ink: "#141418",
    muted: "#52525B",
    card: "#FFFFFF",
    border: "rgba(20, 20, 24, 0.12)",
  };
}

export function sanitizeOptionalHexColor(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return undefined;
  return STRICT_HEX_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

export function sanitizeBackgroundImageUrl(raw?: string | null): string | undefined {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 400 || hasControlOrWhitespace(trimmed)) {
    throw new UserFacingError("Background image URL cannot contain spaces or control characters.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UserFacingError("Enter a valid https:// background image URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new UserFacingError("Background image URL must start with https://.");
  }
  return parsed.toString();
}

export function resolveThemeAppearance(
  raw?: Partial<WorkspaceThemeConfig> | null
): ResolvedThemeAppearance {
  const accentHex = sanitizeOptionalHexColor(raw?.accentHex);
  const bannerColorHex = sanitizeOptionalHexColor(raw?.bannerColorHex);
  const bgColorHex = sanitizeOptionalHexColor(raw?.bgColorHex);
  const gradientStartHex = sanitizeOptionalHexColor(raw?.gradientStartHex) ?? "#3D444B";
  const gradientEndHex = sanitizeOptionalHexColor(raw?.gradientEndHex) ?? "#000000";
  const rawAngle = typeof raw?.gradientAngle === "number" ? raw.gradientAngle : 180;
  const gradientAngle = Number.isFinite(rawAngle)
    ? ((Math.round(rawAngle) % 360) + 360) % 360
    : 180;
  const animatedColorHex = sanitizeOptionalHexColor(raw?.animatedColorHex);
  let bgImageUrl: string | undefined;
  if (typeof raw?.bgImageUrl === "string" && raw.bgImageUrl.trim()) {
    try {
      bgImageUrl = sanitizeBackgroundImageUrl(raw.bgImageUrl);
    } catch {
      bgImageUrl = undefined;
    }
  }
  const rawScrim = typeof raw?.bgScrimPct === "number" ? raw.bgScrimPct : 35;
  const bgScrimPct = Number.isFinite(rawScrim)
    ? Math.max(0, Math.min(80, Math.round(rawScrim)))
    : 35;

  return {
    bgMode: BG_MODES.includes(raw?.bgMode as StoreBgMode) ? (raw!.bgMode as StoreBgMode) : "solid",
    patternId: PATTERN_IDS.includes(raw?.patternId as StorePatternId)
      ? (raw!.patternId as StorePatternId)
      : "dots",
    buttonShape: BUTTON_SHAPES.includes(raw?.buttonShape as StoreButtonShape)
      ? (raw!.buttonShape as StoreButtonShape)
      : "rounded",
    buttonFill: BUTTON_FILLS.includes(raw?.buttonFill as StoreButtonFill)
      ? (raw!.buttonFill as StoreButtonFill)
      : "outline",
    cardStyle: CARD_STYLES.includes(raw?.cardStyle as StoreCardStyle)
      ? (raw!.cardStyle as StoreCardStyle)
      : "filled",
    fontPair: FONT_PAIRS.includes(raw?.fontPair as StoreFontPair)
      ? (raw!.fontPair as StoreFontPair)
      : "jakarta",
    headerStyle: HEADER_STYLES.includes(raw?.headerStyle as StoreHeaderStyle)
      ? (raw!.headerStyle as StoreHeaderStyle)
      : "classic",
    socialStyle: SOCIAL_STYLES.includes(raw?.socialStyle as StoreSocialStyle)
      ? (raw!.socialStyle as StoreSocialStyle)
      : "themed",
    ...(accentHex ? { accentHex } : {}),
    ...(bannerColorHex ? { bannerColorHex } : {}),
    ...(bgColorHex ? { bgColorHex } : {}),
    gradientStartHex,
    gradientEndHex,
    gradientAngle,
    animatedStyle: ANIMATED_STYLES.includes(raw?.animatedStyle as StoreAnimatedStyle)
      ? (raw!.animatedStyle as StoreAnimatedStyle)
      : "stripes",
    ...(animatedColorHex ? { animatedColorHex } : {}),
    ...(bgImageUrl ? { bgImageUrl } : {}),
    bgScrimPct,
  };
}

function hasControlOrWhitespace(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127) {
      return true;
    }
  }
  return false;
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates and normalizes a creator profile picture URL or compressed raster data URI.
 * Blocks SVG data URIs and non-HTTPS URLs.
 */
export function sanitizeAvatarUrl(rawValue: string | null | undefined): string | null {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) return null;

  if (hasControlOrWhitespace(trimmed)) {
    throw new UserFacingError("Profile picture URL contains invalid spaces or control characters.");
  }

  if (trimmed.startsWith("data:")) {
    if (trimmed.length > 300_000 || !SAFE_RASTER_DATA_URI_RE.test(trimmed)) {
      throw new UserFacingError(
        "Uploaded profile picture must be a valid PNG, JPG, GIF, or WebP image under 220 KB."
      );
    }
    return trimmed;
  }

  if (trimmed.length > 500) {
    throw new UserFacingError("Profile picture URL must be 500 characters or fewer.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UserFacingError("Profile picture URL must start with https://.");
  }

  if (parsed.protocol !== "https:") {
    throw new UserFacingError("Profile picture URL must start with https://.");
  }

  return parsed.toString();
}

/**
 * Validates and normalizes social/external HTTPS URLs.
 * Allows `@handle` shorthand for Instagram/X, rejects `javascript:` / `data:` / malformed URIs.
 */
export function sanitizeSocialUrl(rawValue: string | undefined, platform: SocialLinkKey): string {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) return "";

  if (trimmed.length > 300 || hasControlOrWhitespace(trimmed)) {
    throw new UserFacingError(
      `Invalid ${platform} URL: remove spaces or special control characters.`
    );
  }

  let normalizedCandidate = trimmed;
  if ((platform === "instagram" || platform === "x") && SOCIAL_HANDLE_RE.test(trimmed)) {
    const cleanHandle = trimmed.slice(1);
    normalizedCandidate =
      platform === "instagram"
        ? `https://instagram.com/${cleanHandle}`
        : `https://x.com/${cleanHandle}`;
  } else if (!EXPLICIT_SCHEME_RE.test(trimmed)) {
    if (!trimmed.includes(".") || trimmed.startsWith("//")) {
      throw new UserFacingError(
        `Enter a valid ${platform} link starting with https:// (for example https://example.com).`
      );
    }
    normalizedCandidate = `https://${trimmed}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalizedCandidate);
  } catch {
    throw new UserFacingError(`Enter a valid ${platform} URL starting with https://.`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UserFacingError(
      `Only http:// or https:// links are allowed for ${platform}.`
    );
  }

  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    throw new UserFacingError(`Enter a complete domain name for your ${platform} link.`);
  }

  return parsed.toString();
}

export function sanitizeGaMeasurementId(rawValue?: string): string {
  const clean = (rawValue ?? "").trim().toUpperCase();
  if (!clean) return "";
  if (!GA_MEASUREMENT_ID_RE.test(clean)) {
    throw new UserFacingError(
      "Google Analytics ID must look like G-XXXXXXXXXX (G- followed by 6 to 20 letters/numbers)."
    );
  }
  return clean;
}

export function sanitizeMetaPixelId(rawValue?: string): string {
  const clean = (rawValue ?? "").trim();
  if (!clean) return "";
  if (!META_PIXEL_ID_RE.test(clean)) {
    throw new UserFacingError("Meta Pixel ID must contain 10 to 20 digits only.");
  }
  return clean;
}

export function normalizeStoreSettings(
  raw?: StoreSettingsConfig | null
): NormalizedStoreSettings {
  const safeSocial: Required<StoreSocialLinks> = {
    instagram: "",
    youtube: "",
    x: "",
    linkedin: "",
    whatsapp: "",
    website: "",
  };

  if (raw?.socialLinks && typeof raw.socialLinks === "object") {
    for (const key of SOCIAL_LINK_KEYS) {
      const val = raw.socialLinks[key];
      if (typeof val === "string" && val.trim()) {
        try {
          safeSocial[key] = sanitizeSocialUrl(val, key);
        } catch {
          safeSocial[key] = "";
        }
      }
    }
  }

  const rawGa = typeof raw?.gaMeasurementId === "string" ? raw.gaMeasurementId.trim().toUpperCase() : "";
  const rawPixel = typeof raw?.metaPixelId === "string" ? raw.metaPixelId.trim() : "";

  return {
    metaTitle: typeof raw?.metaTitle === "string" ? raw.metaTitle.trim().slice(0, 70) : "",
    metaDescription:
      typeof raw?.metaDescription === "string" ? raw.metaDescription.trim().slice(0, 160) : "",
    sensitiveWarning: Boolean(raw?.sensitiveWarning),
    footerPosition: raw?.footerPosition === "pinned" ? "pinned" : "bottom",
    gaMeasurementId: GA_MEASUREMENT_ID_RE.test(rawGa) ? rawGa : "",
    metaPixelId: META_PIXEL_ID_RE.test(rawPixel) ? rawPixel : "",
    socialLinks: safeSocial,
  };
}

export const UpdateStoreSettingsSchema = z.object({
  metaTitle: z.string().trim().max(70, "SEO title must be 70 characters or fewer").optional(),
  metaDescription: z
    .string()
    .trim()
    .max(160, "SEO description must be 160 characters or fewer")
    .optional(),
  sensitiveWarning: z.boolean().optional(),
  footerPosition: z.enum(FOOTER_POSITIONS).optional(),
  gaMeasurementId: z.string().trim().max(32).optional(),
  metaPixelId: z.string().trim().max(32).optional(),
  socialLinks: z
    .object({
      instagram: z.string().max(300).optional(),
      youtube: z.string().max(300).optional(),
      x: z.string().max(300).optional(),
      linkedin: z.string().max(300).optional(),
      whatsapp: z.string().max(300).optional(),
      website: z.string().max(300).optional(),
    })
    .optional(),
});

export type UpdateStoreSettingsInput = z.infer<typeof UpdateStoreSettingsSchema>;

export function buildSanitizedStoreSettings(
  existing: StoreSettingsConfig | null | undefined,
  rawInput: UpdateStoreSettingsInput
): StoreSettingsConfig {
  const input = UpdateStoreSettingsSchema.parse(rawInput);
  const current = normalizeStoreSettings(existing);

  const nextSocial: StoreSocialLinks = { ...current.socialLinks };
  if (input.socialLinks) {
    for (const key of SOCIAL_LINK_KEYS) {
      if (input.socialLinks[key] !== undefined) {
        const cleaned = sanitizeSocialUrl(input.socialLinks[key], key);
        if (cleaned) {
          nextSocial[key] = cleaned;
        } else {
          delete nextSocial[key];
        }
      }
    }
  }

  for (const key of SOCIAL_LINK_KEYS) {
    if (!nextSocial[key]) {
      delete nextSocial[key];
    }
  }

  const nextMetaTitle =
    input.metaTitle !== undefined ? input.metaTitle.trim() : current.metaTitle;
  const nextMetaDescription =
    input.metaDescription !== undefined ? input.metaDescription.trim() : current.metaDescription;
  const nextGaId =
    input.gaMeasurementId !== undefined
      ? sanitizeGaMeasurementId(input.gaMeasurementId)
      : current.gaMeasurementId;
  const nextMetaPixelId =
    input.metaPixelId !== undefined
      ? sanitizeMetaPixelId(input.metaPixelId)
      : current.metaPixelId;

  const result: StoreSettingsConfig = {
    footerPosition: input.footerPosition ?? current.footerPosition,
    sensitiveWarning:
      input.sensitiveWarning !== undefined ? input.sensitiveWarning : current.sensitiveWarning,
  };

  if (nextMetaTitle) result.metaTitle = nextMetaTitle;
  if (nextMetaDescription) result.metaDescription = nextMetaDescription;
  if (nextGaId) result.gaMeasurementId = nextGaId;
  if (nextMetaPixelId) result.metaPixelId = nextMetaPixelId;
  if (Object.keys(nextSocial).length > 0) result.socialLinks = nextSocial;

  return result;
}

export function resolveStorefrontSeoMetadata(params: {
  handle: string;
  displayName: string;
  bio: string;
  settings?: StoreSettingsConfig | null;
}): { title: string; description: string } {
  const cleanSettings = normalizeStoreSettings(params.settings);
  const defaultTitle = `${params.displayName} (@${params.handle})`;
  const defaultDescription =
    params.bio.trim() ||
    `Browse digital downloads, 1:1 sessions, and direct-pay creator offers by @${params.handle} on TapFlow.`;

  return {
    title: cleanSettings.metaTitle || defaultTitle,
    description: cleanSettings.metaDescription || defaultDescription,
  };
}

/**
 * Generates an XML-safe, crisp QR code SVG pointing to the public creator storefront URL.
 */
export function renderStorefrontQrSvg(
  storefrontUrl: string,
  opts?: { accentHex?: string; label?: string }
): string {
  const cleanUrl = storefrontUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    throw new UserFacingError("Valid storefront URL is required to generate a QR code");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UserFacingError("Only HTTP/HTTPS URLs are supported for QR codes");
  }

  const fgHex = sanitizeHexColor(opts?.accentHex, TAPFLOW_COLORS.cobaltDeep);
  const label = escapeBrandXml(opts?.label?.trim() || "TapFlow Storefront QR Code");

  const qr = QRCode.create(parsed.toString(), { errorCorrectionLevel: "M" });
  const moduleCount = qr.modules.size;
  const margin = 3;
  const totalModules = moduleCount + margin * 2;
  const pixelSize = totalModules * 6;

  const rects: string[] = [
    `<rect width="${totalModules}" height="${totalModules}" rx="2" fill="#FFFFFF"/>`,
  ];

  for (let row = 0; row < moduleCount; row++) {
    let col = 0;
    while (col < moduleCount) {
      if (!qr.modules.get(row, col)) {
        col++;
        continue;
      }
      const startCol = col;
      while (col < moduleCount && qr.modules.get(row, col)) {
        col++;
      }
      rects.push(
        `<rect x="${startCol + margin}" y="${row + margin}" width="${col - startCol}" height="1" fill="${fgHex}"/>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="${label}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}
