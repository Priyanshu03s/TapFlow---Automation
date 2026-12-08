"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Download,
  Eye,
  FileJson,
  Plus,
  Sparkles,
  Wand2,
} from "lucide-react";
import { FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { BrandMark } from "@/components/brand/BrandLogo";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  exportWorkspaceJsonAction,
  generateStarterStoreAction,
  reorderProductAction,
  toggleProductStatusAction,
  updateStorefrontThemeAction,
  upsertProductAction,
} from "@/modules/storefront/actions";
import type { DashboardProduct, DashboardWorkspace } from "@/modules/storefront/service";
import { renderStoryOfferSvg } from "@/modules/storefront/story-card";
import type { StoreLayoutMode, StorePresetId } from "@/modules/storefront/themes";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface StorefrontBuilderProps {
  initialWorkspace: DashboardWorkspace;
  initialProducts: DashboardProduct[];
  role: WorkspaceRole;
}

const NICHE_OPTIONS = [
  { value: "fitness", label: "Fitness & Nutrition" },
  { value: "tech", label: "Tech & Indie Dev" },
  { value: "finance", label: "Personal Finance" },
  { value: "creator", label: "General Creator / Coaching" },
] as const;

const PRESET_OPTIONS: ReadonlyArray<{
  id: StorePresetId;
  label: string;
  swatchBg: string;
  swatchAccent: string;
  accentHex: string;
}> = [
  {
    id: "studio_paper",
    label: "Studio Paper",
    swatchBg: "bg-[#fafbfd]",
    swatchAccent: "bg-[#2f45ff]",
    accentHex: "#2F45FF",
  },
  {
    id: "minimal_mono",
    label: "Minimal Mono",
    swatchBg: "bg-white",
    swatchAccent: "bg-[#141418]",
    accentHex: "#141418",
  },
  {
    id: "sandstone_warm",
    label: "Sandstone Warm",
    swatchBg: "bg-[#fbf5ee]",
    swatchAccent: "bg-[#2f45ff]",
    accentHex: "#2F45FF",
  },
  {
    id: "midnight_slate",
    label: "Midnight Slate",
    swatchBg: "bg-[#1f2024]",
    swatchAccent: "bg-[#5b6dff]",
    accentHex: "#5B6DFF",
  },
];

const PRODUCT_KIND_OPTIONS = [
  { value: "digital", label: "Digital Download" },
  { value: "booking_1on1", label: "1:1 Session" },
  { value: "webinar", label: "Live Webinar" },
  { value: "course", label: "Cohort / Course" },
  { value: "community", label: "Community Access" },
  { value: "link", label: "Featured Link" },
] as const;

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StorefrontBuilder({
  initialWorkspace,
  initialProducts,
  role,
}: StorefrontBuilderProps) {
  const router = useRouter();
  const studioTabId = useId();
  const canEdit = role !== "analyst";

  const [workspace, setWorkspace] = useState<DashboardWorkspace>(initialWorkspace);
  const [products, setProducts] = useState<DashboardProduct[]>(initialProducts);
  const [mobileTab, setMobileTab] = useState<"editor" | "preview">("editor");
  const [isMobile, setIsMobile] = useState(false);

  const editorTabRef = useRef<HTMLButtonElement>(null);
  const previewTabRef = useRef<HTMLButtonElement>(null);

  const [niche, setNiche] = useState<string>("fitness");
  const [displayNameInput, setDisplayNameInput] = useState(initialWorkspace.displayName);
  const [bioInput, setBioInput] = useState(initialWorkspace.bio);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newKind, setNewKind] = useState<(typeof PRODUCT_KIND_OPTIONS)[number]["value"]>("digital");
  const [newPriceMajor, setNewPriceMajor] = useState("499");
  const [newDescription, setNewDescription] = useState("");
  const [newStatus, setNewStatus] = useState<"published" | "draft">("published");
  const [newTaxRateBps, setNewTaxRateBps] = useState("0");
  const [newBumpProductId, setNewBumpProductId] = useState("");
  const [newBumpDiscountPct, setNewBumpDiscountPct] = useState("0");
  const [newSplitLabel, setNewSplitLabel] = useState("");
  const [newSplitRole, setNewSplitRole] = useState<"co_creator" | "affiliate">("co_creator");
  const [newSplitPct, setNewSplitPct] = useState("0");
  const [newBonusTitle, setNewBonusTitle] = useState("");
  const [newBonusUrl, setNewBonusUrl] = useState("");
  const [newShareThreshold, setNewShareThreshold] = useState("3");

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setWorkspace(initialWorkspace);
    setProducts(initialProducts);
    setDisplayNameInput(initialWorkspace.displayName);
    setBioInput(initialWorkspace.bio);
  }, [initialWorkspace, initialProducts]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const syncViewport = () => setIsMobile(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener("change", syncViewport);
    return () => mediaQuery.removeEventListener("change", syncViewport);
  }, []);

  function handleTabListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const nextTab = mobileTab === "editor" ? "preview" : "editor";
      setMobileTab(nextTab);
      if (nextTab === "editor") {
        editorTabRef.current?.focus();
      } else {
        previewTabRef.current?.focus();
      }
    } else if (event.key === "Home") {
      event.preventDefault();
      setMobileTab("editor");
      editorTabRef.current?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      setMobileTab("preview");
      previewTabRef.current?.focus();
    }
  }

  const publishedProducts = products.filter((item) => item.status === "published");
  const currentPresetMeta =
    PRESET_OPTIONS.find((p) => p.id === workspace.themeConfigJson.preset) ?? PRESET_OPTIONS[0];

  function clearMessages() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function handleGenerateStarterStore() {
    if (!canEdit || busyAction) return;
    clearMessages();
    setBusyAction("generate");
    try {
      const res = await generateStarterStoreAction(workspace.id, { niche });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setWorkspace(res.data.workspace);
      setProducts(res.data.products);
      setDisplayNameInput(res.data.workspace.displayName);
      setBioInput(res.data.workspace.bio);
      setStatusMsg(
        `Generated 3 published starter offers and AutoDM keyword "${res.data.starterFlow.keyword}".`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleThemeChange(update: {
    preset?: StorePresetId;
    layout?: StoreLayoutMode;
    hideBrandBadge?: boolean;
    bio?: string;
    displayName?: string;
  }) {
    if (!canEdit || busyAction) return;
    clearMessages();
    setBusyAction("theme");
    try {
      const res = await updateStorefrontThemeAction(workspace.id, update);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setWorkspace(res.data.workspace);
      setDisplayNameInput(res.data.workspace.displayName);
      setBioInput(res.data.workspace.bio);
      setStatusMsg("Storefront theme and profile updated.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await handleThemeChange({
      displayName: displayNameInput.trim() || workspace.displayName,
      bio: bioInput.trim(),
    });
  }

  async function handleCreateOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;
    clearMessages();

    const parsedMajor = Number(newPriceMajor);
    if (!Number.isFinite(parsedMajor) || parsedMajor < 0) {
      setErrorMsg("Enter a valid non-negative offer price.");
      return;
    }

    const parsedBumpPct = Number(newBumpDiscountPct || "0");
    if (!Number.isFinite(parsedBumpPct) || parsedBumpPct < 0 || parsedBumpPct > 100) {
      setErrorMsg("Bump discount must be between 0% and 100%.");
      return;
    }

    const parsedSplitPct = Number(newSplitPct || "0");
    if (!Number.isFinite(parsedSplitPct) || parsedSplitPct < 0 || parsedSplitPct > 100) {
      setErrorMsg("Co-creator split must be between 0% and 100%.");
      return;
    }

    const splitRulesJson =
      newSplitLabel.trim() && parsedSplitPct > 0
        ? [
            {
              label: newSplitLabel.trim(),
              role: newSplitRole,
              shareBps: Math.round(parsedSplitPct * 100),
            },
          ]
        : [];

    const parsedThreshold = Math.max(1, Math.min(100, Math.round(Number(newShareThreshold || "3"))));
    const hasFulfillmentBonus = Boolean(newBonusTitle.trim() || newBonusUrl.trim());
    const fulfillmentJson = hasFulfillmentBonus
      ? {
          ...(newBonusTitle.trim() ? { bonusTitle: newBonusTitle.trim() } : {}),
          ...(newBonusUrl.trim() ? { targetUrl: newBonusUrl.trim() } : {}),
          ...(newBonusTitle.trim() ? { shareThreshold: parsedThreshold } : {}),
        }
      : undefined;

    setBusyAction("add-offer");
    try {
      const res = await upsertProductAction(workspace.id, {
        title: newTitle.trim(),
        description: newDescription.trim(),
        kind: newKind,
        priceMinor: Math.round(parsedMajor * 100),
        currency: workspace.currencyDefault === "USD" ? "USD" : "INR",
        status: newStatus,
        taxRateBps: Number(newTaxRateBps) || 0,
        bumpProductId: newBumpProductId.trim() || null,
        bumpDiscountBps: newBumpProductId.trim() ? Math.round(parsedBumpPct * 100) : 0,
        splitRulesJson,
        fulfillmentJson,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setProducts((prev) => [...prev, res.data.product]);
      setNewTitle("");
      setNewDescription("");
      setNewPriceMajor("499");
      setNewTaxRateBps("0");
      setNewBumpProductId("");
      setNewBumpDiscountPct("0");
      setNewSplitLabel("");
      setNewSplitRole("co_creator");
      setNewSplitPct("0");
      setNewBonusTitle("");
      setNewBonusUrl("");
      setNewShareThreshold("3");
      setShowAddForm(false);
      setStatusMsg(`Added offer "${res.data.product.title}".`);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleStatus(product: DashboardProduct) {
    if (!canEdit || busyAction) return;
    clearMessages();
    const nextStatus = product.status === "published" ? "draft" : "published";
    setBusyAction(`status-${product.id}`);
    try {
      const res = await toggleProductStatusAction(workspace.id, product.id, nextStatus);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setProducts((prev) =>
        prev.map((item) => (item.id === product.id ? res.data.product : item))
      );
      setStatusMsg(
        nextStatus === "published"
          ? `Published "${product.title}" to your live storefront.`
          : `Moved "${product.title}" to drafts.`
      );
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReorder(productId: string, direction: "up" | "down") {
    if (!canEdit || busyAction) return;
    clearMessages();
    setBusyAction(`reorder-${productId}`);
    try {
      const res = await reorderProductAction(workspace.id, productId, direction);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setProducts(res.data.products);
      setStatusMsg("Updated offer display order.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  function handleDownloadStorySvg(product: DashboardProduct) {
    clearMessages();
    const svg = renderStoryOfferSvg({
      brandHandle: workspace.handle,
      title: product.title,
      priceFormatted: formatMinorCurrency(product.priceMinor, product.currency),
      accentHex: currentPresetMeta.accentHex,
    });
    triggerFileDownload(
      `tapflow-${workspace.handle}-${product.slug}-story.svg`,
      svg,
      "image/svg+xml;charset=utf-8"
    );
    setStatusMsg(`Downloaded 1080x1920 Story SVG for "${product.title}".`);
  }

  async function handleExportWorkspaceJson() {
    if (busyAction) return;
    clearMessages();
    setBusyAction("export-json");
    try {
      const res = await exportWorkspaceJsonAction(workspace.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      triggerFileDownload(
        `tapflow-${workspace.handle}-export.json`,
        JSON.stringify(res.data, null, 2),
        "application/json;charset=utf-8"
      );
      setStatusMsg(`Exported portable JSON for @${workspace.handle}.`);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0">
          <p className="font-mono text-xs font-medium text-muted-foreground">
            tapflow.bio/@{workspace.handle}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Storefront Studio
          </h1>
          {!canEdit ? (
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Analyst role: read-only studio preview and JSON export enabled.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportWorkspaceJson}
            disabled={busyAction !== null}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60"
          >
            <FileJson className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {busyAction === "export-json" ? "Exporting..." : "Export Workspace JSON"}
            </span>
          </button>

          <Link
            href={`/@${workspace.handle}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98]"
          >
            <span>View Live Storefront</span>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      ) : null}

      {statusMsg ? (
        <div
          aria-live="polite"
          className="rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink"
        >
          {statusMsg}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Storefront studio view"
        onKeyDown={handleTabListKeyDown}
        className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-background p-1 md:hidden"
      >
        <button
          ref={editorTabRef}
          id={`${studioTabId}-editor-tab`}
          type="button"
          role="tab"
          tabIndex={mobileTab === "editor" ? 0 : -1}
          aria-selected={mobileTab === "editor"}
          aria-controls={`${studioTabId}-editor-panel`}
          onClick={() => setMobileTab("editor")}
          className={
            mobileTab === "editor"
              ? "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-b-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground"
              : "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground"
          }
        >
          <Wand2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Builder Controls</span>
        </button>

        <button
          ref={previewTabRef}
          id={`${studioTabId}-preview-tab`}
          type="button"
          role="tab"
          tabIndex={mobileTab === "preview" ? 0 : -1}
          aria-selected={mobileTab === "preview"}
          aria-controls={`${studioTabId}-preview-panel`}
          onClick={() => setMobileTab("preview")}
          className={
            mobileTab === "preview"
              ? "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border-b-2 border-primary bg-surface-subtle px-3 text-xs font-semibold text-foreground"
              : "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground"
          }
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Live Preview</span>
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:items-start">
        <div
          id={`${studioTabId}-editor-panel`}
          role={isMobile ? "tabpanel" : undefined}
          aria-labelledby={isMobile ? `${studioTabId}-editor-tab` : undefined}
          className={mobileTab === "editor" ? "min-w-0 space-y-6" : "hidden min-w-0 space-y-6 md:block"}
        >
          <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Prompt-to-Store Starter</span>
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Zero-key deterministic storefront generator: seeds 3 published offers and 1
                  AutoDM keyword flow tailored to your niche.
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label htmlFor="niche-select" className="block text-xs font-semibold text-foreground">
                  Creator niche
                </label>
                <select
                  id="niche-select"
                  name="niche"
                  disabled={!canEdit || busyAction !== null}
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground disabled:opacity-60"
                >
                  {NICHE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                disabled={!canEdit || busyAction !== null}
                onClick={handleGenerateStarterStore}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Wand2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {busyAction === "generate" ? "Generating..." : "Generate Starter Store"}
                </span>
              </button>
            </div>
          </section>

          <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
            <h2 className="text-base font-semibold text-foreground">Theme &amp; Layout Studio</h2>

            <div className="mt-4 space-y-5">
              <div>
                <p className="text-xs font-semibold text-foreground">Theme Preset</p>
                <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {PRESET_OPTIONS.map((preset) => {
                    const isSelected = workspace.themeConfigJson.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={!canEdit || busyAction !== null}
                        aria-pressed={isSelected}
                        onClick={() => handleThemeChange({ preset: preset.id })}
                        className={
                          isSelected
                            ? "flex min-h-[44px] flex-col items-start gap-2 rounded-2xl border-2 border-primary bg-surface-subtle p-3 text-left text-xs font-semibold text-foreground"
                            : "flex min-h-[44px] flex-col items-start gap-2 rounded-2xl border border-border bg-background p-3 text-left text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground disabled:opacity-60"
                        }
                      >
                        <span className="flex items-center gap-1.5" aria-hidden="true">
                          <span
                            className={`h-4 w-4 rounded-full border border-border ${preset.swatchBg}`}
                          />
                          <span className={`h-4 w-4 rounded-full ${preset.swatchAccent}`} />
                        </span>
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-foreground">Card Layout</p>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!canEdit || busyAction !== null}
                    aria-pressed={workspace.themeConfigJson.layout === "list"}
                    onClick={() => handleThemeChange({ layout: "list" })}
                    className={
                      workspace.themeConfigJson.layout === "list"
                        ? "min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                        : "min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                    }
                  >
                    Classic List
                  </button>
                  <button
                    type="button"
                    disabled={!canEdit || busyAction !== null}
                    aria-pressed={workspace.themeConfigJson.layout === "bento_pro"}
                    onClick={() => handleThemeChange({ layout: "bento_pro" })}
                    className={
                      workspace.themeConfigJson.layout === "bento_pro"
                        ? "min-h-[44px] rounded-xl border-2 border-primary bg-surface-subtle px-4 text-xs font-semibold text-foreground"
                        : "min-h-[44px] rounded-xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                    }
                  >
                    Bento Pro
                  </button>
                </div>
              </div>

              {(() => {
                const brandAttribution = resolveBrandAttribution({
                  planTier: workspace.planTier,
                  hideBrandBadge: workspace.themeConfigJson.hideBrandBadge,
                });
                const isWhiteLabel = !brandAttribution.showBadge;

                return (
                  <div className="rounded-2xl border border-border bg-surface-subtle p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <BrandMark
                          size={24}
                          variant={
                            workspace.themeConfigJson.preset === "midnight_slate" ? "ice" : "badge"
                          }
                        />
                        <div>
                          <p className="text-xs font-semibold text-foreground">
                            Storefront Co-Branding
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {brandAttribution.canHideBadge
                              ? isWhiteLabel
                                ? "White-label mode active: TapFlow footer badge hidden."
                                : "Showing theme-matched TapFlow 0% Fee badge."
                              : "Free plan displays the theme-matched TapFlow 0% Fee trust badge."}
                          </p>
                        </div>
                      </div>

                      {brandAttribution.canHideBadge ? (
                        <button
                          type="button"
                          disabled={!canEdit || busyAction !== null}
                          aria-pressed={isWhiteLabel}
                          onClick={() =>
                            handleThemeChange({ hideBrandBadge: !isWhiteLabel })
                          }
                          className={
                            isWhiteLabel
                              ? "min-h-[44px] rounded-full border-2 border-primary bg-background px-4 text-xs font-semibold text-foreground"
                              : "min-h-[44px] rounded-full border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                          }
                        >
                          {isWhiteLabel ? "White-Label On" : "Hide TapFlow Badge"}
                        </button>
                      ) : (
                        <span className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] font-medium text-muted-foreground">
                          Pro · White-Label Unlock
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <form onSubmit={handleProfileSubmit} className="space-y-3 border-t border-border pt-4">
                <div>
                  <label
                    htmlFor="storefront-display-name"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Display name
                  </label>
                  <input
                    id="storefront-display-name"
                    name="displayName"
                    type="text"
                    required
                    disabled={!canEdit || busyAction !== null}
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3.5 text-sm text-foreground disabled:opacity-60"
                  />
                </div>

                <div>
                  <label
                    htmlFor="storefront-bio"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Creator bio
                  </label>
                  <textarea
                    id="storefront-bio"
                    name="bio"
                    rows={2}
                    maxLength={500}
                    disabled={!canEdit || busyAction !== null}
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    placeholder="What buyers get when they tap your storefront links..."
                    className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/70 disabled:opacity-60"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!canEdit || busyAction !== null}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground transition-colors hover:bg-background disabled:opacity-60"
                >
                  {busyAction === "theme" ? "Saving..." : "Save Profile & Bio"}
                </button>
              </form>
            </div>
          </section>

          <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Offers &amp; Story Cards
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Publish digital downloads, 1:1 bookings, or download 1080x1920 Story SVG cards.
                </p>
              </div>

              {canEdit ? (
                <button
                  type="button"
                  onClick={() => setShowAddForm((prev) => !prev)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{showAddForm ? "Close Offer Form" : "Add Offer"}</span>
                </button>
              ) : null}
            </div>

            {showAddForm && canEdit ? (
              <form
                onSubmit={handleCreateOffer}
                className="mt-4 space-y-3 rounded-2xl border border-border bg-surface-subtle p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="offer-title"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Offer title
                    </label>
                    <input
                      id="offer-title"
                      name="title"
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="30-Min Portfolio Audit"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="offer-kind"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Offer type
                    </label>
                    <select
                      id="offer-kind"
                      name="kind"
                      value={newKind}
                      onChange={(e) =>
                        setNewKind(
                          e.target.value as (typeof PRODUCT_KIND_OPTIONS)[number]["value"]
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                    >
                      {PRODUCT_KIND_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="offer-price"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Price ({workspace.currencyDefault})
                    </label>
                    <input
                      id="offer-price"
                      name="priceMajor"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={newPriceMajor}
                      onChange={(e) => setNewPriceMajor(e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 font-mono text-sm text-foreground"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="offer-status"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Visibility
                    </label>
                    <select
                      id="offer-status"
                      name="status"
                      value={newStatus}
                      onChange={(e) =>
                        setNewStatus(e.target.value === "draft" ? "draft" : "published")
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
                    >
                      <option value="published">Published (Live)</option>
                      <option value="draft">Draft (Hidden)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="offer-description"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Short description
                  </label>
                  <textarea
                    id="offer-description"
                    name="description"
                    rows={2}
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="What is included when buyers complete checkout..."
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>

                <details className="rounded-xl border border-border bg-background px-3.5 py-2.5">
                  <summary className="cursor-pointer py-1.5 text-xs font-semibold text-foreground">
                    Checkout Options (GST, Order Bump &amp; Co-Creator Split)
                  </summary>
                  <fieldset className="mt-3 space-y-3 border-0 p-0">
                    <legend className="sr-only">
                      Checkout Options (GST, Order Bump and Co-Creator Split)
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="offer-gst-rate"
                          className="block text-xs font-semibold text-foreground"
                        >
                          GST rate
                        </label>
                        <select
                          id="offer-gst-rate"
                          name="taxRateBps"
                          value={newTaxRateBps}
                          onChange={(e) => setNewTaxRateBps(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        >
                          <option value="0">0% (Exempt)</option>
                          <option value="500">5% GST</option>
                          <option value="1200">12% GST</option>
                          <option value="1800">18% GST</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="offer-bump-product"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Order bump offer
                        </label>
                        <select
                          id="offer-bump-product"
                          name="bumpProductId"
                          value={newBumpProductId}
                          onChange={(e) => setNewBumpProductId(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        >
                          <option value="">No order bump</option>
                          {products.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.title} ({formatMinorCurrency(item.priceMinor, item.currency)})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="offer-bump-discount"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Bump discount (%)
                        </label>
                        <input
                          id="offer-bump-discount"
                          name="bumpDiscountPct"
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          value={newBumpDiscountPct}
                          onChange={(e) => setNewBumpDiscountPct(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 font-mono text-xs text-foreground"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="offer-split-label"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Co-creator / affiliate name
                        </label>
                        <input
                          id="offer-split-label"
                          name="splitLabel"
                          type="text"
                          value={newSplitLabel}
                          onChange={(e) => setNewSplitLabel(e.target.value)}
                          placeholder="e.g. Coach Maya"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="offer-split-role"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Split role
                        </label>
                        <select
                          id="offer-split-role"
                          name="splitRole"
                          value={newSplitRole}
                          onChange={(e) =>
                            setNewSplitRole(
                              e.target.value === "affiliate" ? "affiliate" : "co_creator"
                            )
                          }
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        >
                          <option value="co_creator">Co-Creator</option>
                          <option value="affiliate">Affiliate</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="offer-split-pct"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Split share (%)
                        </label>
                        <input
                          id="offer-split-pct"
                          name="splitPct"
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          value={newSplitPct}
                          onChange={(e) => setNewSplitPct(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 font-mono text-xs text-foreground"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="offer-bonus-title"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Share-to-unlock bonus title
                        </label>
                        <input
                          id="offer-bonus-title"
                          name="bonusTitle"
                          type="text"
                          value={newBonusTitle}
                          onChange={(e) => setNewBonusTitle(e.target.value)}
                          placeholder="Bonus Macro Checklist"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="offer-bonus-url"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Bonus / access URL
                        </label>
                        <input
                          id="offer-bonus-url"
                          name="bonusUrl"
                          type="url"
                          value={newBonusUrl}
                          onChange={(e) => setNewBonusUrl(e.target.value)}
                          placeholder="https://example.com/bonus"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="offer-share-threshold"
                          className="block text-xs font-semibold text-foreground"
                        >
                          Share unlock visits
                        </label>
                        <input
                          id="offer-share-threshold"
                          name="shareThreshold"
                          type="number"
                          min="1"
                          max="100"
                          step="1"
                          value={newShareThreshold}
                          onChange={(e) => setNewShareThreshold(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 font-mono text-xs text-foreground"
                        />
                      </div>
                    </div>
                  </fieldset>
                </details>

                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover disabled:opacity-60"
                >
                  {busyAction === "add-offer" ? "Saving Offer..." : "Save Offer"}
                </button>
              </form>
            ) : null}

            <div className="mt-4 space-y-3">
              {products.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center">
                  <p className="text-sm font-medium text-foreground">No offers created yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Choose a niche above and click Generate Starter Store, or add a custom offer.
                  </p>
                </div>
              ) : (
                products.map((product, index) => (
                  <article
                    key={product.id}
                    className="rounded-2xl border border-border bg-surface-subtle p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                            {product.kind}
                          </span>
                          <span
                            className={
                              product.status === "published"
                                ? "rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink"
                                : "rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
                            }
                          >
                            {product.status}
                          </span>
                          {product.taxRateBps > 0 ? (
                            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              {(product.taxRateBps / 100).toFixed(0)}% GST
                            </span>
                          ) : null}
                          {product.bumpProductId ? (
                            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              Order Bump
                            </span>
                          ) : null}
                          {product.splitRulesJson?.length > 0 ? (
                            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              Split
                            </span>
                          ) : null}
                          {product.fulfillmentJson?.bonusTitle ? (
                            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              Share Bonus
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-2 text-sm font-semibold text-foreground">
                          {product.title}
                        </h3>
                        {product.description ? (
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                            {product.description}
                          </p>
                        ) : null}
                      </div>

                      <p className="shrink-0 font-mono text-base font-semibold tabular-nums text-foreground">
                        {formatMinorCurrency(product.priceMinor, product.currency)}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      {canEdit ? (
                        <>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => handleToggleStatus(product)}
                            className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60"
                          >
                            {product.status === "published" ? "Unpublish" : "Publish"}
                          </button>

                          <button
                            type="button"
                            aria-label={`Move ${product.title} up`}
                            disabled={index === 0 || busyAction !== null}
                            onClick={() => handleReorder(product.id, "up")}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-40"
                          >
                            <ArrowUp className="h-4 w-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            aria-label={`Move ${product.title} down`}
                            disabled={index === products.length - 1 || busyAction !== null}
                            onClick={() => handleReorder(product.id, "down")}
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-40"
                          >
                            <ArrowDown className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => handleDownloadStorySvg(product)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-primary transition-colors hover:bg-surface-subtle"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Download Story Offer SVG</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>

        <div
          id={`${studioTabId}-preview-panel`}
          role={isMobile ? "tabpanel" : undefined}
          aria-labelledby={isMobile ? `${studioTabId}-preview-tab` : undefined}
          className={mobileTab === "preview" ? "min-w-0" : "hidden min-w-0 md:block"}
        >
          <aside aria-label="Live storefront mobile preview">
            <div className="mx-auto w-full max-w-[390px] rounded-[30px] border border-border bg-background p-3 shadow-sm md:sticky md:top-24">
              <div className="mb-2.5 flex items-center justify-between rounded-full border border-border bg-surface-subtle px-3.5 py-1.5 text-xs">
                <span className="truncate font-mono text-muted-foreground">
                  tapflow.bio/@{workspace.handle}
                </span>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-verified-ink">
                  Live Preview
                </span>
              </div>

              <div className="overflow-hidden rounded-[22px] border border-border">
                <StorefrontShell
                  workspace={workspace}
                  products={publishedProducts}
                  previewMode
                />
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
