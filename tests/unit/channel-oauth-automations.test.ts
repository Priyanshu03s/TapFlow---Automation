import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { automationFlows } from "@/db/schema";
import { signHmacToken } from "@/lib/crypto";
import {
  buildLiveProviderOAuthUrl,
  signChannelOAuthState,
  verifyChannelOAuthState,
} from "@/modules/channels/oauth";
import { createStarterWorkspace } from "@/modules/storefront/service";

const ORIG_INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID;
const ORIG_META_APP_ID = process.env.META_APP_ID;

afterEach(() => {
  if (ORIG_INSTAGRAM_APP_ID === undefined) {
    delete process.env.INSTAGRAM_APP_ID;
  } else {
    process.env.INSTAGRAM_APP_ID = ORIG_INSTAGRAM_APP_ID;
  }

  if (ORIG_META_APP_ID === undefined) {
    delete process.env.META_APP_ID;
  } else {
    process.env.META_APP_ID = ORIG_META_APP_ID;
  }
});

describe("Channel OAuth state signing & live URL builder", () => {
  it("signs and verifies HMAC state tokens and rejects tampered or expired tokens", () => {
    const secret = "unit-test-auth-secret-32-chars-minimum";
    const token = signChannelOAuthState(
      {
        userId: "usr_123",
        workspaceId: "ws_456",
        channel: "instagram",
      },
      secret
    );

    const parsed = verifyChannelOAuthState(token, secret);
    expect(parsed).not.toBeNull();
    expect(parsed?.userId).toBe("usr_123");
    expect(parsed?.workspaceId).toBe("ws_456");
    expect(parsed?.channel).toBe("instagram");
    expect(parsed?.nonce.length).toBeGreaterThan(8);

    // Reject wrong secret
    expect(verifyChannelOAuthState(token, "wrong-secret-32-chars-minimum-123")).toBeNull();

    // Reject tampered payload
    const [encoded, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        userId: "usr_hacker",
        workspaceId: "ws_456",
        channel: "instagram",
        nonce: "abc",
        exp: Date.now() + 60_000,
      }),
      "utf8"
    ).toString("base64url");
    expect(verifyChannelOAuthState(`${tamperedPayload}.${sig}`, secret)).toBeNull();

    // Reject expired payload even if validly signed
    const expiredEncoded = Buffer.from(
      JSON.stringify({
        userId: "usr_123",
        workspaceId: "ws_456",
        channel: "instagram",
        nonce: "abc",
        exp: Date.now() - 1000,
      }),
      "utf8"
    ).toString("base64url");
    const expiredSig = signHmacToken(expiredEncoded, secret);
    expect(verifyChannelOAuthState(`${expiredEncoded}.${expiredSig}`, secret)).toBeNull();
    expect(verifyChannelOAuthState(encoded ?? "", secret)).toBeNull();
  });

  it("builds live Meta/Instagram OAuth URLs only when app IDs are configured", () => {
    delete process.env.INSTAGRAM_APP_ID;
    delete process.env.META_APP_ID;

    expect(
      buildLiveProviderOAuthUrl({
        channel: "instagram",
        stateToken: "st_1",
        redirectUri: "http://localhost:3000/api/channels/oauth/instagram/callback",
      })
    ).toBeNull();

    process.env.INSTAGRAM_APP_ID = "ig_app_999";
    const igUrl = buildLiveProviderOAuthUrl({
      channel: "instagram",
      stateToken: "st_ig",
      redirectUri: "http://localhost:3000/api/channels/oauth/instagram/callback",
    });
    expect(igUrl).not.toBeNull();
    const parsedIg = new URL(igUrl!);
    expect(parsedIg.origin).toBe("https://www.instagram.com");
    expect(parsedIg.searchParams.get("client_id")).toBe("ig_app_999");
    expect(parsedIg.searchParams.get("state")).toBe("st_ig");
    expect(parsedIg.searchParams.get("enable_fb_login")).toBe("0");

    process.env.META_APP_ID = "meta_app_777";
    const messengerUrl = buildLiveProviderOAuthUrl({
      channel: "messenger",
      stateToken: "st_msg",
      redirectUri: "http://localhost:3000/api/channels/oauth/messenger/callback",
    });
    expect(messengerUrl).toContain("https://www.facebook.com/v20.0/dialog/oauth");
    expect(messengerUrl).toContain("client_id=meta_app_777");

    // Telegram uses BotFather token consent flow instead of Meta OAuth
    expect(
      buildLiveProviderOAuthUrl({
        channel: "telegram",
        stateToken: "st_tg",
        redirectUri: "http://localhost:3000/api/channels/oauth/telegram/callback",
      })
    ).toBeNull();
  });
});

describe("Automations rich triggerRulesJson persistence (PGlite)", () => {
  it("stores triggerSource, postScope, postUrlOrId, and publicCommentReply on automationFlows", async () => {
    const db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);

    await db.insert(user).values({
      id: "usr_oauth_test",
      name: "OAuth Test Creator",
      email: "oauth-test@example.com",
      emailVerified: true,
    });

    const ws = await createStarterWorkspace(db, "usr_oauth_test", {
      handle: "oauthtest",
      displayName: "OAuth Test Creator",
    });

    const [inserted] = await db
      .insert(automationFlows)
      .values({
        id: "flow_oauth_test",
        workspaceId: ws.workspace.id,
        name: "Reel Comment Freebie",
        status: "draft",
        channelScope: "instagram",
        triggerType: "keyword",
        triggerRulesJson: {
          keywords: ["guide", "link"],
          fuzzyHinglish: true,
          triggerSource: "post_reel_comment",
          postScope: "specific_post",
          postUrlOrId: "https://www.instagram.com/reel/C9demo123/",
          publicCommentReply: "Sent to your DM! Check your inbox.",
        },
        draftStepsJson: [
          { type: "capture_lead" },
          { type: "send_reply", text: "Here is your link: {{secret_link}}" },
        ],
      })
      .returning();

    expect(inserted).toBeDefined();
    const [fetched] = await db
      .select()
      .from(automationFlows)
      .where(eq(automationFlows.id, inserted!.id));

    expect(fetched?.triggerRulesJson.triggerSource).toBe("post_reel_comment");
    expect(fetched?.triggerRulesJson.postScope).toBe("specific_post");
    expect(fetched?.triggerRulesJson.postUrlOrId).toBe(
      "https://www.instagram.com/reel/C9demo123/"
    );
    expect(fetched?.triggerRulesJson.publicCommentReply).toBe(
      "Sent to your DM! Check your inbox."
    );
  });
});
