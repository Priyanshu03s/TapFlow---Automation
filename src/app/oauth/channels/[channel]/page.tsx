import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { getAuth } from "@/lib/auth";
import { loadEnvConfig } from "@/lib/env";
import {
  CHANNEL_OAUTH_DETAILS,
  OAUTH_STATE_COOKIE,
  isValidChannelKind,
  verifyChannelOAuthState,
} from "@/modules/channels/oauth";

export const dynamic = "force-dynamic";

interface ChannelOAuthConsentPageProps {
  params: Promise<{ channel: string }>;
  searchParams: Promise<{ state?: string }>;
}

export default async function ChannelOAuthConsentPage({
  params,
  searchParams,
}: ChannelOAuthConsentPageProps) {
  const [{ channel }, resolvedSearch, cookieStore, headerList] = await Promise.all([
    params,
    searchParams,
    cookies(),
    headers(),
  ]);

  if (!isValidChannelKind(channel)) {
    notFound();
  }

  const env = loadEnvConfig();
  const stateParam = resolvedSearch.state?.trim() ?? "";
  const cookieState = cookieStore.get(OAUTH_STATE_COOKIE)?.value?.trim() ?? "";

  if (!stateParam || stateParam !== cookieState) {
    redirect(`/dashboard/automations?channel=${channel}&oauth_error=invalid_state`);
  }

  const payload = verifyChannelOAuthState(stateParam, env.authSecret);
  if (!payload || payload.channel !== channel) {
    redirect(`/dashboard/automations?channel=${channel}&oauth_error=expired_state`);
  }

  const auth = await getAuth();
  const sessionData = await auth.api.getSession({
    headers: headerList,
    query: { disableCookieCache: true },
  });
  if (!sessionData?.user || sessionData.user.id !== payload.userId) {
    redirect("/signin");
  }

  const meta = CHANNEL_OAUTH_DETAILS[channel];

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-subtle px-4 py-12 text-foreground">
      <section className="w-full max-w-md rounded-3xl border border-border bg-background p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
          <BrandLogo size="sm" />
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground">
            <Lock className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>OAuth Consent</span>
          </span>
        </div>

        <h1 className="mt-5 text-xl font-semibold tracking-tight text-foreground">
          Connect {meta.label} to TapFlow
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {meta.providerName} · Authorizing workspace access for{" "}
          <span className="font-mono font-semibold text-foreground">{sessionData.user.name}</span>.
        </p>

        <div className="mt-5 rounded-2xl border border-border bg-surface-subtle p-4">
          <p className="text-xs font-semibold text-foreground">
            TapFlow requests permission to:
          </p>
          <ul className="mt-2.5 space-y-2 text-xs text-muted-foreground">
            {meta.permissions.map((perm) => (
              <li key={perm} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
                <span>{perm}</span>
              </li>
            ))}
          </ul>
        </div>

        <form
          action={`/api/channels/oauth/${channel}/callback`}
          method="POST"
          className="mt-5 space-y-4"
        >
          <input type="hidden" name="state" value={stateParam} />
          <input type="hidden" name="approved" value="1" />

          <div>
            <label
              htmlFor="oauth-account-handle"
              className="block text-xs font-semibold text-foreground"
            >
              {meta.label} Account Handle or ID
            </label>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{meta.accountHint}</p>
            <input
              id="oauth-account-handle"
              name="accountHandle"
              type="text"
              required
              placeholder={meta.accountPlaceholder}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
            />
          </div>

          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
            <span>Credentials are encrypted with AES-256-GCM inside your workspace vault.</span>
          </p>

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
            <button
              type="submit"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Allow &amp; Connect {meta.label}
            </button>
            <Link
              href={`/dashboard/automations?channel=${channel}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground hover:bg-background"
            >
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
