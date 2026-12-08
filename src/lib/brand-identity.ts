export const TAPFLOW_BRAND = {
  name: "TapFlow",
  tagline: "Creator Storefronts, Native AutoDM & 0% Fee Payments",
  domain: "tapflow.bio",
} as const;

export const TAPFLOW_COLORS = {
  cobaltDeep: "#001389",
  cobaltPrimary: "#0052FF",
  iceTint: "#CDDFFF",
  iceLight: "#E8F0FF",
  iceSurface: "#F5F9FF",
  iceHover: "#EBF2FF",
  iceMuted: "#DEEAFF",
  white: "#FFFFFF",
  slateMuted: "#7E8A9E",
  slateInk: "#434955",
  inkDark: "#191C22",
} as const;

export const TAPFLOW_MARK_VIEWBOX = "0 0 100 100";

/**
 * Exact normalized geometric interlocking twin-chevron paths traced from TapFlow's Stitch emblem.
 */
export const TAPFLOW_MARK_PATHS = [
  "M 56.47 43.49 L 73.23 67.04 L 85.01 58.65 L 59.86 23.34 L 36.32 40.1 L 44.7 51.87 Z",
  "M 43.6 56.46 L 26.8 32.86 L 15 41.26 L 40.2 76.66 L 63.8 59.86 L 55.4 48.06 Z",
] as const;

export const TAPFLOW_BADGE_RADIUS = 22;

const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PAID_WHITE_LABEL_PLANS = new Set(["pro", "agency"]);

/**
 * Escapes XML / HTML special characters in creator or system-supplied strings.
 */
export function escapeBrandXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Validates strict `#RGB` or `#RRGGBB` colors before interpolating into SVGs or email HTML.
 */
export function sanitizeHexColor(rawHex: string | undefined, fallbackHex: string): string {
  if (!rawHex) return fallbackHex;
  const trimmed = rawHex.trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed : fallbackHex;
}

export interface TapFlowBadgeSvgOptions {
  x?: number;
  y?: number;
  size: number;
  bgHex?: string;
  glyphHex?: string;
  rx?: number;
}

/**
 * Renders a self-contained SVG badge containing TapFlow's twin-chevron emblem for Story exports.
 */
export function renderTapFlowBadgeSvgString(opts: TapFlowBadgeSvgOptions): string {
  const safeSize = Number.isFinite(opts.size) && opts.size > 0 ? Math.round(opts.size) : 32;
  const safeX = Number.isFinite(opts.x) ? Math.round(opts.x!) : 0;
  const safeY = Number.isFinite(opts.y) ? Math.round(opts.y!) : 0;
  const safeRx =
    typeof opts.rx === "number" && Number.isFinite(opts.rx) && opts.rx >= 0
      ? opts.rx
      : TAPFLOW_BADGE_RADIUS;
  const safeBg = sanitizeHexColor(opts.bgHex, TAPFLOW_COLORS.cobaltDeep);
  const safeGlyph = sanitizeHexColor(opts.glyphHex, TAPFLOW_COLORS.iceLight);

  return `<svg x="${safeX}" y="${safeY}" width="${safeSize}" height="${safeSize}" viewBox="${TAPFLOW_MARK_VIEWBOX}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="100" height="100" rx="${safeRx}" fill="${safeBg}"/>
  <path d="${TAPFLOW_MARK_PATHS[0]}" fill="${safeGlyph}"/>
  <path d="${TAPFLOW_MARK_PATHS[1]}" fill="${safeGlyph}"/>
</svg>`;
}

/**
 * Renders an inline-styled HTML header block ready for transactional emails and GST receipts.
 */
export function renderEmailBrandHeaderHtml(opts?: { subtitle?: string }): string {
  const subtitle = opts?.subtitle?.trim() || "Direct Creator Receipt · 0% Platform Fee";
  const escapedSubtitle = escapeBrandXml(subtitle);

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;background:${TAPFLOW_COLORS.cobaltDeep};border-radius:16px 16px 0 0;">
  <tr>
    <td style="padding:20px 24px;">
      <table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
        <tr>
          <td style="vertical-align:middle;padding-right:12px;">
            <svg width="32" height="32" viewBox="${TAPFLOW_MARK_VIEWBOX}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="TapFlow">
              <rect width="100" height="100" rx="${TAPFLOW_BADGE_RADIUS}" fill="${TAPFLOW_COLORS.iceLight}" fill-opacity="0.14"/>
              <path d="${TAPFLOW_MARK_PATHS[0]}" fill="${TAPFLOW_COLORS.iceLight}"/>
              <path d="${TAPFLOW_MARK_PATHS[1]}" fill="${TAPFLOW_COLORS.iceLight}"/>
            </svg>
          </td>
          <td style="vertical-align:middle;font-family:Plus Jakarta Sans,system-ui,-apple-system,Segoe UI,sans-serif;">
            <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:${TAPFLOW_COLORS.white};line-height:1.15;">${TAPFLOW_BRAND.name}</div>
            <div style="font-size:12px;font-weight:500;color:${TAPFLOW_COLORS.iceTint};margin-top:2px;line-height:1.3;">${escapedSubtitle}</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

export interface BrandAttributionInput {
  planTier?: string | null;
  hideBrandBadge?: boolean | null;
}

export interface BrandAttributionState {
  showBadge: boolean;
  canHideBadge: boolean;
}

/**
 * Resolves storefront co-branding visibility: Free tiers keep TapFlow attribution,
 * while Pro and Agency plans may enable white-label mode.
 */
export function resolveBrandAttribution(input: BrandAttributionInput): BrandAttributionState {
  const normalizedPlan = typeof input.planTier === "string" ? input.planTier.trim().toLowerCase() : "";
  const canHideBadge = PAID_WHITE_LABEL_PLANS.has(normalizedPlan);
  const showBadge = canHideBadge ? input.hideBrandBadge !== true : true;
  return { showBadge, canHideBadge };
}
