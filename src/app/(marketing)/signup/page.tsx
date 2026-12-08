import type { Metadata } from "next";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { SignupForm } from "@/components/auth/SignupForm";
import { normalizeHandle } from "@/modules/workspaces/reserved-handles";

export const metadata: Metadata = {
  title: "Create Your TapFlow Storefront",
  description:
    "Claim your @handle, generate starter offers without paid API keys, and collect 0% platform fee payments.",
};

interface SignupPageProps {
  searchParams: Promise<{ handle?: string; plan?: string; currency?: string }>;
}

const SIGNUP_HIGHLIGHTS = [
  "Claim your tapflow.bio/@handle with instant publishing",
  "Generate 3 starter digital offers + 1 AutoDM flow with zero paid keys",
  "0% TapFlow platform commission on Direct UPI and BYO gateways",
  "Full workspace JSON export with zero platform lock-in",
] as const;

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const rawHandle = typeof params.handle === "string" ? normalizeHandle(params.handle) : "";
  const rawPlan =
    typeof params.plan === "string" && ["starter", "pro", "agency"].includes(params.plan)
      ? params.plan
      : undefined;
  const normalizedCurrency =
    typeof params.currency === "string" ? params.currency.trim().toUpperCase() : "";
  const initialCurrency =
    normalizedCurrency === "INR" || normalizedCurrency === "USD" ? normalizedCurrency : undefined;

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="min-w-0 lg:order-2 lg:col-span-6">
          <SignupForm
            initialHandle={rawHandle}
            initialPlan={rawPlan}
            initialCurrency={initialCurrency}
          />
        </div>

        <div className="min-w-0 lg:order-1 lg:col-span-6 lg:pt-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
            <span>HttpOnly Session Security · 0% Platform Fee</span>
          </div>

          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-5xl">
            Claim your{" "}
            <span className="font-serif font-normal italic text-primary">@handle</span> and
            launch in minutes.
          </h1>

          <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
            Start with one workspace or manage up to 15 creator storefronts from a single Agency
            login. Every change previews live before you publish.
          </p>

          <ul className="mt-8 space-y-3 border-t border-border pt-6">
            {SIGNUP_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-foreground">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-verified"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
