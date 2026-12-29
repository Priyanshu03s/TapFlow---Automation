"use client";

import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Pause,
  Play,
  Plus,
  Smartphone,
  Trash2,
} from "lucide-react";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteShortLinkAction,
  toggleShortLinkStatusAction,
  upsertShortLinkAction,
} from "@/modules/links/actions";
import type { DashboardShortLinkDto, DeepLinkAppKind } from "@/modules/links/service";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface TapLinksStudioProps {
  workspaceId: string;
  workspaceHandle: string;
  initialLinks: DashboardShortLinkDto[];
  role: WorkspaceRole;
}

const APP_TARGET_OPTIONS: ReadonlyArray<{ value: DeepLinkAppKind; label: string; hint: string }> = [
  { value: "auto", label: "Auto-Detect Native App", hint: "YouTube, Instagram, WhatsApp, Telegram" },
  { value: "youtube", label: "Force YouTube App", hint: "Bypasses IG/FB in-app browser" },
  { value: "instagram", label: "Force Instagram App", hint: "Opens profile or post natively" },
  { value: "whatsapp", label: "Force WhatsApp", hint: "Opens direct chat in WhatsApp" },
  { value: "telegram", label: "Force Telegram", hint: "Opens bot or channel in Telegram" },
  { value: "none", label: "Standard Web Redirect", hint: "Instant 307 browser redirect" },
];

export function TapLinksStudio({
  workspaceId,
  workspaceHandle,
  initialLinks,
  role,
}: TapLinksStudioProps) {
  const router = useRouter();
  const canEdit = role !== "analyst";

  const [links, setLinks] = useState<DashboardShortLinkDto[]>(initialLinks);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [deepLinkApp, setDeepLinkApp] = useState<DeepLinkAppKind>("auto");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalClicks = links.reduce((sum, item) => sum + item.clicksCount, 0);

  async function handleCreateLink(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canEdit || busyAction) return;
    setStatusMsg(null);
    setErrorMsg(null);
    setBusyAction("create");
    try {
      const res = await upsertShortLinkAction(workspaceId, {
        title: title.trim(),
        slug: slug.trim() || title.trim(),
        destinationUrl: destinationUrl.trim(),
        deepLinkApp,
        status: "active",
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setLinks((prev) => [res.data, ...prev]);
      setTitle("");
      setSlug("");
      setDestinationUrl("");
      setDeepLinkApp("auto");
      setStatusMsg(`Created TapLink /l/${res.data.slug} with open-in-app routing.`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggle(link: DashboardShortLinkDto) {
    if (!canEdit || busyAction) return;
    setBusyAction(link.id);
    try {
      const next = link.status === "active" ? "paused" : "active";
      const res = await toggleShortLinkStatusAction(workspaceId, link.id, next);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setLinks((prev) => prev.map((l) => (l.id === link.id ? res.data : l)));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete(link: DashboardShortLinkDto) {
    if (!canEdit || busyAction) return;
    setBusyAction(`del-${link.id}`);
    try {
      const res = await deleteShortLinkAction(workspaceId, link.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setLinks((prev) => prev.filter((l) => l.id !== link.id));
      setStatusMsg(`Deleted /l/${link.slug}.`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopy(link: DashboardShortLinkDto) {
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/l/${link.slug}`
        : `https://tapflow.bio/l/${link.slug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
    setCopiedId(link.id);
    setStatusMsg(`Copied TapLink: ${url}`);
    window.setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-subtle px-3 py-1 text-xs font-medium text-muted-foreground">
              <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono">@{workspaceHandle}</span>
              <span aria-hidden="true">·</span>
              <span>Open-in-App Smart Deep Links</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              TapLinks Studio
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Shorten long URLs and automatically launch YouTube, Instagram, WhatsApp, or Telegram
              natively so followers never get trapped inside social in-app browsers.
            </p>
          </div>

          <div className="flex gap-2.5">
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2 text-xs">
              <span className="text-muted-foreground">Links: </span>
              <span className="font-mono font-semibold text-foreground">{links.length}</span>
            </div>
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2 text-xs">
              <span className="text-muted-foreground">Total Clicks: </span>
              <span className="font-mono font-semibold text-verified-ink">{totalClicks}</span>
            </div>
          </div>
        </div>

        {statusMsg ? (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
          >
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        ) : null}
      </section>

      {canEdit ? (
        <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Create Smart TapLink</span>
          </h2>

          <form onSubmit={handleCreateLink} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="taplink-title" className="block text-xs font-semibold text-foreground">
                Link title
              </label>
              <input
                id="taplink-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Latest YouTube Breakdown"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label htmlFor="taplink-slug" className="block text-xs font-semibold text-foreground">
                Custom short slug (/l/...)
              </label>
              <input
                id="taplink-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="yt-breakdown"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 font-mono text-xs text-foreground"
              />
            </div>

            <div>
              <label htmlFor="taplink-url" className="block text-xs font-semibold text-foreground">
                Destination URL
              </label>
              <input
                id="taplink-url"
                type="url"
                required
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label htmlFor="taplink-app" className="block text-xs font-semibold text-foreground">
                Open-in-App behavior
              </label>
              <select
                id="taplink-app"
                value={deepLinkApp}
                onChange={(e) => setDeepLinkApp(e.target.value as DeepLinkAppKind)}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground"
              >
                {APP_TARGET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-6 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busyAction === "create" ? "Creating..." : "Create TapLink"}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs">
        <h2 className="text-base font-semibold text-foreground">Your Short Links</h2>
        <div className="mt-4 space-y-3">
          {links.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center text-xs text-muted-foreground">
              No TapLinks created yet. Paste any YouTube, Instagram, or WhatsApp URL above!
            </p>
          ) : (
            links.map((link) => (
              <article
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-subtle p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">
                      /l/{link.slug}
                    </span>
                    <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      app: {link.deepLinkApp}
                    </span>
                    <span
                      className={
                        link.status === "active"
                          ? "rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                          : "rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                      }
                    >
                      {link.status}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-foreground">{link.title}</h3>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                    {link.destinationUrl}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl border border-border bg-background px-3 py-1.5 text-center font-mono text-xs">
                    <span className="font-semibold text-foreground">{link.clicksCount}</span>{" "}
                    <span className="text-muted-foreground">clicks</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopy(link)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:border-primary"
                  >
                    {copiedId === link.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <a
                    href={`/l/${link.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-background text-foreground hover:border-primary"
                    aria-label={`Test /l/${link.slug}`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>

                  {canEdit ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggle(link)}
                        aria-label={link.status === "active" ? "Pause link" : "Activate link"}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-background text-foreground hover:border-primary"
                      >
                        {link.status === "active" ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(link)}
                        aria-label={`Delete /l/${link.slug}`}
                        className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-background text-red-700 hover:border-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
