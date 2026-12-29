import crypto from "node:crypto";
import { signHmacToken, verifyHmacToken } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { CHANNEL_KINDS, type ChannelKind } from "./types";

export const OAUTH_STATE_COOKIE = "tf_ch_oauth_state";
const OAUTH_STATE_TTL_MS = 15 * 60_000;

export interface ChannelOAuthStatePayload {
  userId: string;
  workspaceId: string;
  channel: ChannelKind;
  nonce: string;
  exp: number;
}

export interface ChannelOAuthMeta {
  label: string;
  providerName: string;
  accountHint: string;
  accountPlaceholder: string;
  permissions: readonly string[];
}

export const CHANNEL_OAUTH_DETAILS: Record<ChannelKind, ChannelOAuthMeta> = {
  instagram: {
    label: "Instagram",
    providerName: "Instagram Business / Meta OAuth",
    accountHint: "Your Instagram Professional username (without spaces)",
    accountPlaceholder: "@priyanshhu_studio",
    permissions: [
      "Read basic Instagram profile & connected username",
      "Receive real-time webhooks for Post & Reel comments",
      "Send automated Direct Messages and Story replies",
    ],
  },
  messenger: {
    label: "Facebook Messenger",
    providerName: "Meta Facebook Pages OAuth",
    accountHint: "Your Facebook Page ID or Page handle",
    accountPlaceholder: "TapFlow Creator Page",
    permissions: [
      "Manage Facebook Page conversations in Messenger",
      "Read Page post comments to trigger AutoDM replies",
      "Subscribe your Page to TapFlow instant webhooks",
    ],
  },
  whatsapp: {
    label: "WhatsApp",
    providerName: "WhatsApp Cloud API / Meta Business",
    accountHint: "WhatsApp Business Phone Number ID or WABA number",
    accountPlaceholder: "+91 98765 43210",
    permissions: [
      "Receive inbound WhatsApp customer messages via webhook",
      "Send automated Hinglish & Direct UPI checkout replies",
      "Capture opted-in buyer phone numbers in your workspace CRM",
    ],
  },
  telegram: {
    label: "Telegram",
    providerName: "Telegram Bot API Connect",
    accountHint: "Your @BotFather bot username",
    accountPlaceholder: "@TapFlowCreatorBot",
    permissions: [
      "Connect your Telegram Bot token in AES-256-GCM encrypted vault",
      "Handle /start commands and keyword triggers automatically",
      "Deliver private course & checkout links inside Telegram",
    ],
  },
};

export function isValidChannelKind(raw: string): raw is ChannelKind {
  return (CHANNEL_KINDS as readonly string[]).includes(raw);
}

export function signChannelOAuthState(
  payload: Omit<ChannelOAuthStatePayload, "nonce" | "exp">,
  secret?: string
): string {
  const envSecret = secret ?? loadEnvConfig().authSecret;
  const fullPayload: ChannelOAuthStatePayload = {
    ...payload,
    nonce: crypto.randomBytes(12).toString("hex"),
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = signHmacToken(encoded, envSecret);
  return `${encoded}.${sig}`;
}

export function verifyChannelOAuthState(
  token: string,
  secret?: string
): ChannelOAuthStatePayload | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const envSecret = secret ?? loadEnvConfig().authSecret;

  if (!verifyHmacToken(encoded, sig, envSecret)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<
      ChannelOAuthStatePayload
    >;
    if (
      !parsed.userId ||
      !parsed.workspaceId ||
      !parsed.channel ||
      !isValidChannelKind(parsed.channel) ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed as ChannelOAuthStatePayload;
  } catch {
    return null;
  }
}

/**
 * Builds the external live Meta/Instagram OAuth authorize URL when live app credentials
 * are configured in `.env`, returning null when dev/sandbox consent flow should be used.
 */
export function buildLiveProviderOAuthUrl(params: {
  channel: ChannelKind;
  stateToken: string;
  redirectUri: string;
}): string | null {
  const env = loadEnvConfig();

  if (params.channel === "instagram" && env.instagramAppId) {
    const url = new URL("https://www.instagram.com/oauth/authorize");
    url.searchParams.set("enable_fb_login", "0");
    url.searchParams.set("force_authentication", "1");
    url.searchParams.set("client_id", env.instagramAppId);
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set(
      "scope",
      "instagram_business_basic,instagram_business_manage_messages,instagram_business_manage_comments"
    );
    url.searchParams.set("state", params.stateToken);
    return url.toString();
  }

  if (
    (params.channel === "messenger" || params.channel === "whatsapp") &&
    env.metaAppId
  ) {
    const url = new URL("https://www.facebook.com/v20.0/dialog/oauth");
    url.searchParams.set("client_id", env.metaAppId);
    url.searchParams.set("redirect_uri", params.redirectUri);
    url.searchParams.set("state", params.stateToken);
    url.searchParams.set(
      "scope",
      params.channel === "whatsapp"
        ? "whatsapp_business_management,whatsapp_business_messaging,business_management"
        : "pages_show_list,pages_messaging,pages_manage_metadata"
    );
    return url.toString();
  }

  return null;
}
