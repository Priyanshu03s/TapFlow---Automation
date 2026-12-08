"use client";

import { Bot, CheckCircle2, Lock, MessageSquare, Send, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { saveChannelConnectionAction } from "@/modules/automations/actions";
import type { ChannelKind, MaskedChannelConnectionDto } from "@/modules/channels/types";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface ChannelsSettingsFormProps {
  workspaceId: string;
  workspaceHandle: string;
  initialConnections: MaskedChannelConnectionDto[];
  role: WorkspaceRole;
}

interface ChannelMeta {
  kind: ChannelKind;
  title: string;
  subtitle: string;
  accountLabel: string;
  accountPlaceholder: string;
  isTelegram?: boolean;
}

const CHANNELS: ReadonlyArray<ChannelMeta> = [
  {
    kind: "whatsapp",
    title: "WhatsApp Cloud API",
    subtitle: "Inbound keyword triggers, abandoned-cart nudges, and DM secret offers within 24h.",
    accountLabel: "Phone Number ID",
    accountPlaceholder: "wa_phone_10492011",
  },
  {
    kind: "instagram",
    title: "Instagram Graph",
    subtitle: "Reel comment-to-DM automation and Story keyword triggers.",
    accountLabel: "IG Business Account ID",
    accountPlaceholder: "ig_biz_17841400",
  },
  {
    kind: "messenger",
    title: "Facebook Messenger",
    subtitle: "Page DM automation with signed X-Hub-Signature-256 verification.",
    accountLabel: "Facebook Page ID",
    accountPlaceholder: "fb_page_10220033",
  },
  {
    kind: "telegram",
    title: "Telegram Bot & Creator Ops",
    subtitle: "Subscriber commands plus 1-tap HTML UPI UTR approvals for authorized operator IDs.",
    accountLabel: "Bot Username or ID",
    accountPlaceholder: "tapflow_ops_bot",
    isTelegram: true,
  },
];

function parseOperatorChatIds(
  raw: string
): { ok: true; ids: number[] | undefined } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, ids: undefined };
  const nums = trimmed
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((num) => Number.isInteger(num) && num > 0);
  if (nums.length === 0) {
    return {
      ok: false,
      error: "Operator chat IDs must be positive integers separated by commas.",
    };
  }
  return { ok: true, ids: Array.from(new Set(nums)) };
}

function ChannelCardForm({
  meta,
  workspaceId,
  existing,
  canManage,
  onSaved,
}: {
  meta: ChannelMeta;
  workspaceId: string;
  existing?: MaskedChannelConnectionDto;
  canManage: boolean;
  onSaved: (updated: MaskedChannelConnectionDto) => void;
}) {
  const [externalAccountId, setExternalAccountId] = useState(existing?.externalAccountId ?? "");
  const [status, setStatus] = useState<"connected" | "paused">(
    existing?.status === "paused" ? "paused" : "connected"
  );
  const [accessToken, setAccessToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [botSecretToken, setBotSecretToken] = useState("");
  const [operatorChatIdsRaw, setOperatorChatIdsRaw] = useState("");

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const webhookPath = `/api/webhooks/channels/${meta.kind}/${workspaceId}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusy(true);

    try {
      const parsedOperators = meta.isTelegram
        ? parseOperatorChatIds(operatorChatIdsRaw)
        : { ok: true as const, ids: undefined };

      if (!parsedOperators.ok) {
        setErrorMsg(parsedOperators.error);
        return;
      }

      const res = await saveChannelConnectionAction(workspaceId, {
        channel: meta.kind,
        externalAccountId: externalAccountId.trim(),
        status,
        ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
        ...(meta.isTelegram
          ? {
              ...(botSecretToken.trim() ? { botSecretToken: botSecretToken.trim() } : {}),
              ...(parsedOperators.ids !== undefined
                ? { operatorChatIds: parsedOperators.ids }
                : {}),
            }
          : {
              ...(appSecret.trim() ? { appSecret: appSecret.trim() } : {}),
              ...(verifyToken.trim() ? { verifyToken: verifyToken.trim() } : {}),
            }),
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setAccessToken("");
      setAppSecret("");
      setVerifyToken("");
      setBotSecretToken("");
      setOperatorChatIdsRaw("");
      onSaved(res.data);
      setStatusMsg(`${meta.title} saved in AES-256-GCM vault.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {meta.isTelegram ? (
              <Send className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            <h2 className="text-base font-semibold text-foreground">{meta.title}</h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{meta.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {existing ? (
            <span
              className={
                existing.status === "connected"
                  ? "inline-flex items-center gap-1 rounded-full border border-verified/35 bg-verified-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-verified-ink"
                  : "inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground"
              }
            >
              {existing.status === "connected" ? (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              ) : null}
              <span>{existing.status}</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border bg-surface-subtle px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground">
              Not connected
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5">
        <p className="text-[11px] font-medium text-muted-foreground">Webhook URL</p>
        <p className="mt-0.5 break-all font-mono text-xs text-foreground">{webhookPath}</p>
        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-mono">
            <Lock className="h-3 w-3 text-primary" aria-hidden="true" />
            <span>
              Token:{" "}
              {existing?.hasAccessToken ? "Saved (AES-256-GCM)" : "Not set"}
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">
            Webhook Secret: {existing?.hasWebhookSecret ? "Configured" : "Not set"}
          </span>
          {meta.isTelegram ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                Operators: {existing?.operatorChatIdsCount ?? 0}
              </span>
            </>
          ) : null}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`ch-acct-${meta.kind}`}
              className="block text-xs font-semibold text-foreground"
            >
              {meta.accountLabel}
            </label>
            <input
              id={`ch-acct-${meta.kind}`}
              type="text"
              required
              disabled={!canManage || busy}
              value={externalAccountId}
              onChange={(e) => setExternalAccountId(e.target.value)}
              placeholder={meta.accountPlaceholder}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor={`ch-status-${meta.kind}`}
              className="block text-xs font-semibold text-foreground"
            >
              Connection Status
            </label>
            <select
              id={`ch-status-${meta.kind}`}
              disabled={!canManage || busy}
              value={status}
              onChange={(e) =>
                setStatus(e.target.value === "paused" ? "paused" : "connected")
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-xs font-medium text-foreground disabled:opacity-60"
            >
              <option value="connected">Connected (Active)</option>
              <option value="paused">Paused</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor={`ch-token-${meta.kind}`}
            className="block text-xs font-semibold text-foreground"
          >
            {meta.isTelegram ? "Bot API Token" : "Graph / Cloud Access Token"}
          </label>
          <input
            id={`ch-token-${meta.kind}`}
            type="password"
            autoComplete="off"
            disabled={!canManage || busy}
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={
              existing?.hasAccessToken
                ? "Encrypted in vault (leave blank to keep)"
                : meta.isTelegram
                  ? "123456789:AA..."
                  : "EAAB..."
            }
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
          />
        </div>

        {meta.isTelegram ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ch-tg-secret"
                className="block text-xs font-semibold text-foreground"
              >
                Webhook Secret Token
              </label>
              <input
                id="ch-tg-secret"
                type="password"
                autoComplete="off"
                disabled={!canManage || busy}
                value={botSecretToken}
                onChange={(e) => setBotSecretToken(e.target.value)}
                placeholder={
                  existing?.hasWebhookSecret ? "Saved (leave blank to keep)" : "tg_webhook_secret"
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="ch-tg-operators"
                className="block text-xs font-semibold text-foreground"
              >
                Operator Numeric Chat IDs
              </label>
              <input
                id="ch-tg-operators"
                type="text"
                disabled={!canManage || busy}
                value={operatorChatIdsRaw}
                onChange={(e) => setOperatorChatIdsRaw(e.target.value)}
                placeholder={
                  existing && existing.operatorChatIdsCount > 0
                    ? `${existing.operatorChatIdsCount} saved (comma-separated to replace)`
                    : "777001, 777002"
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`ch-appsecret-${meta.kind}`}
                className="block text-xs font-semibold text-foreground"
              >
                App Secret (HMAC-SHA256)
              </label>
              <input
                id={`ch-appsecret-${meta.kind}`}
                type="password"
                autoComplete="off"
                disabled={!canManage || busy}
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder={
                  existing?.hasWebhookSecret ? "Saved (leave blank to keep)" : "Meta App Secret"
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor={`ch-verify-${meta.kind}`}
                className="block text-xs font-semibold text-foreground"
              >
                Verify Challenge Token
              </label>
              <input
                id={`ch-verify-${meta.kind}`}
                type="text"
                autoComplete="off"
                disabled={!canManage || busy}
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder={
                  existing?.hasWebhookSecret ? "Saved (leave blank to keep)" : "tapflow_verify"
                }
                className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-xs text-foreground disabled:opacity-60"
              />
            </div>
          </div>
        )}

        {statusMsg ? (
          <p className="text-xs font-medium text-verified-ink">{statusMsg}</p>
        ) : null}
        {errorMsg ? (
          <p role="alert" className="text-xs font-medium text-red-700">
            {errorMsg}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={!canManage || busy}
          className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Encrypting & Saving..." : `Save ${meta.title}`}
        </button>
      </form>
    </section>
  );
}

export function ChannelsSettingsForm({
  workspaceId,
  workspaceHandle,
  initialConnections,
  role,
}: ChannelsSettingsFormProps) {
  const router = useRouter();
  const canManage = role === "owner" || role === "agency_admin";
  const [connections, setConnections] =
    useState<MaskedChannelConnectionDto[]>(initialConnections);

  function handleSaved(updated: MaskedChannelConnectionDto) {
    setConnections((prev) => {
      const rest = prev.filter((item) => item.channel !== updated.channel);
      return [...rest, updated];
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>AES-256-GCM BYO Channel Vault</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Omnichannel Connections &amp; Telegram Ops
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Connect your own WhatsApp Cloud API, Instagram Graph, Messenger, and Telegram Bot
              tokens. Credentials are encrypted with AES-256-GCM and never returned to the browser.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3.5 py-2 font-mono text-xs font-medium text-foreground">
            <Bot className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>0% AutoDM Markup</span>
          </span>
        </div>

        {!canManage ? (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-border bg-surface-warm px-4 py-3 text-xs font-medium text-foreground"
          >
            Role `{role}` has read-only access here. Ask an `owner` or `agency_admin` to update
            encrypted channel credentials.
          </div>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {CHANNELS.map((meta) => (
          <ChannelCardForm
            key={meta.kind}
            meta={meta}
            workspaceId={workspaceId}
            existing={connections.find((c) => c.channel === meta.kind)}
            canManage={canManage}
            onSaved={handleSaved}
          />
        ))}
      </div>
    </div>
  );
}
