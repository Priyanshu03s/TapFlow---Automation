"use client";

import { ArrowUpRight, Check, CheckCircle2, Copy, Gift, Share2, Sparkles } from "lucide-react";
import { FormEvent, useState } from "react";
import {
  THEME_STYLE_SPECS,
  type LeadMagnetCustomField,
  type LeadMagnetThemeStyle,
} from "@/modules/lead-magnets/presets";
import type { LeadMagnetCampaignType } from "@/modules/lead-magnets/service";

interface PublicLeadMagnetFormProps {
  workspaceHandle: string;
  campaignId: string;
  campaignSlug: string;
  campaignType: LeadMagnetCampaignType;
  rewardLabel: string;
  requirePhone: boolean;
  themeStyle: LeadMagnetThemeStyle;
  customFields: LeadMagnetCustomField[];
  buttonText: string | null;
  buttonColorHex: string | null;
  buttonTextColorHex: string | null;
  refCode?: string;
  isClosed: boolean;
}

export function PublicLeadMagnetForm({
  workspaceHandle,
  campaignId,
  campaignSlug,
  campaignType,
  rewardLabel,
  requirePhone,
  themeStyle,
  customFields,
  buttonText,
  buttonColorHex,
  buttonTextColorHex,
  refCode,
  isClosed,
}: PublicLeadMagnetFormProps) {
  const theme = THEME_STYLE_SPECS[themeStyle];
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [socialHandle, setSocialHandle] = useState("");
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [unlocked, setUnlocked] = useState<{
    rewardLabel: string;
    deliveryUrl: string | null;
    successTitle: string | null;
    customThankYouMessage: string | null;
    successButtonText: string | null;
    referralCode: string;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || isClosed) return;
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/lead-magnets/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId,
          name,
          email,
          ...(phone.trim() ? { phone } : {}),
          ...(socialHandle.trim() ? { socialHandle } : {}),
          ...(Object.keys(responses).length > 0 ? { responses } : {}),
          ...(refCode ? { refCode } : {}),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        error?: string;
        data?: {
          rewardLabel: string;
          deliveryUrl: string | null;
          successTitle: string | null;
          customThankYouMessage: string | null;
          successButtonText: string | null;
          referralCode: string;
        };
      };
      if (!res.ok || !json.ok || !json.data) {
        setErrorMsg(json.error ?? "Unable to register right now.");
        return;
      }
      setUnlocked({
        rewardLabel: json.data.rewardLabel,
        deliveryUrl: json.data.deliveryUrl,
        successTitle: json.data.successTitle,
        customThankYouMessage: json.data.customThankYouMessage,
        successButtonText: json.data.successButtonText,
        referralCode: json.data.referralCode,
      });
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyReferralUrl(code: string) {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/g/@${workspaceHandle}/${campaignSlug}?ref=${encodeURIComponent(code)}`
        : `https://tapflow.bio/g/@${workspaceHandle}/${campaignSlug}?ref=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore clipboard failures on non-HTTPS origins
    }
    setCopiedShare(true);
    window.setTimeout(() => setCopiedShare(false), 2200);
  }

  if (unlocked) {
    return (
      <div
        role="status"
        className="mt-6 space-y-4 rounded-2xl border border-verified/35 bg-verified-surface p-5 text-left"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-verified" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-verified-ink">
              {unlocked.successTitle ||
                (campaignType === "giveaway"
                  ? "You're entered into the giveaway!"
                  : "Form Submitted Successfully!")}
            </p>
            <p className="mt-1 text-xs text-verified-ink/90">
              {unlocked.customThankYouMessage ||
                (campaignType === "giveaway"
                  ? `Entry confirmed for "${unlocked.rewardLabel}". We'll announce the winner right on this page.`
                  : `Thank you! Instant access granted to "${unlocked.rewardLabel}".`)}
            </p>
            {unlocked.deliveryUrl ? (
              <a
                href={unlocked.deliveryUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  ...(buttonColorHex ? { backgroundColor: buttonColorHex } : {}),
                  ...(buttonTextColorHex ? { color: buttonTextColorHex } : {}),
                }}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98]"
              >
                <span>{unlocked.successButtonText || "Open / Download Reward"}</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </div>

        {campaignType === "giveaway" ? (
          <div className="rounded-xl border border-verified/25 bg-background/90 p-3.5 text-foreground">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Share2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Earn +2 Bonus Entries per friend!</span>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Share your personal referral link below to boost your chances in the random winner draw.
            </p>
            <button
              type="button"
              onClick={() => handleCopyReferralUrl(unlocked.referralCode)}
              className="mt-2.5 inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-transform active:scale-[0.98]"
            >
              {copiedShare ? (
                <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedShare ? "Referral Link Copied!" : "Copy My Referral Link (+2 Entries)"}</span>
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (isClosed) {
    return (
      <div className="mt-6 rounded-2xl border border-border bg-surface-subtle p-4 text-center text-xs text-muted-foreground">
        This campaign is currently closed and not accepting new entries.
      </div>
    );
  }

  const resolvedButtonLabel =
    buttonText?.trim() ||
    (campaignType === "giveaway"
      ? `Enter Giveaway — ${rewardLabel}`
      : `Get it now — ${rewardLabel}`);

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-3.5 text-left">
      <div>
        <label htmlFor="lm-name" className={`block text-xs font-semibold ${theme.titleClass}`}>
          What&apos;s your name?
        </label>
        <input
          id="lm-name"
          name="name"
          type="text"
          autoComplete="name"
          required
          disabled={submitting}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Priyanshu Thakur"
          className={`mt-1 min-h-[46px] w-full rounded-xl border px-3.5 text-sm ${theme.inputClass}`}
        />
      </div>

      <div>
        <label htmlFor="lm-email" className={`block text-xs font-semibold ${theme.titleClass}`}>
          Add your email
        </label>
        <input
          id="lm-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={submitting}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={`mt-1 min-h-[46px] w-full rounded-xl border px-3.5 text-sm ${theme.inputClass}`}
        />
      </div>

      {requirePhone ? (
        <div>
          <label htmlFor="lm-phone" className={`block text-xs font-semibold ${theme.titleClass}`}>
            Add your WhatsApp / phone number
          </label>
          <input
            id="lm-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            required
            disabled={submitting}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className={`mt-1 min-h-[46px] w-full rounded-xl border px-3.5 text-sm ${theme.inputClass}`}
          />
        </div>
      ) : null}

      {campaignType === "giveaway" ? (
        <div>
          <label htmlFor="lm-social" className={`block text-xs font-semibold ${theme.titleClass}`}>
            Instagram / Social @handle (optional)
          </label>
          <input
            id="lm-social"
            name="socialHandle"
            type="text"
            disabled={submitting}
            value={socialHandle}
            onChange={(e) => setSocialHandle(e.target.value)}
            placeholder="@yourhandle"
            className={`mt-1 min-h-[46px] w-full rounded-xl border px-3.5 text-sm ${theme.inputClass}`}
          />
        </div>
      ) : null}

      {customFields.map((field) => {
        const inputId = `lm-cf-${field.id}`;
        const value = responses[field.id] ?? "";
        const updateVal = (val: string) =>
          setResponses((prev) => ({ ...prev, [field.id]: val }));

        return (
          <div key={field.id}>
            <label htmlFor={inputId} className={`block text-xs font-semibold ${theme.titleClass}`}>
              {field.label}
              {field.required ? " *" : ""}
            </label>

            {field.type === "single_select" && field.options && field.options.length > 0 ? (
              <select
                id={inputId}
                required={field.required}
                disabled={submitting}
                value={value}
                onChange={(e) => updateVal(e.target.value)}
                className={`mt-1 min-h-[46px] w-full rounded-xl border px-3 text-sm ${theme.inputClass}`}
              >
                <option value="">Select an option...</option>
                {field.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : field.type === "yes_no" ? (
              <select
                id={inputId}
                required={field.required}
                disabled={submitting}
                value={value}
                onChange={(e) => updateVal(e.target.value)}
                className={`mt-1 min-h-[46px] w-full rounded-xl border px-3 text-sm ${theme.inputClass}`}
              >
                <option value="">Choose Yes / No...</option>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            ) : (
              <input
                id={inputId}
                type={field.type === "number" ? "number" : field.type === "link" ? "url" : "text"}
                required={field.required}
                disabled={submitting}
                value={value}
                onChange={(e) => updateVal(e.target.value)}
                placeholder={field.type === "link" ? "https://..." : "Your answer..."}
                className={`mt-1 min-h-[46px] w-full rounded-xl border px-3.5 text-sm ${theme.inputClass}`}
              />
            )}
          </div>
        );
      })}

      {errorMsg ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
          {errorMsg}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={submitting}
        style={{
          ...(buttonColorHex ? { backgroundColor: buttonColorHex } : {}),
          ...(buttonTextColorHex ? { color: buttonTextColorHex } : {}),
        }}
        className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold shadow-xs transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-60 ${theme.ctaClass}`}
      >
        {campaignType === "giveaway" ? (
          <Gift className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{submitting ? "Submitting..." : resolvedButtonLabel}</span>
      </button>
    </form>
  );
}
