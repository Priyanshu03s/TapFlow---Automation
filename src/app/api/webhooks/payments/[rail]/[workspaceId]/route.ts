import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { orders, paymentRails } from "@/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { isPaymentRailType, settleOrderAsPaid } from "@/modules/commerce/checkout";
import { getPaymentRailAdapter } from "@/modules/payments/adapters";
import type { ParsedWebhookEvent } from "@/modules/payments/types";

function extractWebhookSecret(decrypted: string): string | null {
  const trimmed = decrypted.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (typeof parsed === "string") {
      return parsed.trim() || null;
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      for (const field of ["webhookSecret", "secret", "keySecret", "clientSecret"]) {
        if (typeof record[field] === "string" && record[field].trim()) {
          return record[field].trim();
        }
      }
      return null;
    }
  } catch {
    // Plaintext secret string stored directly inside encrypted envelope.
  }
  return trimmed;
}

/**
 * Payment rail webhook receiver (`POST /api/webhooks/payments/[rail]/[workspaceId]`).
 * Reads raw request text, decrypts workspace rail secret, verifies constant-time HMAC signature,
 * enforces workspace ownership on `event.orderId`, and settles idempotently.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ rail: string; workspaceId: string }> }
): Promise<Response> {
  const { rail, workspaceId } = await context.params;
  const cleanWorkspaceId = workspaceId.trim();
  if (!cleanWorkspaceId || !isPaymentRailType(rail)) {
    return NextResponse.json({ error: "Unsupported payment rail or workspace" }, { status: 400 });
  }

  const rawBody = await req.text();

  try {
    const env = loadEnvConfig();
    const db = await getInitializedDb();

    const [railRow] = await db
      .select({
        id: paymentRails.id,
        encryptedSecrets: paymentRails.encryptedSecrets,
      })
      .from(paymentRails)
      .where(
        and(
          eq(paymentRails.workspaceId, cleanWorkspaceId),
          eq(paymentRails.railType, rail),
          eq(paymentRails.isLive, true)
        )
      )
      .orderBy(desc(paymentRails.isDefault))
      .limit(1);

    if (!railRow?.encryptedSecrets) {
      return NextResponse.json({ error: "Webhook verification failed" }, { status: 401 });
    }

    let webhookSecret: string | null = null;
    try {
      const decrypted = decryptSecret(railRow.encryptedSecrets, env.encryptionKey);
      webhookSecret = extractWebhookSecret(decrypted);
    } catch {
      return NextResponse.json({ error: "Webhook verification failed" }, { status: 401 });
    }

    if (!webhookSecret) {
      return NextResponse.json({ error: "Webhook verification failed" }, { status: 401 });
    }

    const adapter = getPaymentRailAdapter(rail);
    const verified = adapter.verifyWebhookSignature({
      rawBody,
      headers: req.headers,
      secret: webhookSecret,
    });
    if (!verified) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }

    let event: ParsedWebhookEvent;
    try {
      event = adapter.parseWebhookEvent(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
    }

    if (event.eventType !== "payment.paid") {
      return NextResponse.json({ ok: true, ignored: true, alreadyPaid: false }, { status: 200 });
    }

    if (!event.orderId) {
      return NextResponse.json({ error: "Webhook event missing orderId" }, { status: 400 });
    }

    if (event.amountMinor === null || !Number.isInteger(event.amountMinor)) {
      return NextResponse.json(
        { ok: false, error: "Webhook payload missing integer amount" },
        { status: 400 }
      );
    }

    const [order] = await db
      .select({
        id: orders.id,
        currency: orders.currency,
        railType: orders.railType,
      })
      .from(orders)
      .where(and(eq(orders.id, event.orderId), eq(orders.workspaceId, cleanWorkspaceId)))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: "Order not found in workspace" }, { status: 404 });
    }

    if (order.railType !== rail) {
      return NextResponse.json(
        { ok: false, error: "Order payment rail mismatch" },
        { status: 400 }
      );
    }

    if (event.currency && event.currency.toUpperCase() !== order.currency.toUpperCase()) {
      return NextResponse.json({ error: "Settled currency mismatch" }, { status: 400 });
    }

    const settled = await settleOrderAsPaid(db, {
      orderId: order.id,
      gatewayRef: event.gatewayRef ?? undefined,
      expectedAmountMinor: event.amountMinor,
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyPaid: settled.alreadyPaid,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
