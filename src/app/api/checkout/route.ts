import { NextResponse } from "next/server";
import { z } from "zod";
import { getInitializedDb } from "@/db";
import { loadEnvConfig } from "@/lib/env";
import { UserFacingError } from "@/lib/errors";
import { createCheckoutOrder, PAYMENT_RAIL_TYPES } from "@/modules/commerce/checkout";
import {
  getAttributionCookieName,
  getOrderCookieName,
  parseCookieHeader,
  signOrderAccessToken,
} from "@/modules/commerce/order-capability";

const ORDER_CAPABILITY_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

const CheckoutRequestSchema = z.object({
  workspaceId: z.string().trim().min(1, "Workspace ID is required"),
  productId: z.string().trim().min(1, "Product ID is required"),
  buyerEmail: z.string().trim().email("Valid buyer email is required").max(254),
  buyerPhone: z.string().trim().max(32).optional().nullable(),
  railType: z.enum(PAYMENT_RAIL_TYPES),
  includeBump: z.boolean().optional(),
  countryCode: z.string().trim().max(10).optional().nullable(),
  secretToken: z.string().trim().max(1024).optional().nullable(),
  pwywCustomMinor: z.number().int().nonnegative().optional().nullable(),
  buyerGstin: z.string().trim().max(32).optional().nullable(),
  buyerStateCode: z.string().trim().max(10).optional().nullable(),
  attributionToken: z.string().trim().max(1024).optional().nullable(),
  bookingStartsAt: z.string().trim().max(64).optional().nullable(),
  bookingDurationMinutes: z.number().int().min(5).max(480).optional().nullable(),
  couponCode: z.string().trim().max(32).optional().nullable(),
});

function normalizeIsoCountry(raw: string | null | undefined): string | undefined {
  const candidate = (raw ?? "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(candidate) || candidate === "XX" || candidate === "T1") {
    return undefined;
  }
  return candidate;
}

function resolveCountryCode(
  req: Request,
  bodyCountry: string | null | undefined,
  nodeEnv: "development" | "test" | "production"
): string | undefined {
  const headerCountry =
    normalizeIsoCountry(req.headers.get("x-vercel-ip-country")) ??
    normalizeIsoCountry(req.headers.get("cf-ipcountry"));

  if (headerCountry) {
    return headerCountry;
  }

  return nodeEnv !== "production" ? normalizeIsoCountry(bodyCountry) : undefined;
}

/**
 * Public checkout initialization endpoint (`POST /api/checkout`).
 * Ignores all client-supplied totals, reads attribution token from body or `HttpOnly` cookie,
 * computes authoritative price/tax/rail instructions server-side, and issues an order buyer capability.
 */
export async function POST(req: Request): Promise<Response> {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  try {
    const parsed = CheckoutRequestSchema.parse(rawBody);
    const env = loadEnvConfig();
    const countryCode = resolveCountryCode(req, parsed.countryCode, env.nodeEnv);
    const cookieAttributionToken = parseCookieHeader(
      req.headers.get("cookie"),
      getAttributionCookieName(parsed.workspaceId)
    );
    const attributionToken = parsed.attributionToken?.trim() || cookieAttributionToken;

    const db = await getInitializedDb();
    const result = await createCheckoutOrder(db, {
      workspaceId: parsed.workspaceId,
      productId: parsed.productId,
      buyerEmail: parsed.buyerEmail,
      buyerPhone: parsed.buyerPhone,
      railType: parsed.railType,
      includeBump: parsed.includeBump,
      countryCode,
      secretToken: parsed.secretToken,
      pwywCustomMinor: parsed.pwywCustomMinor,
      buyerGstin: parsed.buyerGstin,
      buyerStateCode: parsed.buyerStateCode,
      attributionToken,
      bookingStartsAt: parsed.bookingStartsAt,
      bookingDurationMinutes: parsed.bookingDurationMinutes,
      couponCode: parsed.couponCode,
    });

    const accessToken = signOrderAccessToken(result.order.id, env.authSecret);
    const response = NextResponse.json({ ...result, accessToken }, { status: 201 });

    response.cookies.set(getOrderCookieName(result.order.id), accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.useSecureCookies,
      path: "/",
      maxAge: ORDER_CAPABILITY_COOKIE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid checkout payload" },
        { status: 400 }
      );
    }
    if (error instanceof UserFacingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to initialize checkout. Please try again." },
      { status: 500 }
    );
  }
}
