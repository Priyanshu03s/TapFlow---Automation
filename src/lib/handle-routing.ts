import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";

/**
 * Parses a dynamic `[handle]` route segment in Next.js App Router.
 * Enforces a leading `@` after `decodeURIComponent` and rejects reserved or malformed handles.
 */
export function parseStorefrontHandleParam(rawParam: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawParam);
  } catch {
    return null;
  }

  if (!decoded.startsWith("@") || decoded.startsWith("@@")) {
    return null;
  }

  if (isReservedHandle(decoded)) {
    return null;
  }

  return decoded;
}

export type HandleValidationResult =
  | { ok: true; normalized: string }
  | { ok: false; reason: string };

/**
 * Validates a handle entered in the marketing Hero claim input.
 */
export function validateClaimHandle(rawInput: string): HandleValidationResult {
  const normalized = normalizeHandle(rawInput);
  if (!normalized) {
    return { ok: false, reason: "Enter at least 2 letters or numbers for your handle." };
  }
  if (normalized.length < 2) {
    return { ok: false, reason: "Handle must be at least 2 characters." };
  }
  if (!/^[a-z0-9][a-z0-9-_]{1,38}$/.test(normalized)) {
    return {
      ok: false,
      reason: "Use lowercase letters, numbers, hyphens, or underscores starting with a letter or number.",
    };
  }
  if (isReservedHandle(normalized)) {
    return { ok: false, reason: "This handle is reserved on TapFlow." };
  }
  return { ok: true, normalized };
}

/**
 * Builds the Next.js App Router signup destination URL for a claimed handle.
 */
export function buildClaimHandleHref(rawInput: string): string {
  const result = validateClaimHandle(rawInput);
  if (!result.ok) {
    return "/signup";
  }
  return `/signup?handle=${encodeURIComponent(result.normalized)}`;
}
