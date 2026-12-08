import crypto from "node:crypto";

const VAULT_PREFIX = "v1";
const VAULT_INFO = "tapflow:aes-256-gcm:v1";
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const MIN_KEY_SECRET_LENGTH = 16;
const HEX_SHA256_REGEX = /^[0-9a-fA-F]{64}$/;
const BASE64URL_REGEX = /^[A-Za-z0-9_-]*$/;

function deriveVaultKey(keySecret: string, salt: Buffer): Buffer {
  if (!keySecret || !keySecret.trim() || keySecret.trim().length < MIN_KEY_SECRET_LENGTH) {
    throw new Error(
      `Encryption key secret must be at least ${MIN_KEY_SECRET_LENGTH} non-whitespace characters`
    );
  }
  return Buffer.from(crypto.hkdfSync("sha256", keySecret, salt, VAULT_INFO, 32));
}

/**
 * Encrypts sensitive secret payloads at rest using AES-256-GCM with per-record random salt and 96-bit IV.
 */
export function encryptSecret(plaintext: string, keySecret: string): string {
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveVaultKey(keySecret, salt);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    VAULT_PREFIX,
    salt.toString("base64url"),
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * Decrypts and authenticates an AES-256-GCM payload created by `encryptSecret`.
 * Throws if ciphertext, IV, salt, key, or GCM auth tag fails verification.
 */
export function decryptSecret(payload: string, keySecret: string): string {
  const parts = payload.split(".");
  if (
    parts.length !== 5 ||
    parts[0] !== VAULT_PREFIX ||
    parts.slice(1).some((segment) => !BASE64URL_REGEX.test(segment))
  ) {
    throw new Error("Invalid encrypted secret format");
  }

  const salt = Buffer.from(parts[1] ?? "", "base64url");
  const iv = Buffer.from(parts[2] ?? "", "base64url");
  const authTag = Buffer.from(parts[3] ?? "", "base64url");
  const ciphertext = Buffer.from(parts[4] ?? "", "base64url");

  if (
    salt.length !== SALT_BYTES ||
    iv.length !== IV_BYTES ||
    authTag.length !== AUTH_TAG_BYTES
  ) {
    throw new Error("Malformed encrypted secret parameters");
  }

  const key = deriveVaultKey(keySecret, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/**
 * Signs an arbitrary UTF-8 payload using HMAC-SHA256 and returns lowercase hex digest.
 */
export function signHmacToken(payload: string, secret: string): string {
  if (!secret || !secret.trim()) {
    throw new Error("HMAC secret is required");
  }
  return crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function timingSafeHmacEqual(payload: string, actual: Buffer, secret: string): boolean {
  const expected = crypto.createHmac("sha256", secret).update(payload, "utf8").digest();
  if (actual.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

/**
 * Verifies a hex-encoded HMAC-SHA256 signature in constant time using `crypto.timingSafeEqual`.
 * Accepts uppercase or lowercase 64-char hex digests and rejects wrong-length or non-hex inputs.
 */
export function verifyHmacToken(payload: string, signatureHex: string, secret: string): boolean {
  if (!secret || !secret.trim() || typeof signatureHex !== "string") {
    return false;
  }
  const clean = signatureHex.trim();
  if (!HEX_SHA256_REGEX.test(clean)) {
    return false;
  }

  return timingSafeHmacEqual(payload, Buffer.from(clean, "hex"), secret);
}

/**
 * Verifies a Base64-encoded HMAC-SHA256 signature (e.g. Cashfree webhooks) in constant time.
 */
export function verifyHmacBase64(
  payload: string,
  signatureBase64: string,
  secret: string
): boolean {
  if (!secret || !secret.trim() || typeof signatureBase64 !== "string") {
    return false;
  }
  const clean = signatureBase64.trim();
  if (!clean) {
    return false;
  }

  const actual = Buffer.from(clean, "base64");
  if (actual.toString("base64") !== clean) {
    return false;
  }

  return timingSafeHmacEqual(payload, actual, secret);
}

/**
 * Computes a lowercase SHA-256 hex digest of a UTF-8 string.
 */
export function hashSha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}
