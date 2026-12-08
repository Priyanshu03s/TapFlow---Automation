import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-border bg-surface-subtle">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2.5 text-base font-semibold tracking-tight text-foreground"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M3 4.5H13M8 4.5V12.5M10.5 9.5L13 12.5M13 12.5H10"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span>TapFlow</span>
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
