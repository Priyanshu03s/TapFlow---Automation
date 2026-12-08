export type ChannelKind = "whatsapp" | "instagram" | "messenger" | "telegram";

export const CHANNEL_KINDS: readonly ChannelKind[] = [
  "whatsapp",
  "instagram",
  "messenger",
  "telegram",
] as const;

export type HeaderSource = Headers | Record<string, string | string[] | undefined>;

export interface ChannelSecretsPayload {
  accessToken?: string;
  appSecret?: string;
  verifyToken?: string;
  botSecretToken?: string;
  operatorChatIds?: number[];
}

export interface MaskedChannelConnectionDto {
  id: string;
  workspaceId: string;
  channel: ChannelKind;
  externalAccountId: string;
  status: string;
  hasAccessToken: boolean;
  hasWebhookSecret: boolean;
  operatorChatIdsCount: number;
  createdAt: Date;
}

export type InboundTriggerKind = "dm_message" | "comment_trigger" | "telegram_callback";

export interface InboundChannelEvent {
  channel: ChannelKind;
  externalMessageId: string;
  contactRef: string;
  text: string;
  triggerKind: InboundTriggerKind;
  timestampEpoch: number;
  postId?: string;
  callbackData?: string;
  telegramFromUserId?: number;
  telegramCallbackQueryId?: string;
}

export type TelegramButtonStyle = "primary" | "success" | "danger";

export interface TelegramInlineButtonInput {
  text: string;
  callbackData?: string;
  url?: string;
  style?: TelegramButtonStyle;
}

export interface TelegramInlineButtonPayload {
  text: string;
  callback_data?: string;
  url?: string;
  style?: TelegramButtonStyle;
}

export interface TelegramReplyMarkup {
  inline_keyboard: TelegramInlineButtonPayload[][];
}

export interface DispatchChannelReplyInput {
  channel: ChannelKind;
  externalAccountId: string;
  contactRef: string;
  text: string;
  accessToken?: string;
  replyToMessageId?: string;
}

export interface DispatchTelegramMessageInput {
  chatId: number | string;
  text: string;
  parseMode?: "HTML" | "MarkdownV2";
  inlineKeyboard?: TelegramInlineButtonInput[][];
  botToken?: string;
}

export interface DispatchTelegramCallbackAnswerInput {
  callbackQueryId: string;
  text?: string;
  showAlert?: boolean;
  botToken?: string;
}

export interface OutboundTextReplyPayload {
  channel: ChannelKind;
  externalAccountId: string;
  contactRef: string;
  text: string;
  replyToMessageId?: string;
  accessToken?: string;
}

export interface OutboundTelegramMessagePayload {
  chatId: number | string;
  body: {
    chat_id: number | string;
    text: string;
    parse_mode?: "HTML" | "MarkdownV2";
    reply_markup?: TelegramReplyMarkup;
  };
  botToken?: string;
}

export interface OutboundTelegramCallbackPayload {
  callbackQueryId: string;
  body: {
    callback_query_id: string;
    text?: string;
    show_alert?: boolean;
  };
  botToken?: string;
}

export interface OutboundSendResult {
  ok: boolean;
  mode: "dev_sink" | "live" | "custom_sink";
  externalMessageId?: string;
  payload?: Record<string, unknown>;
  error?: string;
}

export interface DevChannelOutboxRecord {
  id: string;
  kind: "text_reply" | "telegram_message" | "telegram_callback_answer";
  channel: ChannelKind;
  recipient: string;
  text?: string;
  payload: Record<string, unknown>;
  createdAtIso: string;
}

export interface OutboundTransportSink {
  sendTextReply(input: OutboundTextReplyPayload): Promise<OutboundSendResult>;
  sendTelegramMessage(input: OutboundTelegramMessagePayload): Promise<OutboundSendResult>;
  answerTelegramCallback(input: OutboundTelegramCallbackPayload): Promise<OutboundSendResult>;
}

export type ChannelTransportSink = OutboundTransportSink;

export interface ChannelDispatchOptions {
  sink?: OutboundTransportSink;
  enableLiveTransport?: boolean;
  fetchFn?: typeof fetch;
}
