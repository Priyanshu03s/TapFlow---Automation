import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { OrderFulfillmentView } from "@/components/orders/OrderFulfillmentView";
import { getInitializedDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import { getOrderCookieName, verifyOrderAccessToken } from "@/modules/commerce/order-capability";
import { getAuthorizedOrderDetails } from "@/modules/commerce/order-queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Fulfillment & GST Invoice · TapFlow",
};

interface OrderPageProps {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ access?: string }>;
}

export default async function OrderFulfillmentPage({ params, searchParams }: OrderPageProps) {
  const [{ orderId }, resolvedSearchParams, cookieStore, headerList] = await Promise.all([
    params,
    searchParams,
    cookies(),
    headers(),
  ]);

  const env = loadEnvConfig();
  const queryAccess = resolvedSearchParams.access?.trim() || null;
  const cookieAccess = cookieStore.get(getOrderCookieName(orderId))?.value?.trim() || null;
  const validQueryAccess = verifyOrderAccessToken(orderId, queryAccess, env.authSecret)
    ? queryAccess
    : null;
  const validCookieAccess = verifyOrderAccessToken(orderId, cookieAccess, env.authSecret)
    ? cookieAccess
    : null;
  const accessToken = validQueryAccess || validCookieAccess;

  let viewerUserId: string | null = null;
  if (!accessToken) {
    try {
      const auth = await getAuth();
      const sessionData = await auth.api.getSession({
        headers: headerList,
        query: { disableCookieCache: true },
      });
      viewerUserId = sessionData?.user?.id ?? null;
    } catch {
      viewerUserId = null;
    }
  }

  const db = await getInitializedDb();
  const details = await getAuthorizedOrderDetails(db, {
    orderId,
    accessToken,
    viewerUserId,
  });

  if (!details) {
    notFound();
  }

  return (
    <div className="min-h-dvh bg-surface-subtle text-foreground print:bg-white">
      <header className="border-b border-border bg-background print:hidden">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="inline-flex min-h-[44px] items-center">
            <BrandLogo size="sm" />
          </Link>

          <Link
            href={`/@${details.workspace.handle}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Back to @{details.workspace.handle}</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
        <OrderFulfillmentView
          details={details}
          accessToken={accessToken}
          appUrl={env.appUrl}
        />
      </main>
    </div>
  );
}
