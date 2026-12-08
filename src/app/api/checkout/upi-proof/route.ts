import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { UserFacingError } from "@/lib/errors";
import { dispatchTelegramUpiAlert } from "@/modules/automations/telegram-ops";
import { submitUpiProof } from "@/modules/commerce/checkout";

const UpiProofRequestSchema = z.object({
  orderId: z.string().trim().min(1, "Order ID is required"),
  buyerEmail: z.string().trim().email("Buyer email is required").max(254),
  utrReference: z.string().trim().min(1, "UTR reference is required").max(64),
});

/**
 * Records a buyer's Direct UPI UTR proof (`POST /api/checkout/upi-proof`).
 * Requires matching `buyerEmail` at the HTTP boundary to prevent unauthenticated order ID probing.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = UpiProofRequestSchema.parse(rawBody);
    const db = await getInitializedDb();
    const order = await submitUpiProof(db, {
      orderId: parsed.orderId,
      buyerEmail: parsed.buyerEmail,
      utrReference: parsed.utrReference,
    });

    try {
      await dispatchTelegramUpiAlert(db, {
        orderId: order.orderId,
        enableLiveTransport: process.env.TAPFLOW_LIVE_CHANNEL_SEND === "true",
      });
    } catch {
      // Non-fatal: buyer UTR submission succeeds even if optional Telegram Ops alert fails
    }

    return NextResponse.json(
      {
        ok: true,
        orderId: order.orderId,
        status: order.status,
        utrReference: order.utrReference,
        order,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid UPI proof request" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to record UPI proof. Please try again." },
      { status: 500 }
    );
  }
}
