"use client";

import { Check, Copy, Share2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { DashboardLeadMagnetDto } from "@/modules/lead-magnets/service";

interface LeadMagnetShareDialogProps {
  campaign: DashboardLeadMagnetDto | null;
  workspaceHandle: string;
  onClose: () => void;
}

type SharePlatform = "instagram" | "whatsapp" | "linkedin" | "x";

const PLATFORMS: ReadonlyArray<{ id: SharePlatform; label: string }> = [
  { id: "instagram", label: "Instagram" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "x", label: "X / Twitter" },
];

function buildCaption(
  platform: SharePlatform,
  campaign: DashboardLeadMagnetDto,
  url: string
): string {
  const isGiveaway = campaign.campaignType === "giveaway";
  if (platform === "whatsapp") {
    return isGiveaway
      ? `Hey! Join my giveaway "${campaign.title}" to win ${campaign.rewardLabel}: ${url}`
      : `Hey! Grab my free "${campaign.title}" (${campaign.rewardLabel}) right here: ${url}`;
  }
  if (platform === "linkedin") {
    return isGiveaway
      ? `I'm running a community giveaway: ${campaign.title}!\n\nReward: ${campaign.rewardLabel}\n\nEnter in 10 seconds here: ${url}\n\n#creator #giveaway #resources`
      : `Just published a free resource: ${campaign.title}.\n\n${campaign.description || `Get instant access to ${campaign.rewardLabel}.`}\n\nGrab your copy here: ${url}\n\n#templates #growth #resources`;
  }
  if (platform === "x") {
    return isGiveaway
      ? `Running a giveaway for ${campaign.rewardLabel}!\n\nEnter here: ${url}`
      : `Just dropped "${campaign.title}" for free.\n\nUnlock "${campaign.rewardLabel}" here: ${url}`;
  }
  return isGiveaway
    ? `Comment or tap my link in bio to enter "${campaign.title}" and win ${campaign.rewardLabel}!\n\nLink: ${url}\n\n#giveaway #creator #tapflow`
    : `Grab my free "${campaign.title}" (${campaign.rewardLabel}) in seconds!\n\nLink: ${url}\n\n#freebie #leadmagnet #creator`;
}

export function LeadMagnetShareDialog({
  campaign,
  workspaceHandle,
  onClose,
}: LeadMagnetShareDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [platform, setPlatform] = useState<SharePlatform>("instagram");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (campaign) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [campaign]);

  if (!campaign) {
    return (
      <dialog ref={dialogRef} aria-hidden="true" className="hidden" />
    );
  }

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/g/@${workspaceHandle}/${campaign.slug}`
      : `https://tapflow.bio/g/@${workspaceHandle}/${campaign.slug}`;

  const caption = buildCaption(platform, campaign, publicUrl);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Clipboard API may fail in insecure contexts
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[min(92vw,540px)] rounded-3xl border border-border bg-background p-0 text-foreground shadow-xl"
    >
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold">
              <Share2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Share &amp; Promote Campaign</span>
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{campaign.title}</p>
          </div>
          <button
            type="button"
            aria-label="Close share dialog"
            onClick={onClose}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose social platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={platform === p.id}
              onClick={() => setPlatform(p.id)}
              className={
                platform === p.id
                  ? "min-h-[36px] rounded-full bg-foreground px-3.5 text-xs font-semibold text-background"
                  : "min-h-[36px] rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {p.label}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="lm-share-caption" className="block text-xs font-semibold text-foreground">
            Ready-to-post caption
          </label>
          <textarea
            id="lm-share-caption"
            readOnly
            rows={5}
            value={caption}
            className="mt-1.5 w-full rounded-2xl border border-border bg-surface-subtle p-3 text-xs leading-relaxed text-foreground"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyText("caption", caption)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            {copiedKey === "caption" ? (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedKey === "caption" ? "Caption Copied" : "Copy Caption"}</span>
          </button>

          <button
            type="button"
            onClick={() => copyText("url", publicUrl)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle"
          >
            {copiedKey === "url" ? (
              <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{copiedKey === "url" ? "Link Copied" : "Copy Link"}</span>
          </button>
        </div>

        {campaign.templateEnabled && campaign.templateCode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-ice bg-brand-ice-surface p-3.5">
            <div>
              <p className="text-xs font-semibold text-brand-cobalt">Shareable Template Code</p>
              <p className="font-mono text-xs font-semibold text-foreground">
                {campaign.templateCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText("tpl", campaign.templateCode!)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-brand-ice bg-background px-3 text-[11px] font-semibold text-brand-cobalt hover:bg-brand-ice-light"
            >
              {copiedKey === "tpl" ? (
                <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copiedKey === "tpl" ? "Copied" : "Copy Code"}</span>
            </button>
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
