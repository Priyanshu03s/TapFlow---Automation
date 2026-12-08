import { signHmacToken, verifyHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";

const SAFE_COOKIE_SUFFIX_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Returns the workspace-scoped attribution cookie name (`tf_attr_<id>`).
 */
export function getAttributionCookieName(workspaceId: string): string {
  const safeSuffix = workspaceId.replace(SAFE_COOKIE_SUFFIX_RE, "");
  return safeSuffix ? `tf_attr_${safeSuffix}` : "tf_attr";
}

/**
 * Returns the order-scoped buyer capability cookie name (`tf_ord_<id>`).
 */
export function getOrderCookieName(orderId: string): string {
  const safeSuffix = orderId.replace(SAFE_COOKIE_SUFFIX_RE, "");
  return safeSuffix ? `tf_ord_${safeSuffix}` : "tf_ord";
}

/**
 * Extracts a single named cookie value from an HTTP `Cookie` header string.
 */
export function parseCookieHeader(
  cookieHeader: string | null | undefined,
  cookieName: string
): string | null {
  if (!cookieHeader || !cookieName) return null;
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key !== cookieName) continue;
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!rawValue) return null;
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

/**
 * Signs an HMAC-SHA256 buyer capability token scoped to an `orderId`.
 */
export function signOrderAccessToken(orderId: string, authSecret?: string): string {
  const secret = authSecret ?? loadEnvConfig().authSecret;
  return signHmacToken(orderId, secret);
}

/**
 * Verifies an order buyer capability token in constant time using `crypto.timingSafeEqual`.
 */
export function verifyOrderAccessToken(
  orderId: string,
  token: string | null | undefined,
  authSecret?: string
): boolean {
  if (!orderId || typeof token !== "string" || !token.trim()) {
    return false;
  }
  const secret = authSecret ?? loadEnvConfig().authSecret;
  return verifyHmacToken(orderId, token.trim(), secret);
}

/**
 * Checks whether an incoming HTTP `Request` carries a valid buyer capability token
 * via either an explicit body/query token or the `HttpOnly` `tf_ord_<orderId>` cookie.
 */
export function hasOrderCapabilityOnRequest(
  req: Request,
  orderId: string,
  explicitToken?: string | null,
  authSecret?: string
): boolean {
  const secret = authSecret ?? loadEnvConfig().authSecret;
  if (explicitToken && verifyOrderAccessToken(orderId, explicitToken, secret)) {
    return true;
  }
  const cookieToken = parseCookieHeader(req.headers.get("cookie"), getOrderCookieName(orderId));
  return verifyOrderAccessToken(orderId, cookieToken, secret);
}
