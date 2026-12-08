export interface StoryOfferCardInput {
  brandHandle: string;
  title: string;
  priceFormatted: string;
  accentHex?: string;
}

const DEFAULT_ACCENT_HEX = "#2F45FF";
const SAFE_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/**
 * Escapes all XML special characters in creator-supplied text before SVG interpolation.
 */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeAccentHex(accentHex?: string): string {
  if (!accentHex) return DEFAULT_ACCENT_HEX;
  const trimmed = accentHex.trim();
  return SAFE_HEX_COLOR_RE.test(trimmed) ? trimmed : DEFAULT_ACCENT_HEX;
}

function truncateWithEllipsis(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  if (maxChars <= 3) return value.slice(0, maxChars);
  return `${value.slice(0, maxChars - 3).trimEnd()}...`;
}

function normalizeHandleDisplay(rawHandle: string): string {
  const trimmed = rawHandle.trim();
  if (!trimmed) return "@creator";
  const withAt = trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
  return truncateWithEllipsis(withAt, 30);
}

function splitOversizedWord(word: string, maxCharsPerLine: number): string[] {
  if (word.length <= maxCharsPerLine) return [word];
  const chunks: string[] = [];
  for (let i = 0; i < word.length; i += maxCharsPerLine) {
    chunks.push(word.slice(i, i + maxCharsPerLine));
  }
  return chunks;
}

function wrapTitleLines(rawTitle: string, maxCharsPerLine = 22, maxLines = 3): string[] {
  const rawWords = rawTitle.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return ["Featured Offer"];

  const words = rawWords.flatMap((word) => splitOversizedWord(word, maxCharsPerLine));
  const lines: string[] = [];
  let index = 0;

  while (index < words.length && lines.length < maxLines - 1) {
    let current = words[index];
    index++;
    while (index < words.length && current.length + 1 + words[index].length <= maxCharsPerLine) {
      current = `${current} ${words[index]}`;
      index++;
    }
    lines.push(current);
  }

  if (index < words.length) {
    lines.push(truncateWithEllipsis(words.slice(index).join(" "), maxCharsPerLine));
  }

  return lines;
}

/**
 * Renders a deterministic, XML-escaped 1080x1920 Story / WhatsApp Promo SVG card.
 * Free of emojis, gradients, and external network assets.
 */
export function renderStoryOfferSvg(input: StoryOfferCardInput): string {
  const safeAccent = sanitizeAccentHex(input.accentHex);
  const handleDisplay = normalizeHandleDisplay(input.brandHandle);
  const escapedHandle = escapeXml(handleDisplay);
  const handlePillWidth = Math.max(260, Math.min(824, handleDisplay.length * 18 + 64));
  const escapedLinkPill = escapeXml(`tapflow.bio/${handleDisplay}`);
  const escapedPrice = escapeXml(input.priceFormatted.trim() || "Free");

  const titleLines = wrapTitleLines(input.title);
  const titleLineElements = titleLines
    .map((line, index) => {
      const y = 760 + index * 96;
      return `    <text x="128" y="${y}" fill="#141418" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="72" font-weight="600" letter-spacing="-1.5">${escapeXml(line)}</text>`;
    })
    .join("\n");

  const priceBlockY = 760 + titleLines.length * 96 + 72;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920" role="img" aria-label="${escapedHandle} offer card">
  <rect width="1080" height="1920" fill="#F8F8FA"/>
  <rect x="64" y="160" width="952" height="1600" rx="40" fill="#FFFFFF" stroke="#E4E5EC" stroke-width="2"/>
  <rect x="64" y="160" width="952" height="16" rx="8" fill="${safeAccent}"/>
  <rect x="128" y="256" width="${handlePillWidth}" height="56" rx="28" fill="#F1F2F6"/>
  <text x="160" y="293" fill="#4B4E5C" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="28" font-weight="500">${escapedHandle}</text>
  <line x1="128" y1="368" x2="952" y2="368" stroke="#ECEEF3" stroke-width="2"/>
  <text x="128" y="616" fill="#636675" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="30" font-weight="500">Digital Offer</text>
${titleLineElements}
  <rect x="128" y="${priceBlockY}" width="824" height="168" rx="24" fill="#F8F8FA" stroke="#E4E5EC" stroke-width="2"/>
  <text x="176" y="${priceBlockY + 62}" fill="#636675" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="26" font-weight="500">Access Price</text>
  <text x="176" y="${priceBlockY + 126}" fill="#141418" font-family="JetBrains Mono, ui-monospace, monospace" font-size="56" font-weight="600">${escapedPrice}</text>
  <rect x="128" y="1520" width="824" height="112" rx="56" fill="${safeAccent}"/>
  <text x="540" y="1588" text-anchor="middle" fill="#FFFFFF" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="34" font-weight="600">${escapedLinkPill}</text>
  <text x="540" y="1696" text-anchor="middle" fill="#636675" font-family="Plus Jakarta Sans, system-ui, -apple-system, sans-serif" font-size="26" font-weight="500">Tap link or reply in DM to get instant access</text>
</svg>`;
}
