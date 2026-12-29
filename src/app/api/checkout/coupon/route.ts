import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { products } from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { evaluateCouponForCheckout } from "@/modules/audience/service";
import { resolveOfferPrice } from "@/modules/commerce/pricing-tax";

const CouponQuoteSchema = z.object({
  workspaceId: z.string().trim().min(1),
  productId: z.string().trim().min(1),
  code: z.string().trim().min(1, "Enter a promo code"),
  includeBump: z.boolean().optional(),
  secretToken: z.string().trim().max(1024).optional().nullable(),
  pwywCustomMinor: z.number().int().nonnegative().optional().nullable(),
});

/**
 * Public checkout quote endpoint (`POST /api/checkout/coupon`) that validates a promo code
 * and returns the discounted minor total without mutating database state.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  try {
    const parsed = CouponQuoteSchema.parse(rawBody);
    const db = await getInitializedDb();
    const env = loadEnvConfig();

    const [product] = await db
      .select({
        id: products.id,
        workspaceId: products.workspaceId,
        priceMinor: products.priceMinor,
        currency: products.currency,
        geoPppUsdMinor: products.geoPppUsdMinor,
        pwywMinMinor: products.pwywMinMinor,
        taxRateBps: products.taxRateBps,
        bumpProductId: products.bumpProductId,
        bumpDiscountBps: products.bumpDiscountBps,
        status: products.status,
      })
      .from(products)
      .where(and(eq(products.id, parsed.productId), eq(products.workspaceId, parsed.workspaceId)))
      .limit(1);

    if (!product || product.status !== "published") {
      return NextResponse.json({ error: "Selected offer is unavailable." }, { status: 404 });
    }

    let bumpProduct: typeof product | null = null;
    if (parsed.includeBump && product.bumpProductId) {
      const [foundBump] = await db
        .select({
          id: products.id,
          workspaceId: products.workspaceId,
          priceMinor: products.priceMinor,
          currency: products.currency,
          geoPppUsdMinor: products.geoPppUsdMinor,
          pwywMinMinor: products.pwywMinMinor,
          taxRateBps: products.taxRateBps,
          bumpProductId: products.bumpProductId,
          bumpDiscountBps: products.bumpDiscountBps,
          status: products.status,
        })
        .from(products)
        .where(
          and(
            eq(products.id, product.bumpProductId),
            eq(products.workspaceId, parsed.workspaceId),
            eq(products.status, "published")
          )
        )
        .limit(1);
      bumpProduct = foundBump ?? null;
    }

    const countryCode =
      req.headers.get("x-vercel-ip-country") ?? req.headers.get("cf-ipcountry") ?? undefined;
    const quote = resolveOfferPrice({
      product,
      countryCode,
      secretToken: parsed.secretToken,
      pwywCustomMinor: parsed.pwywCustomMinor,
      bumpProduct,
      includeBump: Boolean(parsed.includeBump),
      secret: env.authSecret,
    });

    const evaluated = await evaluateCouponForCheckout(db, {
      workspaceId: parsed.workspaceId,
      productId: product.id,
      code: parsed.code,
      subtotalMinor: quote.grossMinor,
      currency: quote.currency,
    });

    return NextResponse.json({
      coupon: evaluated,
      subtotalMinor: quote.grossMinor,
      currency: quote.currency,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid promo code request" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Unable to validate promo code" }, { status: 500 });
  }
}
