"use client";

import Link from "next/link";
import { CheckCircle2, Circle, Copy, ExternalLink, Sparkles, Wallet } from "lucide-react";
import { useState } from "react";

interface StoreLaunchChecklistProps {
  workspaceHandle: string;
  publishedCount: number;
  hasActivePaymentRail: boolean;
  onStartQuickOffer: () => void;
  onCopyStoreLink: () => Promise<void>;
}

export function StoreLaunchChecklist({
  workspaceHandle,
  publishedCount,
  hasActivePaymentRail,
  onStartQuickOffer,
  onCopyStoreLink,
}: StoreLaunchChecklistProps) {
  const [linkSharedStepDone, setLinkSharedStepDone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const hasOffer = publishedCount > 0;
  const completedCount =
    (hasOffer ? 1 : 0) + (hasActivePaymentRail ? 1 : 0) + (linkSharedStepDone ? 1 : 0);
  const allComplete = hasOffer && hasActivePaymentRail && linkSharedStepDone;

  if (dismissed) {
    return (
      <div className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-2.5 text-xs">
        <span className="font-medium text-muted-foreground">
          Launch guide ({completedCount}/3 complete)
        </span>
        <button
          type="button"
          onClick={() => setDismissed(false)}
          className="min-h-[36px] rounded-full px-3 font-semibold text-primary hover:bg-surface-subtle"
        >
          Show guide
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Beginner storefront launch checklist"
      className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
            Launch Checklist · {completedCount} of 3 ready
          </p>
          <h2 className="mt-1 text-base font-semibold text-foreground">
            {allComplete
              ? "Your storefront is ready to earn"
              : "Go live in 3 simple steps (0% TapFlow fee)"}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          Hide guide
        </button>
      </div>

      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        <li className="flex flex-col justify-between rounded-2xl border border-border bg-surface-subtle p-3.5">
          <div>
            <div className="flex items-center gap-2">
              {hasOffer ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="text-xs font-semibold text-foreground">
                1. Publish 1st offer
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {hasOffer
                ? `${publishedCount} live offer${publishedCount === 1 ? "" : "s"} visible on @${workspaceHandle}.`
                : "Generate a starter kit below or add a product, 1:1 call, or link."}
            </p>
          </div>
          {!hasOffer ? (
            <button
              type="button"
              onClick={onStartQuickOffer}
              className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create 1st Offer</span>
            </button>
          ) : null}
        </li>

        <li className="flex flex-col justify-between rounded-2xl border border-border bg-surface-subtle p-3.5">
          <div>
            <div className="flex items-center gap-2">
              {hasActivePaymentRail ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="text-xs font-semibold text-foreground">
                2. Connect payout rail
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              {hasActivePaymentRail
                ? "Direct payouts configured — money goes straight to your account."
                : "Add your Direct UPI ID, Razorpay, Cashfree, or Stripe key."}
            </p>
          </div>
          <Link
            href="/dashboard/payments"
            className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-primary"
          >
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasActivePaymentRail ? "Manage Payouts" : "Connect Payments"}</span>
          </Link>
        </li>

        <li className="flex flex-col justify-between rounded-2xl border border-border bg-surface-subtle p-3.5">
          <div>
            <div className="flex items-center gap-2">
              {linkSharedStepDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="text-xs font-semibold text-foreground">
                3. Share your link
              </span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
              Paste tapflow.bio/@{workspaceHandle} in Instagram, YouTube, or WhatsApp bio.
            </p>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await onCopyStoreLink();
                setLinkSharedStepDone(true);
              }}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 text-xs font-semibold text-foreground hover:border-primary"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy Link</span>
            </button>
            <Link
              href={`/@${workspaceHandle}`}
              className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-border bg-background px-3 text-xs font-semibold text-primary hover:border-primary"
              aria-label={`Open public storefront @${workspaceHandle}`}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </li>
      </ol>
    </section>
  );
}
