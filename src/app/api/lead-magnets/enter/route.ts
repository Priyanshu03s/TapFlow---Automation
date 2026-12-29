import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getInitializedDb } from "@/db";
import { UserFacingError } from "@/lib/errors";
import { submitLeadMagnetEntry } from "@/modules/lead-magnets/service";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const db = await getInitializedDb();
    const result = await submitLeadMagnetEntry(db, {
      campaignId: typeof body.campaignId === "string" ? body.campaignId : "",
      name: typeof body.name === "string" ? body.name : "",
      email: typeof body.email === "string" ? body.email : "",
      phone: typeof body.phone === "string" ? body.phone : undefined,
      socialHandle: typeof body.socialHandle === "string" ? body.socialHandle : undefined,
      responses:
        body.responses && typeof body.responses === "object" && !Array.isArray(body.responses)
          ? (body.responses as Record<string, string>)
          : undefined,
      refCode: typeof body.refCode === "string" ? body.refCode : undefined,
    });

    return NextResponse.json({ ok: true, data: result }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { ok: false, error: error.issues[0]?.message ?? "Invalid registration details" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: "Unable to submit entry right now." },
      { status: 500 }
    );
  }
}
