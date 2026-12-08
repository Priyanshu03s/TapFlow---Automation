import { signHmacToken, verifyHmacToken } from "@/lib/crypto";
import { UserFacingError } from "@/lib/errors";

const SECRET_TOKEN_PREFIX = "dm1";
const BPS_SCALE = 10_000;
const MAX_AMOUNT_MINOR = 100_000_000;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const HEX_SHA256_REGEX = /^[0-9a-fA-F]{64}$/;

export type SupportedCurrency = "INR" | "USD";
export type QuotePriceSource = "dm_secret" | "geo_ppp" | "base" | "pwyw";
export type GstSupplyType = "exempt" | "intra_state" | "inter_state";

export interface SecretOfferTokenInput {
  productId: string;
  offerMinor: number;
  currency: SupportedCurrency;
  expiresAtEpoch: number;
}

export interface SecretOfferPayload {
  productId: string;
  offerMinor: number;
  currency: SupportedCurrency;
  expiresAtEpoch: number;
}

export interface PriceableOffer {
  id: string;
  priceMinor: number;
  currency: string;
  geoPppUsdMinor?: number | null;
  pwywMinMinor?: number | null;
  taxRateBps?: number | null;
  bumpProductId?: string | null;
  bumpDiscountBps?: number | null;
}

export interface ResolveOfferPriceInput {
  product: PriceableOffer;
  countryCode?: string | null;
  secretToken?: string | null;
  pwywCustomMinor?: number | null;
  bumpProduct?: PriceableOffer | null;
  includeBump?: boolean;
  secret: string;
}

export interface ResolvedCheckoutQuote {
  unitMinor: number;
  bumpMinor: number;
  grossMinor: number;
  currency: SupportedCurrency;
  priceSource: QuotePriceSource;
}

export interface ComputeGstBreakdownInput {
  grossInclusiveMinor: number;
  taxRateBps: number;
  sellerStateCode?: string | null;
  buyerStateCode?: string | null;
}

export interface GstBreakdown {
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  taxMinor: number;
  taxRateBps: number;
  supplyType: GstSupplyType;
}

function assertNonNegativeInteger(value: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new UserFacingError(`${label} must be a non-negative integer`);
  }
  return value;
}

function assertBps(value: number, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > BPS_SCALE) {
    throw new UserFacingError(`${label} must be an integer between 0 and ${BPS_SCALE}`);
  }
  return value;
}

function normalizeCurrency(currency: string): SupportedCurrency {
  const normalized = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  if (normalized === "INR" || normalized === "USD") {
    return normalized;
  }
  throw new UserFacingError(`Unsupported currency: ${String(currency)}`);
}

function isGeoPppEligible(
  countryCode?: string | null,
  geoPppUsdMinor?: number | null
): geoPppUsdMinor is number {
  const normalizedCountry = countryCode?.trim().toUpperCase() ?? "";
  return (
    normalizedCountry.length > 0 &&
    normalizedCountry !== "IN" &&
    typeof geoPppUsdMinor === "number" &&
    Number.isInteger(geoPppUsdMinor) &&
    geoPppUsdMinor >= 0
  );
}

function validateOfferAmounts(offer: PriceableOffer): void {
  assertNonNegativeInteger(offer.priceMinor, "Offer price");
  normalizeCurrency(offer.currency);
  if (offer.geoPppUsdMinor != null) {
    assertNonNegativeInteger(offer.geoPppUsdMinor, "Geo-PPP price");
  }
  if (offer.pwywMinMinor != null) {
    assertNonNegativeInteger(offer.pwywMinMinor, "PWYW minimum");
  }
  if (offer.bumpDiscountBps != null) {
    assertBps(offer.bumpDiscountBps, "Bump discount");
  }
}

/**
 * Signs an expiring DM Secret Offer token (`dm1.<base64url>.<sigHex>`) using HMAC-SHA256.
 */
export function createSecretOfferToken(input: SecretOfferTokenInput, secret: string): string {
  const productId = typeof input.productId === "string" ? input.productId.trim() : "";
  if (!productId) {
    throw new UserFacingError("Product ID is required for secret offer token");
  }
  if (input.currency !== "INR" && input.currency !== "USD") {
    throw new UserFacingError(`Unsupported currency for secret offer token: ${String(input.currency)}`);
  }
  if (typeof secret !== "string" || !secret.trim()) {
    throw new UserFacingError("Signing secret is required");
  }

  const offerMinor = assertNonNegativeInteger(input.offerMinor, "Offer amount");
  const expiresAtEpoch = assertNonNegativeInteger(input.expiresAtEpoch, "Expiry timestamp");

  const payload: SecretOfferPayload = {
    productId,
    offerMinor,
    currency: input.currency,
    expiresAtEpoch,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signedPrefixAndPayload = `${SECRET_TOKEN_PREFIX}.${encodedPayload}`;
  const signatureHex = signHmacToken(signedPrefixAndPayload, secret);

  return `${signedPrefixAndPayload}.${signatureHex}`;
}

/**
 * Verifies a signed DM Secret Offer token in constant time and enforces expiration.
 * Returns `null` when the token is malformed, tampered, invalid, or expired.
 */
export function verifySecretOfferToken(token: string, secret: string): SecretOfferPayload | null {
  if (typeof token !== "string" || typeof secret !== "string" || !secret.trim()) {
    return null;
  }
  if (!token || token !== token.trim()) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  const [prefix, encodedPayload, signatureHex] = parts;
  if (
    prefix !== SECRET_TOKEN_PREFIX ||
    !encodedPayload ||
    !BASE64URL_REGEX.test(encodedPayload) ||
    !signatureHex ||
    !HEX_SHA256_REGEX.test(signatureHex)
  ) {
    return null;
  }

  const signedPrefixAndPayload = `${SECRET_TOKEN_PREFIX}.${encodedPayload}`;
  if (!verifyHmacToken(signedPrefixAndPayload, signatureHex, secret)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const candidate = parsed as Partial<SecretOfferPayload>;
  const productId = typeof candidate.productId === "string" ? candidate.productId.trim() : "";
  if (
    !productId ||
    typeof candidate.offerMinor !== "number" ||
    !Number.isInteger(candidate.offerMinor) ||
    candidate.offerMinor < 0 ||
    (candidate.currency !== "INR" && candidate.currency !== "USD") ||
    typeof candidate.expiresAtEpoch !== "number" ||
    !Number.isInteger(candidate.expiresAtEpoch) ||
    candidate.expiresAtEpoch < 0
  ) {
    return null;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  if (candidate.expiresAtEpoch <= nowEpoch) {
    return null;
  }

  return {
    productId,
    offerMinor: candidate.offerMinor,
    currency: candidate.currency,
    expiresAtEpoch: candidate.expiresAtEpoch,
  };
}

function resolvePrimaryOfferQuote(
  input: ResolveOfferPriceInput
): { unitMinor: number; currency: SupportedCurrency; priceSource: QuotePriceSource } {
  const { product, countryCode, secretToken, pwywCustomMinor, secret } = input;

  const verifiedToken = secretToken ? verifySecretOfferToken(secretToken, secret) : null;
  if (verifiedToken && verifiedToken.productId === product.id) {
    return {
      unitMinor: verifiedToken.offerMinor,
      currency: verifiedToken.currency,
      priceSource: "dm_secret",
    };
  }

  const productCurrency = normalizeCurrency(product.currency);
  if (product.pwywMinMinor != null && pwywCustomMinor != null) {
    if (
      typeof pwywCustomMinor !== "number" ||
      !Number.isSafeInteger(pwywCustomMinor) ||
      pwywCustomMinor > MAX_AMOUNT_MINOR
    ) {
      throw new UserFacingError(
        `Custom PWYW amount must be an integer between ${product.pwywMinMinor} and ${MAX_AMOUNT_MINOR}`
      );
    }
    if (pwywCustomMinor < product.pwywMinMinor) {
      throw new UserFacingError(
        `Custom amount must be at least the minimum of ${product.pwywMinMinor}`
      );
    }
    return {
      unitMinor: pwywCustomMinor,
      currency: productCurrency,
      priceSource: "pwyw",
    };
  }

  if (isGeoPppEligible(countryCode, product.geoPppUsdMinor)) {
    return {
      unitMinor: product.geoPppUsdMinor,
      currency: "USD",
      priceSource: "geo_ppp",
    };
  }

  return {
    unitMinor: product.priceMinor,
    currency: productCurrency,
    priceSource: "base",
  };
}

function resolveBumpMinor(
  product: PriceableOffer,
  bumpProduct: PriceableOffer,
  resolvedCurrency: SupportedCurrency,
  countryCode?: string | null
): number {
  const configuredBumpId = product.bumpProductId?.trim();
  if (!configuredBumpId || configuredBumpId !== bumpProduct.id) {
    throw new UserFacingError("Selected order bump does not match product configuration");
  }

  validateOfferAmounts(bumpProduct);

  let bumpBaseMinor = bumpProduct.priceMinor;
  let bumpCurrency: SupportedCurrency = normalizeCurrency(bumpProduct.currency);
  if (resolvedCurrency === "USD" && isGeoPppEligible(countryCode, bumpProduct.geoPppUsdMinor)) {
    bumpBaseMinor = bumpProduct.geoPppUsdMinor;
    bumpCurrency = "USD";
  }

  if (bumpCurrency !== resolvedCurrency) {
    throw new UserFacingError(
      `Order bump currency (${bumpCurrency}) does not match checkout currency (${resolvedCurrency})`
    );
  }

  const bumpDiscountBps = assertBps(product.bumpDiscountBps ?? 0, "Bump discount");
  const discountMinor = Math.floor((bumpBaseMinor * bumpDiscountBps) / BPS_SCALE);
  return bumpBaseMinor - discountMinor;
}

/**
 * Resolves authoritative server-side checkout pricing with strict precedence:
 * `DM Secret` > `Geo-PPP` > `Base`, optional `PWYW` minimum floor, and 1-click Order Bump discount.
 */
export function resolveOfferPrice(input: ResolveOfferPriceInput): ResolvedCheckoutQuote {
  validateOfferAmounts(input.product);

  const primary = resolvePrimaryOfferQuote(input);
  let bumpMinor = 0;
  if (input.includeBump) {
    if (!input.product.bumpProductId?.trim()) {
      throw new UserFacingError("Order bump is not configured for this product");
    }
    if (!input.bumpProduct) {
      throw new UserFacingError("Order bump product is required when includeBump is enabled");
    }
    bumpMinor = resolveBumpMinor(
      input.product,
      input.bumpProduct,
      primary.currency,
      input.countryCode
    );
  }

  return {
    unitMinor: primary.unitMinor,
    bumpMinor,
    grossMinor: primary.unitMinor + bumpMinor,
    currency: primary.currency,
    priceSource: primary.priceSource,
  };
}

/**
 * Computes an exact tax-inclusive GST breakdown (`CGST + SGST` for intra-state or `IGST` for inter-state)
 * while maintaining the exact reconciliation invariant `taxableMinor + cgstMinor + sgstMinor + igstMinor === grossInclusiveMinor`.
 */
export function computeGstBreakdown(input: ComputeGstBreakdownInput): GstBreakdown {
  const grossInclusiveMinor = assertNonNegativeInteger(input.grossInclusiveMinor, "Gross amount");
  const taxRateBps = assertBps(input.taxRateBps, "Tax rate");

  if (taxRateBps === 0) {
    return {
      taxableMinor: grossInclusiveMinor,
      cgstMinor: 0,
      sgstMinor: 0,
      igstMinor: 0,
      taxMinor: 0,
      taxRateBps: 0,
      supplyType: "exempt",
    };
  }

  const taxableMinor = Math.round((grossInclusiveMinor * BPS_SCALE) / (BPS_SCALE + taxRateBps));
  const taxMinor = grossInclusiveMinor - taxableMinor;

  const sellerState = input.sellerStateCode?.trim().toUpperCase() ?? "";
  const buyerState = input.buyerStateCode?.trim().toUpperCase() ?? "";
  const isIntraState = sellerState.length > 0 && buyerState.length > 0 && sellerState === buyerState;

  if (isIntraState) {
    const cgstMinor = Math.floor(taxMinor / 2);
    const sgstMinor = taxMinor - cgstMinor;
    return {
      taxableMinor,
      cgstMinor,
      sgstMinor,
      igstMinor: 0,
      taxMinor,
      taxRateBps,
      supplyType: "intra_state",
    };
  }

  return {
    taxableMinor,
    cgstMinor: 0,
    sgstMinor: 0,
    igstMinor: taxMinor,
    taxMinor,
    taxRateBps,
    supplyType: "inter_state",
  };
}
