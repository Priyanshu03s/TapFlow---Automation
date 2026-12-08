import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { parseCookieHeader } from "@/modules/commerce/order-capability";
import { recordShareBonusVisit } from "@/modules/commerce/reviews-referrals";

const VISITOR_COOKIE_NAME = "tf_visitor";
const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const ShareVisitRequestSchema = z.object({
  shareCode: z.string().trim().min(1, "Share code is required").max(64),
  visitorHash: z.string().trim().min(1).max(256).optional().nullable(),
});

/**
 * Share-to-Unlock referral visit endpoint (`POST /api/orders/share-visit`).
 * Uses explicit `visitorHash` or falls back to an `HttpOnly` `tf_visitor` cookie.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = ShareVisitRequestSchema.parse(rawBody);
    const env = loadEnvConfig();
    const existingCookieVisitor = parseCookieHeader(req.headers.get("cookie"), VISITOR_COOKIE_NAME);
    const generatedVisitor = !parsed.visitorHash && !existingCookieVisitor ? `vis_${nanoid(16)}` : null;
    const visitorHash = parsed.visitorHash || existingCookieVisitor || generatedVisitor!;

    const db = await getInitializedDb();
    const result = await recordShareBonusVisit(db, {
      shareCode: parsed.shareCode,
      visitorHash,
    });

    const response = NextResponse.json(
      {
        orderId: result.orderId,
        shareCount: result.shareCount,
        shareThreshold: result.shareThreshold,
        unlocked: result.unlocked,
        bonusTitle: result.bonusTitle,
        bonusTargetUrl: result.bonusTargetUrl,
      },
      { status: 200 }
    );

    if (generatedVisitor) {
      response.cookies.set(VISITOR_COOKIE_NAME, generatedVisitor, {
        httpOnly: true,
        sameSite: "lax",
        secure: env.useSecureCookies,
        path: "/",
        maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
      });
    }

    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid share visit payload" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to record share visit. Please try again." },
      { status: 500 }
    );
  }
}
