import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { orders } from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { hasOrderCapabilityOnRequest } from "@/modules/commerce/order-capability";
import { submitVerifiedReview } from "@/modules/commerce/reviews-referrals";

const SubmitReviewRequestSchema = z.object({
  buyerEmail: z.string().trim().email("Valid buyer email is required").max(254),
  rating: z.number().int().min(1, "Rating must be between 1 and 5").max(5),
  quote: z
    .string()
    .trim()
    .min(3, "Review quote must be at least 3 characters")
    .max(600, "Review quote must be 600 characters or fewer"),
  accessToken: z.string().trim().max(256).optional().nullable(),
});

/**
 * Verified buyer review submission endpoint (`POST /api/orders/[orderId]/review`).
 * Authorizes via buyer email match or order capability cookie/token and delegates to `submitVerifiedReview`.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ orderId: string }> }
): Promise<Response> {
  const { orderId } = await context.params;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = SubmitReviewRequestSchema.parse(rawBody);
    const env = loadEnvConfig();
    const db = await getInitializedDb();

    const hasCapability = hasOrderCapabilityOnRequest(
      req,
      orderId,
      parsed.accessToken,
      env.authSecret
    );

    if (!hasCapability) {
      const [order] = await db
        .select({ buyerEmail: orders.buyerEmail, status: orders.status })
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      const emailMatches =
        order &&
        order.status === "paid" &&
        order.buyerEmail.trim().toLowerCase() === parsed.buyerEmail.trim().toLowerCase();

      if (!emailMatches) {
        return NextResponse.json(
          { error: "Only paid buyers with matching order email or capability can submit a review" },
          { status: 403 }
        );
      }
    }

    const review = await submitVerifiedReview(db, {
      orderId,
      buyerEmail: parsed.buyerEmail,
      rating: parsed.rating,
      quote: parsed.quote,
    });

    return NextResponse.json({ ok: true, review }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid review payload" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to submit verified review. Please try again." },
      { status: 500 }
    );
  }
}
