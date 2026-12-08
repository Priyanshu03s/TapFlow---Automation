import path from "node:path";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getInitializedDb } from "@/db";
import { entitlements, orders, products } from "@/db/schema";
import { createStorageAdapter } from "@/modules/storage";

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".zip": "application/zip",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
};

function sanitizeDownloadFilename(assetKey: string): string {
  const base = path.posix.basename(assetKey);
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned || "download";
}

function resolveSafeContentType(filename: string): string {
  const ext = path.posix.extname(filename).toLowerCase();
  return CONTENT_TYPE_BY_EXT[ext] ?? "application/octet-stream";
}

function forbiddenAccessResponse(): NextResponse {
  return NextResponse.json(
    { ok: false, error: "Download access revoked or order not paid" },
    { status: 403 }
  );
}

async function hasActiveDownloadEntitlement(
  orderId: string,
  buyerEmail: string,
  assetKey: string
): Promise<boolean> {
  const db = await getInitializedDb();
  const cleanEmail = buyerEmail.trim().toLowerCase();

  const [order] = await db
    .select({
      id: orders.id,
      status: orders.status,
      buyerEmail: orders.buyerEmail,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order || order.status !== "paid" || order.buyerEmail.trim().toLowerCase() !== cleanEmail) {
    return false;
  }

  const rows = await db
    .select({
      buyerEmail: entitlements.buyerEmail,
      grantType: entitlements.grantType,
      expiresAt: entitlements.expiresAt,
      revokedAt: entitlements.revokedAt,
      fulfillmentJson: products.fulfillmentJson,
    })
    .from(entitlements)
    .innerJoin(products, eq(entitlements.productId, products.id))
    .where(eq(entitlements.orderId, order.id));

  const now = new Date();
  const matchingKeyRows = rows.filter((row) => row.fulfillmentJson?.fileKey === assetKey);
  const candidates = matchingKeyRows.length > 0 ? matchingKeyRows : rows;

  return candidates.some(
    (row) =>
      row.buyerEmail.trim().toLowerCase() === cleanEmail &&
      row.revokedAt === null &&
      (!row.expiresAt || row.expiresAt > now) &&
      (row.grantType === "file" || row.grantType === "course")
  );
}

/**
 * Signed entitlement file download endpoint (`GET /api/entitlements/[token]`).
 * Verifies short-lived HMAC token, checks live DB paid order and unrevoked entitlement state,
 * and serves the asset as a non-sniffable private attachment.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
): Promise<Response> {
  const { token } = await context.params;

  let decodedToken: string;
  try {
    decodedToken = decodeURIComponent(token);
  } catch {
    return NextResponse.json({ error: "Invalid download token" }, { status: 403 });
  }

  try {
    const storage = createStorageAdapter();
    const asset = await storage.verifyAndReadAsset(decodedToken);
    const authorized = await hasActiveDownloadEntitlement(
      asset.orderId,
      asset.buyerEmail,
      asset.assetKey
    );
    if (!authorized) {
      return forbiddenAccessResponse();
    }

    const filename = sanitizeDownloadFilename(asset.assetKey);

    return new NextResponse(new Uint8Array(asset.content), {
      status: 200,
      headers: {
        "Content-Type": resolveSafeContentType(filename),
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(asset.content.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const errno = (error as NodeJS.ErrnoException | null)?.code;
    if (errno === "ENOENT") {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }
    if (
      error instanceof Error &&
      /signature|expired|malformed|payload|invalid/i.test(error.message)
    ) {
      return NextResponse.json({ error: "Invalid or expired download link" }, { status: 403 });
    }
    return NextResponse.json({ error: "Unable to serve entitlement asset" }, { status: 500 });
  }
}
