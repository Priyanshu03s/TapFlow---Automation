import { describe, it, expect, beforeEach } from "vitest";
import crypto from "node:crypto";
import { signHmacToken } from "@/lib/crypto";
import {
  encryptChannelSecrets,
  decryptChannelSecrets,
  hashChannelWebhookSecret,
  mergeChannelSecrets,
  maskChannelConnection,
} from "@/modules/channels/vault";
import {
  verifyMetaWebhookChallenge,
  verifyChannelWebhookSignature,
  parseInboundChannelEvents,
  isWithinMetaCustomerWindow,
  escapeTelegramHtml,
  dispatchChannelReply,
  dispatchTelegramMessage,
  dispatchTelegramCallbackAnswer,
  getDevChannelOutbox,
  clearDevChannelOutbox,
} from "@/modules/channels/adapters";
import type { OutboundTransportSink } from "@/modules/channels/types";

describe("Encrypted Channel Vault", () => {
  const encryptionKey = "tapflow_test_channel_vault_key_32_bytes";

  it("encrypts and decrypts channel secrets with unique IVs, trims fields, and validates operatorChatIds", () => {
    const cipher1 = encryptChannelSecrets(
      {
        accessToken: "  EAAB_token_123  ",
        appSecret: "  meta_app_secret  ",
        verifyToken: "  verify_tok  ",
        botSecretToken: "  tg_secret_tok  ",
        operatorChatIds: [111222333, 444555666, 111222333],
      },
      encryptionKey
    );
    const cipher2 = encryptChannelSecrets(
      {
        accessToken: "EAAB_token_123",
        appSecret: "meta_app_secret",
        verifyToken: "verify_tok",
        botSecretToken: "tg_secret_tok",
        operatorChatIds: [111222333, 444555666],
      },
      encryptionKey
    );

    expect(cipher1).not.toBe(cipher2);
    expect(cipher1).not.toContain("EAAB_token_123");
    expect(cipher1).not.toContain("meta_app_secret");
    expect(cipher1).not.toContain("tg_secret_tok");

    expect(decryptChannelSecrets(cipher1, encryptionKey)).toEqual({
      accessToken: "EAAB_token_123",
      appSecret: "meta_app_secret",
      verifyToken: "verify_tok",
      botSecretToken: "tg_secret_tok",
      operatorChatIds: [111222333, 444555666],
    });

    const tampered = cipher1.slice(0, -2) + (cipher1.endsWith("AA") ? "BB" : "AA");
    expect(() => decryptChannelSecrets(tampered, encryptionKey)).toThrow();
    expect(() =>
      decryptChannelSecrets(cipher1, "wrong_encryption_key_32_bytes_minimum")
    ).toThrow();

    expect(() =>
      encryptChannelSecrets({ operatorChatIds: [0] }, encryptionKey)
    ).toThrow();
    expect(() =>
      encryptChannelSecrets({ operatorChatIds: [-100123] }, encryptionKey)
    ).toThrow();
    expect(() =>
      encryptChannelSecrets({ operatorChatIds: [12.5] }, encryptionKey)
    ).toThrow();
    expect(() =>
      encryptChannelSecrets({ operatorChatIds: [Number.NaN] }, encryptionKey)
    ).toThrow();
    expect(() =>
      encryptChannelSecrets({ operatorChatIds: [Number.POSITIVE_INFINITY] }, encryptionKey)
    ).toThrow();
  });

  it("computes deterministic non-reversible SHA-256 webhook secret hash and rejects blank secrets", () => {
    const hash1 = hashChannelWebhookSecret("wh_secret_abc");
    const hash2 = hashChannelWebhookSecret("  wh_secret_abc  ");

    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain("wh_secret_abc");
    expect(hashChannelWebhookSecret("wh_secret_xyz")).not.toBe(hash1);

    expect(() => hashChannelWebhookSecret("")).toThrow();
    expect(() => hashChannelWebhookSecret("   \t  ")).toThrow();
  });

  it("merges partial secret rotations without wiping existing appSecret or botSecretToken", () => {
    const initialCipher = mergeChannelSecrets(
      null,
      {
        accessToken: "token_v1",
        appSecret: "app_sec_keep",
        verifyToken: "verify_keep",
        botSecretToken: "bot_sec_keep",
        operatorChatIds: [101, 202],
      },
      encryptionKey
    );

    const rotatedCipher = mergeChannelSecrets(
      initialCipher,
      {
        accessToken: "token_v2",
        appSecret: undefined,
        botSecretToken: "   ",
      },
      encryptionKey
    );

    expect(decryptChannelSecrets(rotatedCipher, encryptionKey)).toEqual({
      accessToken: "token_v2",
      appSecret: "app_sec_keep",
      verifyToken: "verify_keep",
      botSecretToken: "bot_sec_keep",
      operatorChatIds: [101, 202],
    });

    const updatedOperatorsCipher = mergeChannelSecrets(
      rotatedCipher,
      { operatorChatIds: [999] },
      encryptionKey
    );
    expect(decryptChannelSecrets(updatedOperatorsCipher, encryptionKey)).toEqual({
      accessToken: "token_v2",
      appSecret: "app_sec_keep",
      verifyToken: "verify_keep",
      botSecretToken: "bot_sec_keep",
      operatorChatIds: [999],
    });
  });

  it("masks channel connection DTOs with zero raw secrets or ciphertext exposure", () => {
    const createdAt = new Date("2026-04-01T10:00:00.000Z");
    const row = {
      id: "conn_1",
      workspaceId: "ws_1",
      channel: "telegram",
      externalAccountId: "bot_987",
      encryptedToken: "v1.secret.cipher.tag.data",
      webhookSecretHash: "a".repeat(64),
      status: "connected",
      createdAt,
    };

    const maskedWithSummary = maskChannelConnection(row, {
      accessToken: "tg_bot_token_raw",
      botSecretToken: "tg_secret_raw",
      operatorChatIds: [111, 222],
    });

    expect(maskedWithSummary).toEqual({
      id: "conn_1",
      workspaceId: "ws_1",
      channel: "telegram",
      externalAccountId: "bot_987",
      status: "connected",
      hasAccessToken: true,
      hasWebhookSecret: true,
      operatorChatIdsCount: 2,
      createdAt,
    });

    const serialized = JSON.stringify(maskedWithSummary);
    expect(serialized).not.toContain("v1.secret");
    expect(serialized).not.toContain("tg_bot_token_raw");
    expect(serialized).not.toContain("tg_secret_raw");
    expect(serialized).not.toContain("encryptedToken");
    expect(serialized).not.toContain("webhookSecretHash");

    const maskedWithoutSummary = maskChannelConnection(row);
    expect(maskedWithoutSummary).toEqual({
      id: "conn_1",
      workspaceId: "ws_1",
      channel: "telegram",
      externalAccountId: "bot_987",
      status: "connected",
      hasAccessToken: true,
      hasWebhookSecret: true,
      operatorChatIdsCount: 0,
      createdAt,
    });

    const maskedWithEmptyDecrypted = maskChannelConnection(row, {});
    expect(maskedWithEmptyDecrypted).toEqual({
      id: "conn_1",
      workspaceId: "ws_1",
      channel: "telegram",
      externalAccountId: "bot_987",
      status: "connected",
      hasAccessToken: false,
      hasWebhookSecret: false,
      operatorChatIdsCount: 0,
      createdAt,
    });
  });
});

describe("Webhook Challenge & Signature Verification", () => {
  it("verifies Meta hub.challenge in constant time only when mode=subscribe and token matches", () => {
    expect(
      verifyMetaWebhookChallenge({
        mode: "subscribe",
        verifyToken: "tapflow_verify_123",
        challenge: "challenge_xyz",
        expectedVerifyToken: "tapflow_verify_123",
      })
    ).toEqual({ ok: true, challenge: "challenge_xyz" });

    expect(
      verifyMetaWebhookChallenge({
        mode: "unsubscribe",
        verifyToken: "tapflow_verify_123",
        challenge: "challenge_xyz",
        expectedVerifyToken: "tapflow_verify_123",
      })
    ).toEqual({ ok: false });

    expect(
      verifyMetaWebhookChallenge({
        mode: "subscribe",
        verifyToken: "wrong_len",
        challenge: "challenge_xyz",
        expectedVerifyToken: "tapflow_verify_123",
      })
    ).toEqual({ ok: false });

    expect(
      verifyMetaWebhookChallenge({
        mode: "subscribe",
        verifyToken: "   ",
        challenge: "challenge_xyz",
        expectedVerifyToken: "   ",
      })
    ).toEqual({ ok: false });

    expect(
      verifyMetaWebhookChallenge({
        mode: "subscribe",
        verifyToken: "tapflow_verify_123",
        challenge: "",
        expectedVerifyToken: "tapflow_verify_123",
      })
    ).toEqual({ ok: false });
  });

  it("verifies Meta X-Hub-Signature-256 across Headers and plain objects and rejects invalid signatures", () => {
    const rawBody = JSON.stringify({ object: "instagram", entry: [] });
    const appSecret = "meta_app_secret_99";
    const hex = signHmacToken(rawBody, appSecret);

    for (const channel of ["whatsapp", "instagram", "messenger"] as const) {
      expect(
        verifyChannelWebhookSignature({
          channel,
          rawBody,
          headers: new Headers({ "x-hub-signature-256": `sha256=${hex}` }),
          secrets: { appSecret },
        })
      ).toBe(true);

      expect(
        verifyChannelWebhookSignature({
          channel,
          rawBody,
          headers: { "X-Hub-Signature-256": `sha256=${hex.toUpperCase()}` },
          secrets: { appSecret },
        })
      ).toBe(true);

      expect(
        verifyChannelWebhookSignature({
          channel,
          rawBody,
          headers: { "X-Hub-Signature-256": hex }, // missing sha256= prefix
          secrets: { appSecret },
        })
      ).toBe(false);

      expect(
        verifyChannelWebhookSignature({
          channel,
          rawBody: rawBody + " ",
          headers: { "X-Hub-Signature-256": `sha256=${hex}` },
          secrets: { appSecret },
        })
      ).toBe(false);

      expect(
        verifyChannelWebhookSignature({
          channel,
          rawBody,
          headers: { "X-Hub-Signature-256": `sha256=${hex}` },
          secrets: { appSecret: "   " },
        })
      ).toBe(false);
    }
  });

  it("verifies Telegram X-Telegram-Bot-Api-Secret-Token in constant time and rejects blank secrets", () => {
    const rawBody = JSON.stringify({ update_id: 1 });
    const botSecretToken = "tg_webhook_secret_token_42";

    expect(
      verifyChannelWebhookSignature({
        channel: "telegram",
        rawBody,
        headers: new Headers({ "x-telegram-bot-api-secret-token": botSecretToken }),
        secrets: { botSecretToken },
      })
    ).toBe(true);

    expect(
      verifyChannelWebhookSignature({
        channel: "telegram",
        rawBody,
        headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong_short" },
        secrets: { botSecretToken },
      })
    ).toBe(false);

    expect(
      verifyChannelWebhookSignature({
        channel: "telegram",
        rawBody,
        headers: { "X-Telegram-Bot-Api-Secret-Token": "   " },
        secrets: { botSecretToken: "   " },
      })
    ).toBe(false);
  });
});

describe("Inbound Webhook Event Parsers & Customer Window", () => {
  it("rejects malformed or non-object JSON payloads cleanly", () => {
    expect(() =>
      parseInboundChannelEvents({ channel: "whatsapp", rawBody: "{bad json" })
    ).toThrow();
    expect(() =>
      parseInboundChannelEvents({ channel: "telegram", rawBody: "[1, 2, 3]" })
    ).toThrow();
  });

  it("parses WhatsApp text, button, and interactive replies while ignoring status-only events", () => {
    const rawBody = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba_1",
          changes: [
            {
              field: "messages",
              value: {
                messages: [
                  {
                    id: "wamid.1",
                    from: "919876543210",
                    timestamp: "1712345678",
                    type: "text",
                    text: { body: "send guide" },
                  },
                  {
                    id: "wamid.2",
                    from: "919876543211",
                    timestamp: "1712345680",
                    type: "button",
                    button: { text: "Buy Now" },
                  },
                  {
                    id: "wamid.3",
                    from: "919876543212",
                    timestamp: "1712345682",
                    type: "interactive",
                    interactive: {
                      type: "button_reply",
                      button_reply: { id: "btn_1", title: "Get Link" },
                    },
                  },
                ],
                statuses: [{ id: "wamid.old", status: "delivered" }],
              },
            },
          ],
        },
      ],
    });

    expect(parseInboundChannelEvents({ channel: "whatsapp", rawBody })).toEqual([
      {
        channel: "whatsapp",
        externalMessageId: "wamid.1",
        contactRef: "919876543210",
        text: "send guide",
        triggerKind: "dm_message",
        timestampEpoch: 1712345678,
      },
      {
        channel: "whatsapp",
        externalMessageId: "wamid.2",
        contactRef: "919876543211",
        text: "Buy Now",
        triggerKind: "dm_message",
        timestampEpoch: 1712345680,
      },
      {
        channel: "whatsapp",
        externalMessageId: "wamid.3",
        contactRef: "919876543212",
        text: "Get Link",
        triggerKind: "dm_message",
        timestampEpoch: 1712345682,
      },
    ]);
  });

  it("parses Instagram DM messages (normalizing ms->s, ignoring echoes) and comment triggers", () => {
    const rawBody = JSON.stringify({
      object: "instagram",
      entry: [
        {
          id: "ig_page_1",
          time: 1712345700,
          messaging: [
            {
              sender: { id: "ig_user_1" },
              recipient: { id: "ig_page_1" },
              timestamp: 1712345678900,
              message: { mid: "ig_mid_1", text: "notes please" },
            },
            {
              sender: { id: "ig_page_1" },
              recipient: { id: "ig_user_1" },
              timestamp: 1712345679000,
              message: { mid: "ig_mid_echo", text: "ignored echo", is_echo: true },
            },
          ],
          changes: [
            {
              field: "comments",
              value: {
                comment_id: "ig_cmt_77",
                from: { id: "ig_commenter_5", username: "ananya_fan" },
                media: { id: "ig_post_900" },
                text: "LINK",
              },
            },
          ],
        },
      ],
    });

    expect(parseInboundChannelEvents({ channel: "instagram", rawBody })).toEqual([
      {
        channel: "instagram",
        externalMessageId: "ig_mid_1",
        contactRef: "ig_user_1",
        text: "notes please",
        triggerKind: "dm_message",
        timestampEpoch: 1712345678,
      },
      {
        channel: "instagram",
        externalMessageId: "ig_cmt_77",
        contactRef: "ig_commenter_5",
        text: "LINK",
        triggerKind: "comment_trigger",
        timestampEpoch: 1712345700,
        postId: "ig_post_900",
      },
    ]);
  });

  it("parses Messenger DMs and ignores echo messages", () => {
    const rawBody = JSON.stringify({
      object: "page",
      entry: [
        {
          id: "page_1",
          messaging: [
            {
              sender: { id: "psid_44" },
              recipient: { id: "page_1" },
              timestamp: 1712345690123,
              message: { mid: "m_msg_44", text: "course details" },
            },
            {
              sender: { id: "page_1" },
              recipient: { id: "psid_44" },
              timestamp: 1712345691000,
              message: { mid: "m_echo", text: "sent!", is_echo: true },
            },
          ],
        },
      ],
    });

    expect(parseInboundChannelEvents({ channel: "messenger", rawBody })).toEqual([
      {
        channel: "messenger",
        externalMessageId: "m_msg_44",
        contactRef: "psid_44",
        text: "course details",
        triggerKind: "dm_message",
        timestampEpoch: 1712345690,
      },
    ]);
  });

  it("parses Telegram message updates and callback_query updates", () => {
    const messageUpdate = JSON.stringify({
      update_id: 9001,
      message: {
        message_id: 42,
        from: { id: 777001, first_name: "Priya" },
        chat: { id: 777001, type: "private" },
        date: 1712345800,
        text: "/start",
      },
    });

    expect(parseInboundChannelEvents({ channel: "telegram", rawBody: messageUpdate })).toEqual([
      {
        channel: "telegram",
        externalMessageId: "9001",
        contactRef: "777001",
        text: "/start",
        triggerKind: "dm_message",
        timestampEpoch: 1712345800,
        telegramFromUserId: 777001,
      },
    ]);

    const callbackUpdate = JSON.stringify({
      update_id: 9002,
      callback_query: {
        id: "cb_query_888",
        from: { id: 555111 },
        message: {
          message_id: 99,
          chat: { id: 555111, type: "private" },
          date: 1712345900,
        },
        data: "approve_order:ord_123",
      },
    });

    expect(parseInboundChannelEvents({ channel: "telegram", rawBody: callbackUpdate })).toEqual([
      {
        channel: "telegram",
        externalMessageId: "cbq_cb_query_888",
        contactRef: "555111",
        text: "approve_order:ord_123",
        triggerKind: "telegram_callback",
        timestampEpoch: 1712345900,
        callbackData: "approve_order:ord_123",
        telegramFromUserId: 555111,
        telegramCallbackQueryId: "cb_query_888",
      },
    ]);
  });

  it("enforces Meta 24h customer window with 5-minute clock skew tolerance", () => {
    const now = 1_750_000_000;
    expect(isWithinMetaCustomerWindow(now - 86400, now)).toBe(true);
    expect(isWithinMetaCustomerWindow(now + 300, now)).toBe(true);
    expect(isWithinMetaCustomerWindow(now - 86401, now)).toBe(false);
    expect(isWithinMetaCustomerWindow(now + 301, now)).toBe(false);
    expect(isWithinMetaCustomerWindow(0, now)).toBe(false);
    expect(isWithinMetaCustomerWindow(Number.NaN, now)).toBe(false);
  });
});

describe("Telegram HTML Escaping & Outbound Channel Dispatch", () => {
  beforeEach(() => {
    clearDevChannelOutbox();
  });

  it("escapes Telegram HTML &, <, > strictly to prevent injection", () => {
    expect(escapeTelegramHtml(`<script>alert("xss") & 'test'</script>`)).toBe(
      `&lt;script&gt;alert("xss") &amp; 'test'&lt;/script&gt;`
    );
  });

  it("captures text replies, Bot API 10.5 Telegram messages, and callback answers in dev_sink without leaking tokens", async () => {
    const replyRes = await dispatchChannelReply({
      channel: "instagram",
      externalAccountId: "ig_acc_1",
      contactRef: "ig_user_7",
      text: "Here is your link: https://tapflow.bio/ananya",
      accessToken: "super_secret_access_token",
    });
    expect(replyRes.ok).toBe(true);
    expect(replyRes.mode).toBe("dev_sink");

    const tgRes = await dispatchTelegramMessage({
      chatId: 555111,
      text: `<b>Order</b> from ${escapeTelegramHtml("<Ananya & Co>")}`,
      parseMode: "HTML",
      botToken: "123456:SUPER_SECRET_BOT_TOKEN",
      inlineKeyboard: [
        [
          {
            text: "Approve UPI",
            callbackData: "approve:ord_1",
            style: "success",
          },
          {
            text: "Reject",
            callbackData: "reject:ord_1",
            style: "danger",
          },
        ],
        [
          {
            text: "Open Order",
            url: "https://tapflow.bio/orders/ord_1",
            style: "primary",
          },
        ],
      ],
    });
    expect(tgRes.ok).toBe(true);
    expect(tgRes.mode).toBe("dev_sink");
    expect(tgRes.payload).toMatchObject({
      chat_id: 555111,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "Approve UPI", callback_data: "approve:ord_1", style: "success" },
            { text: "Reject", callback_data: "reject:ord_1", style: "danger" },
          ],
          [
            { text: "Open Order", url: "https://tapflow.bio/orders/ord_1", style: "primary" },
          ],
        ],
      },
    });

    const cbRes = await dispatchTelegramCallbackAnswer({
      callbackQueryId: "cbq_1",
      text: "Order approved",
      showAlert: false,
      botToken: "123456:SUPER_SECRET_BOT_TOKEN",
    });
    expect(cbRes.ok).toBe(true);
    expect(cbRes.mode).toBe("dev_sink");

    const outbox = getDevChannelOutbox();
    expect(outbox).toHaveLength(3);
    const outboxJson = JSON.stringify(outbox);
    expect(outboxJson).not.toContain("super_secret_access_token");
    expect(outboxJson).not.toContain("SUPER_SECRET_BOT_TOKEN");

    clearDevChannelOutbox();
    expect(getDevChannelOutbox()).toHaveLength(0);
  });

  it("enforces Telegram 64-byte UTF-8 callback_data limit, single button action, and safe URL schemes", async () => {
    // 65 bytes UTF-8 via multi-byte emoji (17 * 4 = 68 bytes)
    await expect(
      dispatchTelegramMessage({
        chatId: 123,
        text: "Test",
        inlineKeyboard: [[{ text: "Tap", callbackData: "🚀".repeat(17) }]],
      })
    ).rejects.toThrow(/64/);

    // 65 ASCII bytes
    await expect(
      dispatchTelegramMessage({
        chatId: 123,
        text: "Test",
        inlineKeyboard: [[{ text: "Tap", callbackData: "a".repeat(65) }]],
      })
    ).rejects.toThrow(/64/);

    // Both callbackData and url
    await expect(
      dispatchTelegramMessage({
        chatId: 123,
        text: "Test",
        inlineKeyboard: [
          [{ text: "Bad", callbackData: "ok", url: "https://tapflow.bio" }],
        ],
      })
    ).rejects.toThrow();

    // Neither callbackData nor url
    await expect(
      dispatchTelegramMessage({
        chatId: 123,
        text: "Test",
        inlineKeyboard: [[{ text: "Empty" }]],
      })
    ).rejects.toThrow();

    // Dangerous URL schemes
    for (const badUrl of ["javascript:alert(1)", "data:text/html,hi", "//evil.example/x"]) {
      await expect(
        dispatchTelegramMessage({
          chatId: 123,
          text: "Test",
          inlineKeyboard: [[{ text: "Bad Link", url: badUrl }]],
        })
      ).rejects.toThrow();
    }

    // Relative / path URL allowed
    const relRes = await dispatchTelegramMessage({
      chatId: 123,
      text: "Test",
      inlineKeyboard: [[{ text: "Dashboard", url: "/dashboard/orders" }]],
    });
    expect(relRes.ok).toBe(true);
  });

  it("delegates to an injectable OutboundTransportSink when provided", async () => {
    const calls: string[] = [];
    const sink: OutboundTransportSink = {
      async sendTextReply(input) {
        calls.push(`reply:${input.channel}:${input.contactRef}`);
        return { ok: true, mode: "custom_sink", externalMessageId: "ext_1" };
      },
      async sendTelegramMessage(input) {
        calls.push(`tg:${input.chatId}`);
        return { ok: true, mode: "custom_sink", externalMessageId: "tg_1" };
      },
      async answerTelegramCallback(input) {
        calls.push(`cb:${input.callbackQueryId}`);
        return { ok: true, mode: "custom_sink" };
      },
    };

    const r1 = await dispatchChannelReply(
      {
        channel: "whatsapp",
        externalAccountId: "waba_1",
        contactRef: "919999999999",
        text: "Hi!",
      },
      { sink }
    );
    const r2 = await dispatchTelegramMessage(
      { chatId: 42, text: "Approve?" },
      { sink }
    );
    const r3 = await dispatchTelegramCallbackAnswer(
      { callbackQueryId: "cb_9", text: "Done" },
      { sink }
    );

    expect(r1.mode).toBe("custom_sink");
    expect(r2.mode).toBe("custom_sink");
    expect(r3.mode).toBe("custom_sink");
    expect(calls).toEqual(["reply:whatsapp:919999999999", "tg:42", "cb:cb_9"]);
    expect(getDevChannelOutbox()).toHaveLength(0);
  });

  it("redacts embedded Telegram bot tokens and Bearer secrets from live transport error messages", async () => {
    const throwingTgFetch: typeof fetch = async () => {
      throw new Error(
        "request to https://api.telegram.org/bot123:SECRET_TOKEN/sendMessage failed: ECONNREFUSED"
      );
    };

    const tgRes = await dispatchTelegramMessage(
      {
        chatId: 555111,
        text: "Order alert",
        botToken: "123:SECRET_TOKEN",
      },
      { enableLiveTransport: true, fetchFn: throwingTgFetch }
    );

    expect(tgRes.ok).toBe(false);
    expect(tgRes.mode).toBe("live");
    expect(tgRes.error).toBeTruthy();
    expect(tgRes.error).not.toContain("123:SECRET_TOKEN");
    expect(tgRes.error).toContain("bot[REDACTED]");

    const throwingMetaFetch: typeof fetch = async () => {
      throw new Error("Upstream failed with Authorization: Bearer EAAB_SECRET_999");
    };

    const metaRes = await dispatchChannelReply(
      {
        channel: "whatsapp",
        externalAccountId: "waba_1",
        contactRef: "919876543210",
        text: "Hello",
        accessToken: "EAAB_SECRET_999",
      },
      { enableLiveTransport: true, fetchFn: throwingMetaFetch }
    );

    expect(metaRes.ok).toBe(false);
    expect(metaRes.error).not.toContain("EAAB_SECRET_999");
  });
});
