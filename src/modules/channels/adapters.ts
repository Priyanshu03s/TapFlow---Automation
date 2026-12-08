import crypto from "node:crypto";
import { verifyHmacToken } from "@/lib/crypto";
import type {
  ChannelDispatchOptions,
  ChannelKind,
  ChannelSecretsPayload,
  DevChannelOutboxRecord,
  DispatchChannelReplyInput,
  DispatchTelegramCallbackAnswerInput,
  DispatchTelegramMessageInput,
  HeaderSource,
  InboundChannelEvent,
  OutboundSendResult,
  TelegramInlineButtonInput,
  TelegramInlineButtonPayload,
  TelegramReplyMarkup,
} from "./types";

const META_SIGNATURE_RE = /^sha256=([0-9a-fA-F]{64})$/;
const MAX_CALLBACK_DATA_BYTES = 64;
const MAX_DEV_OUTBOX_RECORDS = 200;
const META_CUSTOMER_WINDOW_SECONDS = 86_400;
const META_CLOCK_SKEW_SECONDS = 300;
const TELEGRAM_BUTTON_STYLES = new Set(["primary", "success", "danger"]);

const moduleDevChannelOutbox: DevChannelOutboxRecord[] = [];

function getNormalizedHeader(headers: HeaderSource, name: string): string | undefined {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name) ?? undefined;
  }

  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== target) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value[0];
  }
  return undefined;
}

function timingSafeSha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  if (typeof value === "number" && Number.isSafeInteger(value)) {
    return String(value);
  }
  return undefined;
}

function asPositiveInt(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

function normalizeEpochSeconds(raw: unknown, fallbackEpoch?: number): number {
  let numeric: number | undefined;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    numeric = raw;
  } else if (typeof raw === "string" && /^\d+(\.\d+)?$/.test(raw.trim())) {
    numeric = Number(raw.trim());
  }

  if (numeric !== undefined && numeric > 0) {
    // Timestamps >= 1e12 represent Unix milliseconds; convert to epoch seconds.
    return numeric >= 1_000_000_000_000 ? Math.floor(numeric / 1000) : Math.floor(numeric);
  }

  return fallbackEpoch ?? Math.floor(Date.now() / 1000);
}

function parseWebhookJsonObject(rawBody: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new Error("Invalid channel webhook JSON payload");
  }
  const record = asRecord(parsed);
  if (!record) {
    throw new Error("Channel webhook JSON payload must be an object");
  }
  return record;
}

function recordDevOutbox(entry: Omit<DevChannelOutboxRecord, "id" | "createdAtIso">): string {
  const id = `dev_msg_${crypto.randomUUID()}`;
  if (moduleDevChannelOutbox.length >= MAX_DEV_OUTBOX_RECORDS) {
    moduleDevChannelOutbox.shift();
  }
  moduleDevChannelOutbox.push({
    ...entry,
    id,
    createdAtIso: new Date().toISOString(),
  });
  return id;
}

/**
 * Returns a snapshot of outbound channel payloads captured in the offline `$0` dev outbox.
 */
export function getDevChannelOutbox(): readonly DevChannelOutboxRecord[] {
  return moduleDevChannelOutbox.slice();
}

/**
 * Clears all captured records from the in-memory channel dev outbox.
 */
export function clearDevChannelOutbox(): void {
  moduleDevChannelOutbox.length = 0;
}

export interface MetaWebhookChallengeInput {
  mode?: string | null;
  verifyToken?: string | null;
  challenge?: string | null;
  expectedVerifyToken?: string | null;
}

/**
 * Verifies a Meta webhook GET handshake (`hub.mode=subscribe` and constant-time verify token check).
 */
export function verifyMetaWebhookChallenge(
  input: MetaWebhookChallengeInput
): { ok: true; challenge: string } | { ok: false } {
  if (input.mode !== "subscribe") {
    return { ok: false };
  }

  const verifyToken = input.verifyToken ?? "";
  const expectedVerifyToken = input.expectedVerifyToken ?? "";
  const challenge = input.challenge ?? "";

  if (!verifyToken.trim() || !expectedVerifyToken.trim() || !challenge) {
    return { ok: false };
  }

  if (!timingSafeSha256Equal(verifyToken, expectedVerifyToken)) {
    return { ok: false };
  }

  return { ok: true, challenge };
}

export interface VerifyChannelWebhookSignatureInput {
  channel: ChannelKind;
  rawBody: string;
  headers: HeaderSource;
  secrets: ChannelSecretsPayload;
}

/**
 * Verifies inbound webhook authenticity per channel in constant time:
 * - Meta (`whatsapp`, `instagram`, `messenger`): `X-Hub-Signature-256: sha256=<hex>` HMAC-SHA256
 * - Telegram: `X-Telegram-Bot-Api-Secret-Token` constant-time equality
 */
export function verifyChannelWebhookSignature(
  input: VerifyChannelWebhookSignatureInput
): boolean {
  if (input.channel === "telegram") {
    const expectedSecret = input.secrets.botSecretToken ?? "";
    const providedHeader = getNormalizedHeader(input.headers, "X-Telegram-Bot-Api-Secret-Token");
    if (!expectedSecret.trim() || !providedHeader?.trim()) {
      return false;
    }
    return timingSafeSha256Equal(providedHeader, expectedSecret);
  }

  const appSecret = input.secrets.appSecret ?? "";
  if (!appSecret.trim()) {
    return false;
  }

  const signatureHeader = getNormalizedHeader(input.headers, "X-Hub-Signature-256");
  if (!signatureHeader) {
    return false;
  }

  const match = META_SIGNATURE_RE.exec(signatureHeader.trim());
  if (!match?.[1]) {
    return false;
  }

  return verifyHmacToken(input.rawBody, match[1], appSecret);
}

function extractWhatsAppMessageText(msg: Record<string, unknown>): string | undefined {
  const textBody = asNonEmptyString(asRecord(msg.text)?.body);
  if (textBody) return textBody;

  const buttonText = asNonEmptyString(asRecord(msg.button)?.text);
  if (buttonText) return buttonText;

  const interactive = asRecord(msg.interactive);
  if (interactive) {
    const buttonReply = asRecord(interactive.button_reply);
    const listReply = asRecord(interactive.list_reply);
    return (
      asNonEmptyString(buttonReply?.title) ??
      asNonEmptyString(buttonReply?.id) ??
      asNonEmptyString(listReply?.title) ??
      asNonEmptyString(listReply?.id)
    );
  }

  return undefined;
}

function parseWhatsAppEvents(payload: Record<string, unknown>): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];

  for (const rawEntry of asArray(payload.entry)) {
    const entry = asRecord(rawEntry);
    if (!entry) continue;

    for (const rawChange of asArray(entry.changes)) {
      const change = asRecord(rawChange);
      const value = asRecord(change?.value);
      if (!value) continue;

      for (const rawMsg of asArray(value.messages)) {
        const msg = asRecord(rawMsg);
        if (!msg) continue;

        const externalMessageId = asNonEmptyString(msg.id);
        const contactRef = asNonEmptyString(msg.from);
        const text = extractWhatsAppMessageText(msg);
        if (!externalMessageId || !contactRef || !text) continue;

        events.push({
          channel: "whatsapp",
          externalMessageId,
          contactRef,
          text,
          triggerKind: "dm_message",
          timestampEpoch: normalizeEpochSeconds(msg.timestamp),
        });
      }
    }
  }

  return events;
}

function parseMetaMessagingEvents(
  channel: "instagram" | "messenger",
  entry: Record<string, unknown>,
  entryTimeEpoch?: number
): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];

  for (const rawItem of asArray(entry.messaging)) {
    const item = asRecord(rawItem);
    const message = asRecord(item?.message);
    if (!item || !message || message.is_echo === true) continue;

    const externalMessageId = asNonEmptyString(message.mid);
    const contactRef = asNonEmptyString(asRecord(item.sender)?.id);
    const text = asNonEmptyString(message.text);
    if (!externalMessageId || !contactRef || !text) continue;

    events.push({
      channel,
      externalMessageId,
      contactRef,
      text,
      triggerKind: "dm_message",
      timestampEpoch: normalizeEpochSeconds(item.timestamp, entryTimeEpoch),
    });
  }

  return events;
}

function parseInstagramCommentEvents(
  entry: Record<string, unknown>,
  entryTimeEpoch?: number
): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];

  for (const rawChange of asArray(entry.changes)) {
    const change = asRecord(rawChange);
    if (!change || change.field !== "comments") continue;

    const value = asRecord(change.value);
    if (!value) continue;

    const externalMessageId = asNonEmptyString(value.comment_id) ?? asNonEmptyString(value.id);
    const contactRef = asNonEmptyString(asRecord(value.from)?.id);
    const text = asNonEmptyString(value.text);
    const postId = asNonEmptyString(asRecord(value.media)?.id);
    if (!externalMessageId || !contactRef || !text) continue;

    events.push({
      channel: "instagram",
      externalMessageId,
      contactRef,
      text,
      triggerKind: "comment_trigger",
      timestampEpoch: normalizeEpochSeconds(value.timestamp, entryTimeEpoch),
      ...(postId ? { postId } : {}),
    });
  }

  return events;
}

function parseInstagramEvents(payload: Record<string, unknown>): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];

  for (const rawEntry of asArray(payload.entry)) {
    const entry = asRecord(rawEntry);
    if (!entry) continue;
    const entryTimeEpoch = entry.time !== undefined ? normalizeEpochSeconds(entry.time) : undefined;

    events.push(...parseMetaMessagingEvents("instagram", entry, entryTimeEpoch));
    events.push(...parseInstagramCommentEvents(entry, entryTimeEpoch));
  }

  return events;
}

function parseMessengerEvents(payload: Record<string, unknown>): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];

  for (const rawEntry of asArray(payload.entry)) {
    const entry = asRecord(rawEntry);
    if (!entry) continue;
    const entryTimeEpoch = entry.time !== undefined ? normalizeEpochSeconds(entry.time) : undefined;

    events.push(...parseMetaMessagingEvents("messenger", entry, entryTimeEpoch));
  }

  return events;
}

function parseTelegramEvents(payload: Record<string, unknown>): InboundChannelEvent[] {
  const events: InboundChannelEvent[] = [];
  const updateId = asNonEmptyString(payload.update_id);

  const callbackQuery = asRecord(payload.callback_query);
  if (callbackQuery) {
    const callbackId = asNonEmptyString(callbackQuery.id);
    const fromUserId = asPositiveInt(asRecord(callbackQuery.from)?.id);
    const cbMessage = asRecord(callbackQuery.message);
    const chatId = asNonEmptyString(asRecord(cbMessage?.chat)?.id);
    const contactRef = chatId ?? (fromUserId !== undefined ? String(fromUserId) : undefined);
    const callbackData = typeof callbackQuery.data === "string" ? callbackQuery.data : "";

    if (callbackId && contactRef) {
      events.push({
        channel: "telegram",
        externalMessageId: `cbq_${callbackId}`,
        contactRef,
        text: callbackData,
        triggerKind: "telegram_callback",
        timestampEpoch: normalizeEpochSeconds(cbMessage?.date),
        callbackData,
        ...(fromUserId !== undefined ? { telegramFromUserId: fromUserId } : {}),
        telegramCallbackQueryId: callbackId,
      });
    }
  }

  const message = asRecord(payload.message);
  if (message) {
    const messageId = asNonEmptyString(message.message_id);
    const externalMessageId = updateId ?? messageId;
    const fromUserId = asPositiveInt(asRecord(message.from)?.id);
    const chatId = asNonEmptyString(asRecord(message.chat)?.id);
    const contactRef = chatId ?? (fromUserId !== undefined ? String(fromUserId) : undefined);
    const text = asNonEmptyString(message.text);

    if (externalMessageId && contactRef && text) {
      events.push({
        channel: "telegram",
        externalMessageId,
        contactRef,
        text,
        triggerKind: "dm_message",
        timestampEpoch: normalizeEpochSeconds(message.date),
        ...(fromUserId !== undefined ? { telegramFromUserId: fromUserId } : {}),
      });
    }
  }

  return events;
}

/**
 * Parses and normalizes inbound webhook JSON payloads into typed `InboundChannelEvent`s.
 */
export function parseInboundChannelEvents(input: {
  channel: ChannelKind;
  rawBody: string;
}): InboundChannelEvent[] {
  const payload = parseWebhookJsonObject(input.rawBody);

  switch (input.channel) {
    case "whatsapp":
      return parseWhatsAppEvents(payload);
    case "instagram":
      return parseInstagramEvents(payload);
    case "messenger":
      return parseMessengerEvents(payload);
    case "telegram":
      return parseTelegramEvents(payload);
  }
}

/**
 * Checks whether a Meta inbound message falls within the 24-hour customer service window
 * (allowing up to 5 minutes of forward clock skew).
 */
export function isWithinMetaCustomerWindow(
  messageTimestampEpoch: number,
  nowEpoch: number = Math.floor(Date.now() / 1000)
): boolean {
  if (
    !Number.isFinite(messageTimestampEpoch) ||
    !Number.isFinite(nowEpoch) ||
    messageTimestampEpoch <= 0
  ) {
    return false;
  }

  const ageSeconds = nowEpoch - messageTimestampEpoch;
  return ageSeconds <= META_CUSTOMER_WINDOW_SECONDS && ageSeconds >= -META_CLOCK_SKEW_SECONDS;
}

/**
 * Escapes `&`, `<`, and `>` for safe interpolation into Telegram HTML parse-mode messages.
 */
export function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function validateSafeButtonUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (
    /^https?:\/\/\S+$/i.test(trimmed) ||
    (trimmed.startsWith("/") && !trimmed.startsWith("//") && !/\s/.test(trimmed))
  ) {
    return trimmed;
  }
  throw new Error("Invalid Telegram button URL scheme; only http://, https://, or / allowed");
}

function validateInlineButton(button: TelegramInlineButtonInput): TelegramInlineButtonPayload {
  const text = button.text.trim();
  if (!text) {
    throw new Error("Telegram inline button text is required");
  }

  const hasCallback = button.callbackData !== undefined;
  const hasUrl = button.url !== undefined;
  if (hasCallback === hasUrl) {
    throw new Error("Telegram inline button must specify exactly one action: callbackData or url");
  }

  if (button.style !== undefined && !TELEGRAM_BUTTON_STYLES.has(button.style)) {
    throw new Error(`Unsupported Telegram Bot API 10.5 button style: ${button.style}`);
  }

  const built: TelegramInlineButtonPayload = { text };

  if (hasCallback) {
    const callbackData = button.callbackData!.trim();
    const byteLength = Buffer.byteLength(callbackData, "utf8");
    if (byteLength === 0 || byteLength > MAX_CALLBACK_DATA_BYTES) {
      throw new Error(
        `Telegram callback_data must be 1..${MAX_CALLBACK_DATA_BYTES} UTF-8 bytes (got ${byteLength})`
      );
    }
    built.callback_data = callbackData;
  }

  if (hasUrl) {
    built.url = validateSafeButtonUrl(button.url!);
  }

  if (button.style) {
    built.style = button.style;
  }

  return built;
}

function buildTelegramReplyMarkup(rows?: TelegramInlineButtonInput[][]): TelegramReplyMarkup | undefined {
  if (!rows || rows.length === 0) return undefined;
  return {
    inline_keyboard: rows.map((row) => row.map(validateInlineButton)),
  };
}

function redactTransportSecrets(rawMessage: string): string {
  return rawMessage
    .replace(/\/bot[^/\s]+/gi, "/bot[REDACTED]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/([?&]access_token=)[^&\s]+/gi, "$1[REDACTED]");
}

async function postLiveJson(
  fetchFn: typeof fetch,
  url: string,
  body: Record<string, unknown>,
  headers: Record<string, string>
): Promise<OutboundSendResult> {
  try {
    const res = await fetchFn(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return {
        ok: false,
        mode: "live",
        error: `Upstream channel API responded with HTTP ${res.status}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const messageId =
      asNonEmptyString(data.message_id) ??
      asNonEmptyString(asRecord(data.result)?.message_id) ??
      asNonEmptyString(asArray(data.messages)[0] && asRecord(asArray(data.messages)[0])?.id);

    return {
      ok: true,
      mode: "live",
      ...(messageId ? { externalMessageId: messageId } : {}),
    };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : "Live channel transport error";
    return {
      ok: false,
      mode: "live",
      error: redactTransportSecrets(rawMsg),
    };
  }
}

/**
 * Dispatches a text reply on WhatsApp, Instagram, Messenger, or Telegram.
 * Defaults to the `$0` offline `dev_sink` outbox unless a custom sink or live transport is enabled.
 */
export async function dispatchChannelReply(
  input: DispatchChannelReplyInput,
  options?: ChannelDispatchOptions
): Promise<OutboundSendResult> {
  const payload = {
    channel: input.channel,
    externalAccountId: input.externalAccountId.trim(),
    contactRef: input.contactRef.trim(),
    text: input.text,
    ...(input.replyToMessageId ? { replyToMessageId: input.replyToMessageId } : {}),
  };

  if (options?.sink) {
    return options.sink.sendTextReply({
      ...payload,
      ...(input.accessToken ? { accessToken: input.accessToken } : {}),
    });
  }

  if (options?.enableLiveTransport) {
    const token = input.accessToken?.trim();
    if (!token) {
      return { ok: false, mode: "live", error: "Channel accessToken is required for live transport" };
    }
    const fetchFn = options.fetchFn ?? fetch;

    if (input.channel === "telegram") {
      return postLiveJson(
        fetchFn,
        `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
        { chat_id: payload.contactRef, text: payload.text },
        {}
      );
    }

    const body =
      input.channel === "whatsapp"
        ? {
            messaging_product: "whatsapp",
            to: payload.contactRef,
            type: "text",
            text: { body: payload.text },
          }
        : {
            recipient: { id: payload.contactRef },
            message: { text: payload.text },
          };

    return postLiveJson(
      fetchFn,
      `https://graph.facebook.com/v22.0/${encodeURIComponent(payload.externalAccountId)}/messages`,
      body,
      { Authorization: `Bearer ${token}` }
    );
  }

  const externalMessageId = recordDevOutbox({
    kind: "text_reply",
    channel: payload.channel,
    recipient: payload.contactRef,
    text: payload.text,
    payload,
  });

  return {
    ok: true,
    mode: "dev_sink",
    externalMessageId,
    payload,
  };
}

/**
 * Dispatches a Telegram Bot API 10.5 message with optional HTML formatting and inline keyboard buttons.
 * Enforces 64-byte UTF-8 `callback_data`, single button actions, and safe URL schemes.
 */
export async function dispatchTelegramMessage(
  input: DispatchTelegramMessageInput,
  options?: ChannelDispatchOptions
): Promise<OutboundSendResult> {
  const replyMarkup = buildTelegramReplyMarkup(input.inlineKeyboard);
  const body = {
    chat_id: input.chatId,
    text: input.text,
    ...(input.parseMode ? { parse_mode: input.parseMode } : {}),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  };

  if (options?.sink) {
    return options.sink.sendTelegramMessage({
      chatId: input.chatId,
      body,
      ...(input.botToken ? { botToken: input.botToken } : {}),
    });
  }

  if (options?.enableLiveTransport) {
    const token = input.botToken?.trim();
    if (!token) {
      return { ok: false, mode: "live", error: "Telegram botToken is required for live transport" };
    }
    return postLiveJson(
      options.fetchFn ?? fetch,
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      body,
      {}
    );
  }

  const externalMessageId = recordDevOutbox({
    kind: "telegram_message",
    channel: "telegram",
    recipient: String(input.chatId),
    text: input.text,
    payload: body,
  });

  return {
    ok: true,
    mode: "dev_sink",
    externalMessageId,
    payload: body,
  };
}

/**
 * Answers a Telegram `callback_query` notification cleanly via custom sink, live API, or `dev_sink`.
 */
export async function dispatchTelegramCallbackAnswer(
  input: DispatchTelegramCallbackAnswerInput,
  options?: ChannelDispatchOptions
): Promise<OutboundSendResult> {
  const body = {
    callback_query_id: input.callbackQueryId.trim(),
    ...(input.text !== undefined ? { text: input.text } : {}),
    ...(input.showAlert !== undefined ? { show_alert: input.showAlert } : {}),
  };

  if (options?.sink) {
    return options.sink.answerTelegramCallback({
      callbackQueryId: body.callback_query_id,
      body,
      ...(input.botToken ? { botToken: input.botToken } : {}),
    });
  }

  if (options?.enableLiveTransport) {
    const token = input.botToken?.trim();
    if (!token) {
      return { ok: false, mode: "live", error: "Telegram botToken is required for live transport" };
    }
    return postLiveJson(
      options.fetchFn ?? fetch,
      `https://api.telegram.org/bot${encodeURIComponent(token)}/answerCallbackQuery`,
      body,
      {}
    );
  }

  const externalMessageId = recordDevOutbox({
    kind: "telegram_callback_answer",
    channel: "telegram",
    recipient: body.callback_query_id,
    ...(input.text !== undefined ? { text: input.text } : {}),
    payload: body,
  });

  return {
    ok: true,
    mode: "dev_sink",
    externalMessageId,
    payload: body,
  };
}
