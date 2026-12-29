"use client";

import { CheckCircle2, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import type { ChannelKind, MaskedChannelConnectionDto } from "@/modules/channels/types";
import {
  CHANNEL_META,
  CHANNEL_TAB_ORDER,
  renderChannelIcon,
} from "./ChannelAutomationOverview";

interface CreateAutomationModalProps {
  open: boolean;
  workspaceId: string;
  connections: MaskedChannelConnectionDto[];
  onClose: () => void;
  onSelectConnectedChannel: (channel: ChannelKind) => void;
}

const MODAL_DESCRIPTIONS: Record<ChannelKind, string> = {
  instagram: "Auto-reply to comments & DMs on your posts, reels and stories.",
  messenger: "Auto-reply to comments & DMs on your Facebook Page.",
  whatsapp: "Reply to Hinglish customer inquiries & send Direct UPI links.",
  telegram: "Automate /start bot commands, keywords & VIP community offers.",
};

const DISPLAY_TITLES: Record<ChannelKind, string> = {
  instagram: "Instagram",
  messenger: "Facebook Messenger",
  whatsapp: "WhatsApp",
  telegram: "Telegram Bot",
};

export function CreateAutomationModal({
  open,
  workspaceId,
  connections,
  onClose,
  onSelectConnectedChannel,
}: CreateAutomationModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={onClose}
      className="m-auto w-[min(92vw,32rem)] rounded-3xl border border-border bg-background p-0 text-foreground shadow-xl"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id={headingId} className="text-lg font-semibold tracking-tight text-foreground">
              Create automations for
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Choose the channel this automation should run on.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel picker"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {CHANNEL_TAB_ORDER.map((channel) => {
            const conn = connections.find(
              (c) => c.channel === channel && c.status === "connected"
            );
            const meta = CHANNEL_META[channel];
            const oauthStartHref = `/api/channels/oauth/${channel}/start?workspaceId=${encodeURIComponent(workspaceId)}`;

            return (
              <div
                key={channel}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className={`mt-0.5 rounded-xl border p-2.5 ${meta.accentClass}`}>
                    {renderChannelIcon(channel)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-foreground">
                        {DISPLAY_TITLES[channel]}
                      </p>
                      {conn ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{conn.externalAccountId}</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
                      {MODAL_DESCRIPTIONS[channel]}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {conn ? (
                    <>
                      <a
                        href={oauthStartHref}
                        className="inline-flex min-h-[38px] items-center rounded-full px-3 text-xs font-semibold text-primary hover:underline"
                      >
                        Reconnect
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConnectedChannel(channel);
                          onClose();
                        }}
                        className="inline-flex min-h-[40px] items-center rounded-full bg-foreground px-4 text-xs font-semibold text-background hover:opacity-90"
                      >
                        Create Flow
                      </button>
                    </>
                  ) : (
                    <a
                      href={oauthStartHref}
                      aria-label={`Connect ${DISPLAY_TITLES[channel]}`}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-5 text-xs font-semibold text-background transition-opacity hover:opacity-90"
                    >
                      Connect
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </dialog>
  );
}
