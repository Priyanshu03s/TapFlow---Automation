import fs from "node:fs/promises";
import path from "node:path";
import { signHmacToken, verifyHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";

const DOWNLOAD_TOKEN_PREFIX = "dl1";
const DEFAULT_DOWNLOAD_TTL_SECONDS = 300;
const SAFE_ASSET_KEY_RE = /^[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._-]+)*$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

export interface StorageAdapterOptions {
  uploadDir?: string;
  signingSecret?: string;
}

export interface SaveAssetResult {
  assetKey: string;
  sizeBytes: number;
}

export interface IssueSignedDownloadInput {
  assetKey: string;
  orderId: string;
  buyerEmail: string;
  ttlSeconds?: number;
}

export interface SignedDownloadResult {
  token: string;
  downloadPath: string;
  expiresAtEpoch: number;
}

export interface VerifiedAssetReadResult {
  assetKey: string;
  orderId: string;
  buyerEmail: string;
  content: Buffer;
}

export interface AssetStorageAdapter {
  saveAsset(assetKey: string, content: Buffer | Uint8Array): Promise<SaveAssetResult>;
  issueSignedDownloadPath(input: IssueSignedDownloadInput): SignedDownloadResult;
  verifyAndReadAsset(token: string): Promise<VerifiedAssetReadResult>;
}

interface DownloadTokenPayload {
  assetKey: string;
  orderId: string;
  buyerEmail: string;
  expiresAtEpoch: number;
}

/**
 * Verifies that `candidatePath` stays strictly inside `rootPath` (or equals it when `allowEqual` is true).
 */
function assertContainedPath(
  rootPath: string,
  candidatePath: string,
  allowEqual = false
): void {
  const relative = path.relative(rootPath, candidatePath);
  const escapesRoot =
    relative === ".." ||
    relative.split(/[\\/]/)[0] === ".." ||
    path.isAbsolute(relative);
  if (escapesRoot || (!allowEqual && !relative)) {
    throw new Error("Invalid asset key: resolved path escapes upload directory");
  }
}

/**
 * Validates that `assetKey` is a clean forward-slash relative path and strictly stays inside `uploadDir`.
 */
export function resolveSafeAssetPath(uploadDir: string, assetKey: string): string {
  if (typeof uploadDir !== "string" || !uploadDir.trim()) {
    throw new Error("Invalid upload directory");
  }
  if (
    typeof assetKey !== "string" ||
    !assetKey ||
    assetKey.includes("\0") ||
    assetKey.includes("\\") ||
    assetKey.startsWith("/") ||
    assetKey.includes(":") ||
    !SAFE_ASSET_KEY_RE.test(assetKey)
  ) {
    throw new Error("Invalid asset key: must use clean relative path segments");
  }

  const segments = assetKey.split("/");
  if (segments.some((segment) => segment === "." || segment === "..")) {
    throw new Error("Invalid asset key: path traversal segments are not allowed");
  }

  const resolvedRoot = path.resolve(uploadDir);
  const resolvedTarget = path.resolve(resolvedRoot, ...segments);
  assertContainedPath(resolvedRoot, resolvedTarget, false);

  return resolvedTarget;
}

async function resolveNearestExistingRealDir(dirPath: string): Promise<string> {
  let current = dirPath;
  while (true) {
    try {
      return await fs.realpath(current);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
      const parent = path.dirname(current);
      if (parent === current) {
        throw new Error("Invalid asset key: upload directory does not exist");
      }
      current = parent;
    }
  }
}

async function assertSafeWriteTarget(baseDir: string, targetPath: string): Promise<string> {
  await fs.mkdir(baseDir, { recursive: true });
  const realBase = await fs.realpath(baseDir);

  const realNearestDir = await resolveNearestExistingRealDir(path.dirname(targetPath));
  assertContainedPath(realBase, realNearestDir, true);

  try {
    const existingStat = await fs.lstat(targetPath);
    if (existingStat.isSymbolicLink()) {
      throw new Error("Invalid asset key: symlink target is not permitted");
    }
    const realTarget = await fs.realpath(targetPath);
    assertContainedPath(realBase, realTarget, false);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
  }

  return realBase;
}

function parseVerifiedDownloadToken(token: string, signingSecret: string): DownloadTokenPayload {
  if (typeof token !== "string") {
    throw new Error("Invalid download token signature");
  }

  const parts = token.split(".");
  const [prefix, encodedPayload, signatureHex] = parts;
  if (
    parts.length !== 3 ||
    prefix !== DOWNLOAD_TOKEN_PREFIX ||
    !encodedPayload ||
    !BASE64URL_RE.test(encodedPayload) ||
    !signatureHex
  ) {
    throw new Error("Invalid or malformed download token signature");
  }

  if (!verifyHmacToken(`${prefix}.${encodedPayload}`, signatureHex, signingSecret)) {
    throw new Error("Invalid download token signature");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    throw new Error("Invalid download token payload");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid download token payload");
  }

  const candidate = parsed as Record<string, unknown>;
  if (
    typeof candidate.assetKey !== "string" ||
    typeof candidate.orderId !== "string" ||
    !candidate.orderId.trim() ||
    typeof candidate.buyerEmail !== "string" ||
    !candidate.buyerEmail.trim() ||
    typeof candidate.expiresAtEpoch !== "number" ||
    !Number.isInteger(candidate.expiresAtEpoch)
  ) {
    throw new Error("Invalid download token payload");
  }

  return {
    assetKey: candidate.assetKey,
    orderId: candidate.orderId,
    buyerEmail: candidate.buyerEmail,
    expiresAtEpoch: candidate.expiresAtEpoch,
  };
}

/**
 * Creates a local filesystem asset storage vault guarded by strict path containment and HMAC-signed URLs.
 */
export function createStorageAdapter(options?: StorageAdapterOptions): AssetStorageAdapter {
  if (options?.uploadDir !== undefined && !options.uploadDir.trim()) {
    throw new Error("Invalid upload directory");
  }
  if (options?.signingSecret !== undefined && !options.signingSecret.trim()) {
    throw new Error("Invalid signing secret");
  }

  const needsEnv = options?.uploadDir === undefined || options?.signingSecret === undefined;
  const env = needsEnv ? loadEnvConfig() : null;
  const baseDir = path.resolve(options?.uploadDir?.trim() ?? env!.uploadDir);
  const signingSecret = options?.signingSecret?.trim() ?? env!.authSecret;

  return {
    async saveAsset(assetKey, content) {
      const targetPath = resolveSafeAssetPath(baseDir, assetKey);
      const realBase = await assertSafeWriteTarget(baseDir, targetPath);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      const realParentDir = await fs.realpath(path.dirname(targetPath));
      assertContainedPath(realBase, realParentDir, true);
      await fs.writeFile(targetPath, content);
      return {
        assetKey,
        sizeBytes: content.byteLength,
      };
    },

    issueSignedDownloadPath(input) {
      resolveSafeAssetPath(baseDir, input.assetKey);

      const cleanOrderId = input.orderId.trim();
      const cleanBuyerEmail = input.buyerEmail.trim();
      if (!cleanOrderId || !cleanBuyerEmail) {
        throw new Error("Invalid download token metadata: orderId and buyerEmail are required");
      }

      const rawTtl = input.ttlSeconds ?? DEFAULT_DOWNLOAD_TTL_SECONDS;
      if (!Number.isInteger(rawTtl) || rawTtl <= 0) {
        throw new Error("Invalid ttlSeconds: must be a positive integer");
      }

      const expiresAtEpoch = Math.floor(Date.now() / 1000) + rawTtl;
      const payload: DownloadTokenPayload = {
        assetKey: input.assetKey,
        orderId: cleanOrderId,
        buyerEmail: cleanBuyerEmail,
        expiresAtEpoch,
      };
      const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
      const signatureHex = signHmacToken(`${DOWNLOAD_TOKEN_PREFIX}.${encodedPayload}`, signingSecret);
      const token = `${DOWNLOAD_TOKEN_PREFIX}.${encodedPayload}.${signatureHex}`;

      return {
        token,
        downloadPath: `/api/entitlements/${encodeURIComponent(token)}`,
        expiresAtEpoch,
      };
    },

    async verifyAndReadAsset(token) {
      const payload = parseVerifiedDownloadToken(token, signingSecret);
      const nowEpoch = Math.floor(Date.now() / 1000);
      if (!(payload.expiresAtEpoch > nowEpoch)) {
        throw new Error("Download token has expired");
      }

      const safePath = resolveSafeAssetPath(baseDir, payload.assetKey);
      const realBase = await fs.realpath(baseDir);
      const realTarget = await fs.realpath(safePath);
      assertContainedPath(realBase, realTarget, false);

      const content = await fs.readFile(realTarget);

      return {
        assetKey: payload.assetKey,
        orderId: payload.orderId,
        buyerEmail: payload.buyerEmail,
        content,
      };
    },
  };
}
