import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { channelConnections } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import {
  OAUTH_STATE_COOKIE,
  isValidChannelKind,
  verifyChannelOAuthState,
} from "@/modules/channels/oauth";
import type { ChannelKind } from "@/modules/channels/types";
import { hashChannelWebhookSecret, mergeChannelSecrets } from "@/modules/channels/vault";
import { parseCookieHeader } from "@/modules/commerce/order-capability";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

async function saveOAuthConnectionInVault(params: {
  userId: string;
  workspaceId: string;
  channel: ChannelKind;
  externalAccountId: string;
  accessToken: string;
}) {
  const db = await getInitializedDb();
  const env = loadEnvConfig();

  await requireWorkspaceRole(db, params.userId, params.workspaceId, "agency_admin");

  const [existing] = await db
    .select({
      id: channelConnections.id,
      encryptedToken: channelConnections.encryptedToken,
      webhookSecretHash: channelConnections.webhookSecretHash,
    })
    .from(channelConnections)
    .where(
      and(
        eq(channelConnections.workspaceId, params.workspaceId),
        eq(channelConnections.channel, params.channel)
      )
    )
    .limit(1);

  const nextCipher = mergeChannelSecrets(
    existing?.encryptedToken,
    {
      accessToken: params.accessToken,
    },
    env.encryptionKey
  );

  const webhookHash =
    existing?.webhookSecretHash ??
    hashChannelWebhookSecret(crypto.randomBytes(16).toString("hex"));

  if (existing) {
    await db
      .update(channelConnections)
      .set({
        externalAccountId: params.externalAccountId,
        encryptedToken: nextCipher,
        webhookSecretHash: webhookHash,
        status: "connected",
      })
      .where(eq(channelConnections.id, existing.id));
  } else {
    await db.insert(channelConnections).values({
      id: `ch_${nanoid(16)}`,
      workspaceId: params.workspaceId,
      channel: params.channel,
      externalAccountId: params.externalAccountId,
      encryptedToken: nextCipher,
      webhookSecretHash: webhookHash,
      status: "connected",
    });
  }
}

async function exchangeLiveProviderCode(params: {
  channel: ChannelKind;
  code: string;
  redirectUri: string;
}): Promise<{ accessToken: string; externalAccountId: string } | null> {
  const env = loadEnvConfig();

  if (params.channel === "instagram" && env.instagramAppId && env.instagramAppSecret) {
    const body = new URLSearchParams({
      client_id: env.instagramAppId,
      client_secret: env.instagramAppSecret,
      grant_type: "authorization_code",
      redirect_uri: params.redirectUri,
      code: params.code,
    });
    const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body,
    });
    if (!tokenRes.ok) return null;
    const tokenJson = (await tokenRes.json()) as { access_token?: string; user_id?: string | number };
    if (!tokenJson.access_token) return null;

    let externalAccountId = tokenJson.user_id ? String(tokenJson.user_id) : "instagram_connected";
    try {
      const meRes = await fetch(
        `https://graph.instagram.com/me?fields=id,username&access_token=${encodeURIComponent(tokenJson.access_token)}`
      );
      if (meRes.ok) {
        const meJson = (await meRes.json()) as { username?: string };
        if (meJson.username) externalAccountId = `@${meJson.username}`;
      }
    } catch {
      // Keep numeric user_id fallback if profile lookup fails.
    }

    return { accessToken: tokenJson.access_token, externalAccountId };
  }

  if (
    (params.channel === "messenger" || params.channel === "whatsapp") &&
    env.metaAppId &&
    env.metaAppSecret
  ) {
    const tokenUrl = new URL("https://graph.facebook.com/v20.0/oauth/access_token");
    tokenUrl.searchParams.set("client_id", env.metaAppId);
    tokenUrl.searchParams.set("client_secret", env.metaAppSecret);
    tokenUrl.searchParams.set("redirect_uri", params.redirectUri);
    tokenUrl.searchParams.set("code", params.code);

    const tokenRes = await fetch(tokenUrl.toString());
    if (!tokenRes.ok) return null;
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) return null;
    return {
      accessToken: tokenJson.access_token,
      externalAccountId: `${params.channel}_oauth_connected`,
    };
  }

  return null;
}

function redirectWithCleanCookie(targetUrl: string): NextResponse {
  const res = NextResponse.redirect(targetUrl, 303);
  res.cookies.delete(OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ channel: string }> }
): Promise<Response> {
  const { channel } = await context.params;
  if (!isValidChannelKind(channel)) {
    return NextResponse.json({ error: "Unsupported channel" }, { status: 400 });
  }

  const env = loadEnvConfig();
  const reqUrl = new URL(req.url);
  const code = reqUrl.searchParams.get("code")?.trim() ?? "";
  const stateParam = reqUrl.searchParams.get("state")?.trim() ?? "";
  const cookieState = parseCookieHeader(req.headers.get("cookie"), OAUTH_STATE_COOKIE) ?? "";

  if (!code || !stateParam || stateParam !== cookieState) {
    return redirectWithCleanCookie(
      `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&oauth_error=invalid_state`
    );
  }

  const statePayload = verifyChannelOAuthState(stateParam, env.authSecret);
  if (!statePayload || statePayload.channel !== channel) {
    return redirectWithCleanCookie(
      `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&oauth_error=expired_state`
    );
  }

  const auth = await getAuth();
  const sessionData = await auth.api.getSession({
    headers: req.headers,
    query: { disableCookieCache: true },
  });
  if (!sessionData?.user || sessionData.user.id !== statePayload.userId) {
    return NextResponse.redirect(new URL("/signin", env.appUrl), 302);
  }

  const callbackUrl = `${env.appUrl.replace(/\/$/, "")}/api/channels/oauth/${channel}/callback`;
  const exchanged = await exchangeLiveProviderCode({ channel, code, redirectUri: callbackUrl });
  if (!exchanged) {
    return redirectWithCleanCookie(
      `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&oauth_error=token_exchange_failed`
    );
  }

  await saveOAuthConnectionInVault({
    userId: statePayload.userId,
    workspaceId: statePayload.workspaceId,
    channel,
    externalAccountId: exchanged.externalAccountId,
    accessToken: exchanged.accessToken,
  });

  return redirectWithCleanCookie(
    `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&connected=1`
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ channel: string }> }
): Promise<Response> {
  const { channel } = await context.params;
  if (!isValidChannelKind(channel)) {
    return NextResponse.json({ error: "Unsupported channel" }, { status: 400 });
  }

  const env = loadEnvConfig();
  const formData = await req.formData();
  const stateParam = String(formData.get("state") ?? "").trim();
  const rawHandle = String(formData.get("accountHandle") ?? "").trim();
  const rawToken = String(formData.get("accessToken") ?? "").trim();
  const approved = String(formData.get("approved") ?? "") === "1";

  const cookieState = parseCookieHeader(req.headers.get("cookie"), OAUTH_STATE_COOKIE) ?? "";
  if (!approved || !stateParam || stateParam !== cookieState) {
    return redirectWithCleanCookie(
      `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&oauth_error=cancelled`
    );
  }

  const statePayload = verifyChannelOAuthState(stateParam, env.authSecret);
  if (!statePayload || statePayload.channel !== channel) {
    return redirectWithCleanCookie(
      `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&oauth_error=expired_state`
    );
  }

  const auth = await getAuth();
  const sessionData = await auth.api.getSession({
    headers: req.headers,
    query: { disableCookieCache: true },
  });
  if (!sessionData?.user || sessionData.user.id !== statePayload.userId) {
    return NextResponse.redirect(new URL("/signin", env.appUrl), 302);
  }

  const cleanHandle = rawHandle.slice(0, 120) || `@${channel}_creator`;
  const sandboxToken = rawToken || `oauth_sandbox_${channel}_${crypto.randomBytes(12).toString("hex")}`;

  await saveOAuthConnectionInVault({
    userId: statePayload.userId,
    workspaceId: statePayload.workspaceId,
    channel,
    externalAccountId: cleanHandle,
    accessToken: sandboxToken,
  });

  return redirectWithCleanCookie(
    `${env.appUrl.replace(/\/$/, "")}/dashboard/automations?channel=${channel}&connected=1`
  );
}
