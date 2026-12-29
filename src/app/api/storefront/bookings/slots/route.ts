import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { getPublicBookingSlotsForProduct } from "@/modules/bookings/service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const handle = searchParams.get("handle")?.trim() ?? "";
  const productId = searchParams.get("productId")?.trim() ?? "";

  if (!handle || !productId) {
    return NextResponse.json(
      { ok: false, error: "handle and productId are required." },
      { status: 400 }
    );
  }

  const db = await getInitializedDb();
  const data = await getPublicBookingSlotsForProduct(db, { handle, productId });
  if (!data) {
    return NextResponse.json(
      { ok: false, error: "Booking offer not found." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { ok: true, ...data },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
