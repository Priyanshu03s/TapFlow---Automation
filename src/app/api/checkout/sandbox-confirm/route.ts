import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { orders, paymentRails } from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { settleOrderAsPaid } from "@/modules/commerce/checkout";
import { hasOrderCapabilityOnRequest } from "@/modules/commerce/order-capability";

const SandboxConfirmSchema = z.object({
  orderId: z.string().trim().min(1, "Order ID is required").max(128),
  accessToken: z.string().trim().max(256).optional().nullable(),
});

/**
 * Sandbox instant settlement endpoint (`POST /api/checkout/sandbox-confirm`).
 * Strictly gated by buyer order capability (`accessToken` or `tf_ord_<id>` cookie) and
 * restricted exclusively to `sandbox_test` orders in non-production or with an active sandbox rail.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = SandboxConfirmSchema.parse(rawBody);
    const env = loadEnvConfig();

    if (!hasOrderCapabilityOnRequest(req, parsed.orderId, parsed.accessToken, env.authSecret)) {
      return NextResponse.json({ error: "Forbidden: invalid order capability" }, { status: 403 });
    }

    const db = await getInitializedDb();
    const [order] = await db
      .select({
        id: orders.id,
        workspaceId: orders.workspaceId,
        railType: orders.railType,
        status: orders.status,
      })
      .from(orders)
      .where(eq(orders.id, parsed.orderId))
      .limit(1);

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (order.railType !== "sandbox_test") {
      return NextResponse.json(
        { error: "Sandbox confirmation is only permitted for sandbox_test orders" },
        { status: 403 }
      );
    }

    if (env.nodeEnv === "production") {
      const [activeSandboxRail] = await db
        .select({ id: paymentRails.id })
        .from(paymentRails)
        .where(
          and(
            eq(paymentRails.workspaceId, order.workspaceId),
            eq(paymentRails.railType, "sandbox_test"),
            eq(paymentRails.isLive, true)
          )
        )
        .limit(1);

      if (!activeSandboxRail) {
        return NextResponse.json(
          { error: "Sandbox rail is not active for this workspace" },
          { status: 403 }
        );
      }
    }

    const settled = await settleOrderAsPaid(db, {
      orderId: order.id,
      gatewayRef: `SBX-${nanoid(10)}`,
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyPaid: settled.alreadyPaid,
        order: settled.order,
        invoiceNumber: settled.invoiceNumber,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid sandbox confirmation payload" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to confirm sandbox payment. Please try again." },
      { status: 500 }
    );
  }
}
