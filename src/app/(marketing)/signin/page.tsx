import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { SigninForm } from "@/components/auth/SigninForm";

export const metadata: Metadata = {
  title: "Sign In to TapFlow",
  description: "Access your TapFlow storefront studio, offers, and agency workspaces.",
};

interface SigninPageProps {
  searchParams: Promise<{ next?: string }>;
}

function resolveSafeNextPath(rawNext?: string): string {
  if (
    !rawNext ||
    !rawNext.startsWith("/") ||
    rawNext.startsWith("//") ||
    rawNext.startsWith("/\\")
  ) {
    return "/dashboard/storefront";
  }
  try {
    const parsed = new URL(rawNext, "http://tapflow.local");
    if (parsed.origin !== "http://tapflow.local") {
      return "/dashboard/storefront";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/dashboard/storefront";
  }
}

export default async function SigninPage({ searchParams }: SigninPageProps) {
  const params = await searchParams;
  const nextPath = resolveSafeNextPath(params.next);

  return (
    <section className="mx-auto max-w-lg px-4 py-12 sm:px-6 sm:py-16">
      <div className="mb-6 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
          <span>TapFlow Creator &amp; Agency Studio</span>
        </div>

        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Sign in to your{" "}
          <span className="font-serif font-normal italic text-primary">studio</span>
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage your storefront offers, theme presets, and client workspaces.
        </p>
      </div>

      <SigninForm nextPath={nextPath} />
    </section>
  );
}
