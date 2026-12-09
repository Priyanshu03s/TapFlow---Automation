import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { UserFacingError } from "@/lib/errors";
import { recordStorefrontEvent, STOREFRONT_TELEMETRY_EVENTS } from "@/modules/storefront/studio-analytics";

const StorefrontEventRequestSchema = z.object({
  workspaceId: z.string().trim().min(1, "Workspace ID is required").max(128),
  eventName: z.enum(STOREFRONT_TELEMETRY_EVENTS),
  productId: z.string().trim().max(128).optional().nullable(),
  sourceChannel: z.string().trim().max(32).optional().nullable(),
});

/**
 * First-party public storefront telemetry endpoint (`POST /api/storefront/event`).
 * Logs privacy-safe `storefront_view` and `offer_click` funnel events without storing buyer PII.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = StorefrontEventRequestSchema.parse(rawBody);
    const db = await getInitializedDb();
    const recorded = await recordStorefrontEvent(db, parsed);
    return NextResponse.json({ ok: true, ...recorded }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid storefront telemetry event" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return NextResponse.json(
      { error: "Unable to record storefront event." },
      { status: 500 }
    );
  }
}
