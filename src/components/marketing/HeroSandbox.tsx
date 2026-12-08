"use client";

import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { FormEvent, useId, useState } from "react";
import { buildClaimHandleHref, validateClaimHandle } from "@/lib/handle-routing";

type ChannelKey = "whatsapp" | "instagram" | "telegram";

interface ChannelPreviewData {
  key: ChannelKey;
  label: string;
  triggerLabel: string;
  incomingPrompt: string;
  matchedRule: string;
  replyPreview: string;
  offerTitle: string;
  offerKind: string;
  offerPrice: string;
  attributionRef: string;
  settlementRail: string;
}

const CHANNEL_PREVIEWS: Record<ChannelKey, ChannelPreviewData> = {
  whatsapp: {
    key: "whatsapp",
    label: "WhatsApp DM",
    triggerLabel: "Inbound WhatsApp message",
    incomingPrompt: '"Send MACRO plan bhai"',
    matchedRule: "Matched keyword: PLAN (fuzzy Hinglish)",
    replyPreview: "Here is the 8-Week Strength Progression Plan from @ananya. Tap to unlock:",
    offerTitle: "8-Week Strength Progression Plan",
    offerKind: "Digital Course",
    offerPrice: "₹1,499",
    attributionRef: "attr_wa_9f2a",
    settlementRail: "Direct UPI · 0% Fee",
  },
  instagram: {
    key: "instagram",
    label: "Instagram Reel",
    triggerLabel: "Reel comment trigger",
    incomingPrompt: 'Commented "STACK" on Launch Reel',
    matchedRule: "Matched keyword: STACK (auto-reply + DM)",
    replyPreview: "Thanks for commenting STACK. Grab the Full-Stack Launch Checklist & Kit:",
    offerTitle: "Full-Stack Launch Checklist & Kit",
    offerKind: "Digital Bundle",
    offerPrice: "₹1,499",
    attributionRef: "attr_ig_4c81",
    settlementRail: "Direct UPI · 0% Fee",
  },
  telegram: {
    key: "telegram",
    label: "Telegram VIP",
    triggerLabel: "Channel bot command",
    incomingPrompt: 'Sent "/join" in Subscriber Room',
    matchedRule: "Matched command: /join (member renewal)",
    replyPreview: "Renew your private cohort seat and unlock weekly teardown notes:",
    offerTitle: "VIP Teardown Cohort Pass",
    offerKind: "Community Access",
    offerPrice: "₹1,499",
    attributionRef: "attr_tg_7b10",
    settlementRail: "Direct UPI · 0% Fee",
  },
};

const CHANNEL_ORDER: readonly ChannelKey[] = ["whatsapp", "instagram", "telegram"];

export function HeroSandbox() {
  const router = useRouter();
  const [handleInput, setHandleInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeChannel, setActiveChannel] = useState<ChannelKey>("whatsapp");
  const errorId = useId();
  const tabBaseId = useId();

  const preview = CHANNEL_PREVIEWS[activeChannel];

  function handleClaimSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = handleInput.trim();
    if (!trimmed) {
      setErrorMsg(null);
      router.push("/signup");
      return;
    }

    const check = validateClaimHandle(trimmed);
    if (!check.ok) {
      setErrorMsg(check.reason);
      return;
    }

    setErrorMsg(null);
    router.push(buildClaimHandleHref(trimmed));
  }

  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-14 lg:px-8 lg:pb-24 lg:pt-16">
      <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
            <span>0% Platform Fee on Direct UPI &amp; BYO Gateways</span>
          </div>

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
            Turn every DM into{" "}
            <span className="font-serif font-normal italic text-primary">
              instant revenue
            </span>{" "}
            without platform cuts.
          </h1>

          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Publish your <span className="font-mono text-sm text-foreground">tapflow.bio/@handle</span>{" "}
            storefront in minutes, automate WhatsApp, Instagram, and Telegram DMs, and settle
            orders straight to your own UPI ID or payment gateway.
          </p>

          <form onSubmit={handleClaimSubmit} className="mt-8 max-w-lg" noValidate>
            <label htmlFor="claim-handle" className="sr-only">
              Claim your TapFlow handle
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:rounded-full sm:border sm:border-border sm:bg-surface-subtle sm:p-1.5 sm:focus-within:border-primary">
              <div className="flex min-h-[44px] flex-1 items-center rounded-full border border-border bg-background px-4 sm:border-0 sm:bg-transparent sm:px-3">
                <span className="select-none font-mono text-sm text-muted-foreground">
                  tapflow.bio/
                </span>
                <input
                  id="claim-handle"
                  name="handle"
                  type="text"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={handleInput}
                  onChange={(e) => {
                    setHandleInput(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  aria-describedby={errorMsg ? errorId : undefined}
                  aria-invalid={errorMsg ? true : undefined}
                  placeholder="@ananya"
                  className="min-h-[44px] w-full bg-transparent pl-1 font-mono text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-primary-hover active:scale-[0.97]"
              >
                <span>Claim &amp; Start Free</span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>
            {errorMsg ? (
              <p id={errorId} role="alert" className="mt-2 px-2 text-xs font-medium text-red-700">
                {errorMsg}
              </p>
            ) : (
              <p className="mt-2.5 px-2 text-xs text-muted-foreground">
                No credit card required. Generate 3 starter offers + 1 AutoDM flow with zero paid
                API keys.
              </p>
            )}
          </form>

          <dl className="mt-8 grid max-w-lg grid-cols-3 gap-4 border-t border-border pt-6">
            <div>
              <dt className="text-xs text-muted-foreground">Platform Fee</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                0%
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Native Channels</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-foreground">
                WA · IG · TG
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Agent Guard</dt>
              <dd className="mt-1 font-mono text-lg font-semibold text-foreground">
                MCP Diffs
              </dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-3xl border border-border bg-surface-subtle p-4 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  Interactive Channel Sandbox
                </p>
                <p className="mt-0.5 font-mono text-xs font-medium text-foreground">
                  tapflow.bio/@ananya
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-verified-surface px-3 py-1 text-xs font-medium text-verified-ink">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Live Flow Preview</span>
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Preview automation channel"
              className="mt-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-[#f0f1f2] p-1"
            >
              {CHANNEL_ORDER.map((channelKey) => {
                const item = CHANNEL_PREVIEWS[channelKey];
                const isSelected = activeChannel === channelKey;
                return (
                  <button
                    key={channelKey}
                    id={`${tabBaseId}-tab-${channelKey}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`${tabBaseId}-panel`}
                    onClick={() => setActiveChannel(channelKey)}
                    className={
                      isSelected
                        ? "inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border bg-background px-2 text-xs font-semibold text-foreground shadow-xs transition-[background-color,color] duration-150 sm:text-sm"
                        : "inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 text-xs font-medium text-muted-foreground transition-[background-color,color] duration-150 hover:text-foreground sm:text-sm"
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div
              id={`${tabBaseId}-panel`}
              role="tabpanel"
              aria-labelledby={`${tabBaseId}-tab-${activeChannel}`}
              className="mt-4 space-y-3"
            >
              <div className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    {activeChannel === "telegram" ? (
                      <Send className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    ) : (
                      <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    )}
                    <span>{preview.triggerLabel}</span>
                  </span>
                  <span className="font-mono">{preview.attributionRef}</span>
                </div>

                <p className="mt-3 rounded-xl bg-surface-subtle px-3.5 py-2.5 font-mono text-xs text-foreground">
                  {preview.incomingPrompt}
                </p>

                <div className="mt-2.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{preview.matchedRule}</span>
                </div>

                <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
                  <p className="text-xs leading-relaxed text-foreground">
                    {preview.replyPreview}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background"
                    >
                      AN
                    </div>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">
                        {preview.offerKind}
                      </p>
                      <p className="text-sm font-semibold text-foreground">
                        {preview.offerTitle}
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 font-mono text-lg font-semibold tabular-nums text-foreground">
                    {preview.offerPrice}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-verified-surface px-3 py-1 text-xs font-semibold text-verified-ink">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{preview.offerPrice} UPI Verified</span>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">
                    0% Fee Attribution · {preview.settlementRail}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
