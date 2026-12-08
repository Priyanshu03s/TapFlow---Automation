import crypto from "node:crypto";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { UserFacingError } from "@/lib/errors";
import {
  CHANNEL_KINDS,
  type ChannelKind,
  type ChannelSecretsPayload,
  type MaskedChannelConnectionDto,
} from "./types";

const STRING_SECRET_KEYS = [
  "accessToken",
  "appSecret",
  "verifyToken",
  "botSecretToken",
] as const;

export interface ChannelConnectionRowLike {
  id: string;
  workspaceId: string;
  channel: string;
  externalAccountId: string;
  encryptedToken?: string | null;
  webhookSecretHash?: string | null;
  status: string;
  createdAt: Date;
}

export interface ChannelConnectionSummaryInput {
  hasAccessToken?: boolean;
  hasWebhookSecret?: boolean;
  operatorChatIdsCount?: number;
}

function assertValidOperatorChatIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    throw new UserFacingError("operatorChatIds must be an array of positive integers");
  }

  const deduped: number[] = [];
  const seen = new Set<number>();

  for (const item of raw) {
    if (
      typeof item !== "number" ||
      !Number.isFinite(item) ||
      !Number.isSafeInteger(item) ||
      item <= 0
    ) {
      throw new UserFacingError(
        "Each Telegram operatorChatId must be a positive finite integer"
      );
    }
    if (!seen.has(item)) {
      seen.add(item);
      deduped.push(item);
    }
  }

  return deduped;
}

function normalizeChannelSecrets(raw: unknown): ChannelSecretsPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new UserFacingError("Channel secrets payload must be a plain object");
  }

  const record = raw as Record<string, unknown>;
  const normalized: ChannelSecretsPayload = {};

  for (const key of STRING_SECRET_KEYS) {
    const val = record[key];
    if (val === undefined) continue;
    if (typeof val !== "string") {
      throw new UserFacingError(`Channel secret field '${key}' must be a string`);
    }
    const trimmed = val.trim();
    if (trimmed.length > 0) {
      normalized[key] = trimmed;
    }
  }

  if (record.operatorChatIds !== undefined) {
    normalized.operatorChatIds = assertValidOperatorChatIds(record.operatorChatIds);
  }

  return normalized;
}

function parseChannelKind(rawChannel: string): ChannelKind {
  if ((CHANNEL_KINDS as readonly string[]).includes(rawChannel)) {
    return rawChannel as ChannelKind;
  }
  throw new UserFacingError(`Unsupported channel kind: ${rawChannel}`);
}

/**
 * Validates, trims, and encrypts channel credential secrets at rest using AES-256-GCM.
 */
export function encryptChannelSecrets(
  payload: ChannelSecretsPayload,
  encryptionKey: string
): string {
  const normalized = normalizeChannelSecrets(payload);
  return encryptSecret(JSON.stringify(normalized), encryptionKey);
}

/**
 * Decrypts and validates an encrypted channel secrets payload from the channel vault.
 */
export function decryptChannelSecrets(
  cipher: string,
  encryptionKey: string
): ChannelSecretsPayload {
  const plaintext = decryptSecret(cipher, encryptionKey);
  let parsed: unknown;
  try {
    parsed = JSON.parse(plaintext);
  } catch {
    throw new Error("Decrypted channel secrets payload is not valid JSON");
  }
  return normalizeChannelSecrets(parsed);
}

/**
 * Computes a deterministic non-reversible SHA-256 hex digest for webhook secret indexing.
 */
export function hashChannelWebhookSecret(secret: string): string {
  if (typeof secret !== "string" || !secret.trim()) {
    throw new UserFacingError("Webhook secret is required");
  }
  return crypto.createHash("sha256").update(secret.trim(), "utf8").digest("hex");
}

/**
 * Safely merges partial credential updates into an existing encrypted vault payload
 * without wiping omitted or blank secret fields (such as `appSecret` or `botSecretToken`).
 */
export function mergeChannelSecrets(
  existingCipher: string | null | undefined,
  incoming: Partial<ChannelSecretsPayload>,
  encryptionKey: string
): string {
  const base: ChannelSecretsPayload =
    existingCipher && existingCipher.trim().length > 0
      ? decryptChannelSecrets(existingCipher, encryptionKey)
      : {};

  const incomingNormalized = normalizeChannelSecrets(incoming);
  const merged: ChannelSecretsPayload = { ...base };

  for (const key of STRING_SECRET_KEYS) {
    if (incomingNormalized[key] !== undefined) {
      merged[key] = incomingNormalized[key];
    }
  }

  if (incomingNormalized.operatorChatIds !== undefined) {
    merged.operatorChatIds = incomingNormalized.operatorChatIds;
  }

  return encryptChannelSecrets(merged, encryptionKey);
}

function isConnectionSummaryInput(
  summary: ChannelSecretsPayload | ChannelConnectionSummaryInput
): summary is ChannelConnectionSummaryInput {
  return (
    "hasAccessToken" in summary ||
    "hasWebhookSecret" in summary ||
    "operatorChatIdsCount" in summary
  );
}

/**
 * Maps a persisted channel connection row into a strict UI-safe DTO with zero raw secrets.
 */
export function maskChannelConnection(
  row: ChannelConnectionRowLike,
  decryptedSummary?: ChannelSecretsPayload | ChannelConnectionSummaryInput
): MaskedChannelConnectionDto {
  const hasStoredCipher = Boolean(row.encryptedToken && row.encryptedToken.trim().length > 0);
  const hasStoredHash = Boolean(row.webhookSecretHash && row.webhookSecretHash.trim().length > 0);

  let hasAccessToken = hasStoredCipher;
  let hasWebhookSecret = hasStoredHash;
  let operatorChatIdsCount = 0;

  if (decryptedSummary) {
    if (isConnectionSummaryInput(decryptedSummary)) {
      hasAccessToken = decryptedSummary.hasAccessToken ?? hasStoredCipher;
      hasWebhookSecret = decryptedSummary.hasWebhookSecret ?? hasStoredHash;
      operatorChatIdsCount = decryptedSummary.operatorChatIdsCount ?? 0;
    } else {
      hasAccessToken = Boolean(decryptedSummary.accessToken?.trim());
      hasWebhookSecret = Boolean(
        decryptedSummary.appSecret?.trim() ||
          decryptedSummary.verifyToken?.trim() ||
          decryptedSummary.botSecretToken?.trim()
      );
      operatorChatIdsCount = Array.isArray(decryptedSummary.operatorChatIds)
        ? decryptedSummary.operatorChatIds.length
        : 0;
    }
  }

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    channel: parseChannelKind(row.channel),
    externalAccountId: row.externalAccountId,
    status: row.status,
    hasAccessToken,
    hasWebhookSecret,
    operatorChatIdsCount,
    createdAt: row.createdAt,
  };
}
