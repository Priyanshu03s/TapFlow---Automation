import Link from "next/link";
import { BrandLogo } from "@/components/brand/BrandLogo";

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface-subtle">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-full pr-2 text-foreground transition-opacity hover:opacity-85"
            >
              <BrandLogo size="sm" variant="badge" />
            </Link>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              Creator storefronts, native WhatsApp and Instagram AutoDM, and direct settlement at
              0% TapFlow platform transaction fee.
            </p>
            <p className="mt-4 font-mono text-xs text-muted-foreground">
              0% Platform Fee · Direct UPI + BYO Gateways · INR &amp; USD
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-foreground">Platform</h2>
            <ul className="mt-3 space-y-1 text-sm">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Product Overview
                </Link>
              </li>
              <li>
                <Link
                  href="/pricing"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Pricing &amp; Savings Calculator
                </Link>
              </li>
              <li>
                <Link
                  href="/compare"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Feature Comparison
                </Link>
              </li>
              <li>
                <Link
                  href="/mcp"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  MCP &amp; AI Portal
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-foreground">Get Started</h2>
            <ul className="mt-3 space-y-1 text-sm">
              <li>
                <Link
                  href="/signup"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Claim Your @handle
                </Link>
              </li>
              <li>
                <Link
                  href="/signin"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Creator Sign In
                </Link>
              </li>
              <li>
                <Link
                  href="/pricing#faq"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  Billing &amp; Gateway FAQ
                </Link>
              </li>
              <li>
                <a
                  href="/llms.txt"
                  className="inline-flex min-h-[44px] items-center text-muted-foreground transition-colors hover:text-foreground"
                >
                  AI Directory (llms.txt)
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Copyright 2026 TapFlow. Built for creators, coaches, and talent agencies.</p>
          <p className="font-mono">Direct Settlement · Human-Safe MCP</p>
        </div>
      </div>
    </footer>
  );
}
