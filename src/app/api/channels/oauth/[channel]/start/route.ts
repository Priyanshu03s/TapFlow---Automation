import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import {
  OAUTH_STATE_COOKIE,
  buildLiveProviderOAuthUrl,
  isValidChannelKind,
  signChannelOAuthState,
} from "@/modules/channels/oauth";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export async function GET(
  req: Request,
  context: { params: Promise<{ channel: string }> }
): Promise<Response> {
  const { channel } = await context.params;
  if (!isValidChannelKind(channel)) {
    return NextResponse.json({ error: "Unsupported automation channel" }, { status: 400 });
  }

  const reqUrl = new URL(req.url);
  const workspaceId = reqUrl.searchParams.get("workspaceId")?.trim() ?? "";
  if (!workspaceId) {
    return NextResponse.json({ error: "workspaceId is required" }, { status: 400 });
  }

  const env = loadEnvConfig();
  const auth = await getAuth();
  const sessionData = await auth.api.getSession({
    headers: req.headers,
    query: { disableCookieCache: true },
  });

  if (!sessionData?.user || !sessionData.session) {
    return NextResponse.redirect(new URL("/signin", env.appUrl), 302);
  }

  const db = await getInitializedDb();
  try {
    await requireWorkspaceRole(db, sessionData.user.id, workspaceId, "agency_admin");
  } catch {
    return NextResponse.json(
      { error: "Forbidden: owner or agency_admin role required to connect channels" },
      { status: 403 }
    );
  }

  const stateToken = signChannelOAuthState(
    {
      userId: sessionData.user.id,
      workspaceId,
      channel,
    },
    env.authSecret
  );

  const callbackUrl = `${env.appUrl.replace(/\/$/, "")}/api/channels/oauth/${channel}/callback`;
  const liveProviderUrl = buildLiveProviderOAuthUrl({
    channel,
    stateToken,
    redirectUri: callbackUrl,
  });

  const targetUrl =
    liveProviderUrl ??
    `${env.appUrl.replace(/\/$/, "")}/oauth/channels/${channel}?state=${encodeURIComponent(stateToken)}`;

  const response = NextResponse.redirect(targetUrl, 302);
  response.cookies.set(OAUTH_STATE_COOKIE, stateToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.useSecureCookies,
    path: "/",
    maxAge: 60 * 15,
  });
  return response;
}
