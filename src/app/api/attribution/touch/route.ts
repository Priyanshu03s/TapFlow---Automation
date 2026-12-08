import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { recordAttributionTouch } from "@/modules/attribution";

const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

const AttributionTouchRequestSchema = z.object({
  workspaceId: z.string().trim().min(1, "Workspace ID is required").max(128),
  sourceChannel: z.string().trim().min(2, "Source channel is required").max(32),
  postOrKeywordRef: z.string().trim().max(160).optional().nullable(),
  utmJson: z.record(z.string(), z.string()).optional(),
});

/**
 * First-party attribution touch endpoint (`POST /api/attribution/touch`).
 * Records a workspace attribution touch, returns its HMAC-signed token, and sets an `HttpOnly` `tf_attr` cookie.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = AttributionTouchRequestSchema.parse(rawBody);
    const db = await getInitializedDb();
    const env = loadEnvConfig();

    const touch = await recordAttributionTouch(db, {
      workspaceId: parsed.workspaceId,
      sourceChannel: parsed.sourceChannel,
      postOrKeywordRef: parsed.postOrKeywordRef,
      utmJson: parsed.utmJson,
    });

    const response = NextResponse.json(
      {
        ok: true,
        touchId: touch.touchId,
        signedToken: touch.signedToken,
      },
      { status: 201 }
    );

    const safeWorkspaceCookieSuffix = parsed.workspaceId.replace(/[^a-zA-Z0-9_-]/g, "");
    const cookieName = safeWorkspaceCookieSuffix
      ? `tf_attr_${safeWorkspaceCookieSuffix}`
      : "tf_attr";

    response.cookies.set(cookieName, touch.signedToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.useSecureCookies,
      path: "/",
      maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid attribution touch payload" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      const status = error.message === "Workspace not found" ? 404 : 400;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json(
      { error: "Unable to record attribution touch. Please try again." },
      { status: 500 }
    );
  }
}
