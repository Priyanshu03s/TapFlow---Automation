const RESERVED = new Set([
  "pricing",
  "pricing.md",
  "auto-dm",
  "whatsapp",
  "compare",
  "compare.md",
  "mcp",
  "mcp.md",
  "blog",
  "dashboard",
  "orders",
  "signin",
  "signup",
  "api",
  "admin",
  "about",
  "terms",
  "privacy",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
]);

/**
 * Normalizes a creator handle by trimming whitespace, stripping leading `@` characters, and lowercasing.
 */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

/**
 * Returns true if the handle violates length/character rules or collides with reserved TapFlow platform routes.
 */
export function isReservedHandle(raw: string): boolean {
  const clean = normalizeHandle(raw);
  return clean.length < 2 || !/^[a-z0-9][a-z0-9-_]{1,38}$/.test(clean) || RESERVED.has(clean);
}
