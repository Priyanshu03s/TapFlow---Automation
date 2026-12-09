"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Check,
  Copy,
  Eye,
  FileJson,
  Palette,
  QrCode,
  Settings,
  Store,
  Wand2,
} from "lucide-react";
import { FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { StorefrontShell } from "@/components/storefront/StorefrontShell";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  exportWorkspaceJsonAction,
  generateStarterStoreAction,
  reorderProductAction,
  toggleProductStatusAction,
  updateStorefrontSettingsAction,
  updateStorefrontThemeAction,
  upsertProductAction,
} from "@/modules/storefront/actions";
import type { DashboardProduct, DashboardWorkspace } from "@/modules/storefront/service";
import type {
  StoreBgMode,
  StoreButtonShape,
  StoreCardStyle,
  StoreFontPair,
  StorePatternId,
  UpdateStoreSettingsInput,
} from "@/modules/storefront/settings";
import { renderStoryOfferSvg } from "@/modules/storefront/story-card";
import type { StorefrontStudioAnalyticsDto } from "@/modules/storefront/studio-analytics";
import type { StoreLayoutMode, StorePresetId } from "@/modules/storefront/themes";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";
import { StoreAnalyticsTab } from "./storefront/StoreAnalyticsTab";
import { PRESET_OPTIONS, StoreAppearanceTab } from "./storefront/StoreAppearanceTab";
import { StoreLaunchChecklist } from "./storefront/StoreLaunchChecklist";
import {
  PRODUCT_KIND_OPTIONS,
  StoreOffersPanel,
  type OfferFormState,
  type ProductKindValue,
} from "./storefront/StoreOffersPanel";
import { StoreSettingsTab } from "./storefront/StoreSettingsTab";
import { StorefrontQrPopover } from "./storefront/StorefrontQrPopover";

export type StudioTabKey = "store" | "appearance" | "analytics" | "settings";

interface StorefrontBuilderProps {
  initialWorkspace: DashboardWorkspace;
  initialProducts: DashboardProduct[];
  role: WorkspaceRole;
  initialTab?: StudioTabKey;
  hasActivePaymentRail?: boolean;
  analytics7d?: StorefrontStudioAnalyticsDto;
  analytics30d?: StorefrontStudioAnalyticsDto;
}

function createEmptyAnalyticsSummary(
  windowDays: 7 | 30 | 90,
  defaultCurrency: string
): StorefrontStudioAnalyticsDto {
  return {
    windowDays,
    defaultCurrency,
    storefrontViews: 0,
    offerClicks: 0,
    checkoutsStarted: 0,
    paidOrders: 0,
    ctrBps: 0,
    checkoutRateBps: 0,
    currencyRevenue: [],
    topOffers: [],
    topChannels: [],
  };
}

const STUDIO_SECTIONS: ReadonlyArray<{
  id: StudioTabKey;
  label: string;
  icon: typeof Store;
}> = [
  { id: "store", label: "Store", icon: Store },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

function createEmptyOfferForm(currencyDefault: string): OfferFormState {
  return {
    editingProductId: null,
    title: "",
    kind: "digital",
    priceMajor: currencyDefault === "USD" ? "15" : "499",
    description: "",
    targetUrl: "",
    status: "published",
    taxRateBps: "0",
    bumpProductId: "",
    bumpDiscountPct: "0",
    splitLabel: "",
    splitRole: "co_creator",
    splitPct: "0",
    bonusTitle: "",
    bonusUrl: "",
    shareThreshold: "3",
  };
}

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
  initialTab = "store",
  hasActivePaymentRail = false,
  analytics7d: analytics7dProp,
  analytics30d: analytics30dProp,
}: StorefrontBuilderProps) {
  const analytics7d =
    analytics7dProp ?? createEmptyAnalyticsSummary(7, initialWorkspace.currencyDefault);
  const analytics30d =
    analytics30dProp ?? createEmptyAnalyticsSummary(30, initialWorkspace.currencyDefault);
  const router = useRouter();
  const studioTabId = useId();
  const canEdit = role !== "analyst";

  const [workspace, setWorkspace] = useState<DashboardWorkspace>(initialWorkspace);
  const [products, setProducts] = useState<DashboardProduct[]>(initialProducts);
  const [studioTab, setStudioTab] = useState<StudioTabKey>(initialTab);
  const [mobileTab, setMobileTab] = useState<"editor" | "preview">("editor");
  const [isMobile, setIsMobile] = useState(false);
  const [showSharePopover, setShowSharePopover] = useState(false);
  const [copiedStoreLink, setCopiedStoreLink] = useState(false);

  const editorTabRef = useRef<HTMLButtonElement>(null);
  const previewTabRef = useRef<HTMLButtonElement>(null);

  const [niche, setNiche] = useState<string>("fitness");
  const [displayNameInput, setDisplayNameInput] = useState(initialWorkspace.displayName);
  const [bioInput, setBioInput] = useState(initialWorkspace.bio);

  const [showAddForm, setShowAddForm] = useState(false);
  const [offerForm, setOfferForm] = useState<OfferFormState>(() =>
    createEmptyOfferForm(initialWorkspace.currencyDefault)
  );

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

  function switchStudioTab(next: StudioTabKey) {
    setStudioTab(next);
    setMobileTab("editor");
    clearMessages();
    if (typeof window !== "undefined") {
      const nextUrl =
        next === "store" ? "/dashboard/storefront" : `/dashboard/storefront?tab=${next}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }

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
  const showDesktopPreview = studioTab === "store" || studioTab === "appearance";

  function clearMessages() {
    setStatusMsg(null);
    setErrorMsg(null);
  }

  async function handleCopyStoreLink() {
    clearMessages();
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/@${workspace.handle}`
        : `https://tapflow.bio/@${workspace.handle}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Clipboard API may fail on insecure contexts; fall back silently to status banner.
    }
    setCopiedStoreLink(true);
    setStatusMsg(`Copied storefront URL: ${url}`);
    window.setTimeout(() => setCopiedStoreLink(false), 2500);
  }

  async function handleCopyOfferLink(product: DashboardProduct) {
    clearMessages();
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/@${workspace.handle}#offer-${product.slug}`
        : `https://tapflow.bio/@${workspace.handle}#offer-${product.slug}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fall back gracefully without interrupting UI.
    }
    setStatusMsg(`Copied direct link for "${product.title}".`);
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
    bgMode?: StoreBgMode;
    patternId?: StorePatternId;
    buttonShape?: StoreButtonShape;
    cardStyle?: StoreCardStyle;
    fontPair?: StoreFontPair;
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
      setStatusMsg("Storefront appearance and profile updated.");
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

  async function handleSaveSettings(input: UpdateStoreSettingsInput) {
    if (!canEdit || busyAction) return;
    clearMessages();
    setBusyAction("settings");
    try {
      const res = await updateStorefrontSettingsAction(workspace.id, input);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setWorkspace((prev) => ({
        ...prev,
        storeSettingsJson: res.data.storeSettingsJson,
      }));
      setStatusMsg("Storefront SEO, social links, and settings saved.");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  function handleOfferFormChange<K extends keyof OfferFormState>(
    key: K,
    value: OfferFormState[K]
  ) {
    setOfferForm((prev) => ({ ...prev, [key]: value }));
  }

  function handlePickQuickTemplate(tpl: {
    kind: ProductKindValue;
    defaultPriceInr: string;
    defaultPriceUsd: string;
    sampleTitle: string;
  }) {
    clearMessages();
    setShowAddForm(true);
    setOfferForm({
      ...createEmptyOfferForm(workspace.currencyDefault),
      kind: tpl.kind,
      priceMajor: workspace.currencyDefault === "USD" ? tpl.defaultPriceUsd : tpl.defaultPriceInr,
      title: tpl.sampleTitle,
    });
  }

  function handleStartEditOffer(product: DashboardProduct) {
    clearMessages();
    setShowAddForm(true);
    const kindMatch = PRODUCT_KIND_OPTIONS.some((o) => o.value === product.kind)
      ? (product.kind as ProductKindValue)
      : "digital";
    const firstSplit = product.splitRulesJson?.[0];
    setOfferForm({
      editingProductId: product.id,
      title: product.title,
      kind: kindMatch,
      priceMajor: (product.priceMinor / 100).toFixed(product.priceMinor % 100 === 0 ? 0 : 2),
      description: product.description,
      targetUrl: product.fulfillmentJson?.targetUrl ?? "",
      status: product.status === "draft" ? "draft" : "published",
      taxRateBps: String(product.taxRateBps ?? 0),
      bumpProductId: product.bumpProductId ?? "",
      bumpDiscountPct: String(Math.round((product.bumpDiscountBps ?? 0) / 100)),
      splitLabel: firstSplit?.label ?? "",
      splitRole: firstSplit?.role ?? "co_creator",
      splitPct: String(Math.round((firstSplit?.shareBps ?? 0) / 100)),
      bonusTitle: product.fulfillmentJson?.bonusTitle ?? "",
      bonusUrl: product.fulfillmentJson?.targetUrl ?? "",
      shareThreshold: String(product.fulfillmentJson?.shareThreshold ?? 3),
    });
  }

  async function handleSubmitOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;
    clearMessages();

    const parsedMajor = Number(offerForm.priceMajor);
    if (!Number.isFinite(parsedMajor) || parsedMajor < 0) {
      setErrorMsg("Enter a valid non-negative offer price.");
      return;
    }

    const parsedBumpPct = Number(offerForm.bumpDiscountPct || "0");
    if (!Number.isFinite(parsedBumpPct) || parsedBumpPct < 0 || parsedBumpPct > 100) {
      setErrorMsg("Bump discount must be between 0% and 100%.");
      return;
    }

    const parsedSplitPct = Number(offerForm.splitPct || "0");
    if (!Number.isFinite(parsedSplitPct) || parsedSplitPct < 0 || parsedSplitPct > 100) {
      setErrorMsg("Co-creator split must be between 0% and 100%.");
      return;
    }

    const splitRulesJson =
      offerForm.splitLabel.trim() && parsedSplitPct > 0
        ? [
            {
              label: offerForm.splitLabel.trim(),
              role: offerForm.splitRole,
              shareBps: Math.round(parsedSplitPct * 100),
            },
          ]
        : [];

    const parsedThreshold = Math.max(
      1,
      Math.min(100, Math.round(Number(offerForm.shareThreshold || "3")))
    );
    const resolvedTargetUrl = offerForm.bonusUrl.trim() || offerForm.targetUrl.trim();
    const hasFulfillment = Boolean(offerForm.bonusTitle.trim() || resolvedTargetUrl);
    const fulfillmentJson = hasFulfillment
      ? {
          ...(offerForm.bonusTitle.trim() ? { bonusTitle: offerForm.bonusTitle.trim() } : {}),
          ...(resolvedTargetUrl ? { targetUrl: resolvedTargetUrl } : {}),
          ...(offerForm.bonusTitle.trim() ? { shareThreshold: parsedThreshold } : {}),
        }
      : undefined;

    const editingId = offerForm.editingProductId;

    setBusyAction("add-offer");
    try {
      const res = await upsertProductAction(workspace.id, {
        ...(editingId ? { id: editingId } : {}),
        title: offerForm.title.trim(),
        description: offerForm.description.trim(),
        kind: offerForm.kind,
        priceMinor: Math.round(parsedMajor * 100),
        currency: workspace.currencyDefault === "USD" ? "USD" : "INR",
        status: offerForm.status,
        taxRateBps: Number(offerForm.taxRateBps) || 0,
        bumpProductId: offerForm.bumpProductId.trim() || null,
        bumpDiscountBps: offerForm.bumpProductId.trim() ? Math.round(parsedBumpPct * 100) : 0,
        splitRulesJson,
        fulfillmentJson,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      if (editingId) {
        setProducts((prev) =>
          prev.map((item) => (item.id === editingId ? res.data.product : item))
        );
        setStatusMsg(`Updated offer "${res.data.product.title}".`);
      } else {
        setProducts((prev) => [...prev, res.data.product]);
        setStatusMsg(`Added offer "${res.data.product.title}".`);
      }

      setOfferForm(createEmptyOfferForm(workspace.currencyDefault));
      setShowAddForm(false);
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
    <div className="space-y-5">
      <div className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyStoreLink}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background"
            >
              {copiedStoreLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Copy Storefront Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-expanded={showSharePopover}
              onClick={() => setShowSharePopover((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Share &amp; QR</span>
            </button>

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

        <nav
          aria-label="Storefront studio sections"
          className="mt-5 flex flex-wrap gap-1.5 border-t border-border pt-4"
        >
          {STUDIO_SECTIONS.map((section) => {
            const Icon = section.icon;
            const isActive = studioTab === section.id;
            return (
              <button
                key={section.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                onClick={() => switchStudioTab(section.id)}
                className={
                  isActive
                    ? "inline-flex min-h-[44px] items-center gap-2 rounded-full bg-foreground px-4 text-xs font-semibold text-background shadow-xs"
                    : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-surface-subtle px-4 text-xs font-medium text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                }
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{section.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {showSharePopover ? (
        <StorefrontQrPopover
          workspaceHandle={workspace.handle}
          accentHex={currentPresetMeta.accentHex}
          copied={copiedStoreLink}
          onCopyLink={handleCopyStoreLink}
          onClose={() => setShowSharePopover(false)}
          onStatusMessage={(msg) => setStatusMsg(msg)}
        />
      ) : null}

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

      <div
        className={
          showDesktopPreview
            ? "grid gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] md:items-start"
            : "space-y-6"
        }
      >
        <div
          id={`${studioTabId}-editor-panel`}
          role={isMobile ? "tabpanel" : undefined}
          aria-labelledby={isMobile ? `${studioTabId}-editor-tab` : undefined}
          className={mobileTab === "editor" ? "min-w-0 space-y-6" : "hidden min-w-0 space-y-6 md:block"}
        >
          {studioTab === "store" ? (
            <>
              <StoreLaunchChecklist
                workspaceHandle={workspace.handle}
                publishedCount={publishedProducts.length}
                hasActivePaymentRail={hasActivePaymentRail}
                onStartQuickOffer={() => {
                  setOfferForm(createEmptyOfferForm(workspace.currencyDefault));
                  setShowAddForm(true);
                }}
                onCopyStoreLink={handleCopyStoreLink}
              />

              <StoreOffersPanel
                workspaceHandle={workspace.handle}
                currencyDefault={workspace.currencyDefault}
                canEdit={canEdit}
                busyAction={busyAction}
                niche={niche}
                onNicheChange={setNiche}
                onGenerateStarterStore={handleGenerateStarterStore}
                layout={workspace.themeConfigJson.layout}
                onLayoutChange={(layout) => handleThemeChange({ layout })}
                products={products}
                showOfferForm={showAddForm}
                onToggleOfferForm={() => {
                  setShowAddForm((prev) => {
                    const next = !prev;
                    if (!next) {
                      setOfferForm(createEmptyOfferForm(workspace.currencyDefault));
                    }
                    return next;
                  });
                }}
                onPickQuickTemplate={handlePickQuickTemplate}
                onStartEditOffer={handleStartEditOffer}
                onCancelEditOffer={() => {
                  setOfferForm(createEmptyOfferForm(workspace.currencyDefault));
                  setShowAddForm(false);
                }}
                offerForm={offerForm}
                onOfferFormChange={handleOfferFormChange}
                onSubmitOffer={handleSubmitOffer}
                onToggleStatus={handleToggleStatus}
                onReorder={handleReorder}
                onDownloadStorySvg={handleDownloadStorySvg}
                onCopyOfferLink={handleCopyOfferLink}
              />
            </>
          ) : null}

          {studioTab === "appearance" ? (
            <StoreAppearanceTab
              themeConfig={workspace.themeConfigJson}
              canEdit={canEdit}
              busyAction={busyAction}
              onThemeUpdate={handleThemeChange}
            />
          ) : null}

          {studioTab === "analytics" ? (
            <StoreAnalyticsTab
              workspaceHandle={workspace.handle}
              analytics7d={analytics7d}
              analytics30d={analytics30d}
              onCopyStoreLink={handleCopyStoreLink}
            />
          ) : null}

          {studioTab === "settings" ? (
            <StoreSettingsTab
              workspaceHandle={workspace.handle}
              planTier={workspace.planTier}
              preset={workspace.themeConfigJson.preset}
              hideBrandBadge={workspace.themeConfigJson.hideBrandBadge}
              displayNameInput={displayNameInput}
              bioInput={bioInput}
              onDisplayNameChange={setDisplayNameInput}
              onBioChange={setBioInput}
              onProfileSubmit={handleProfileSubmit}
              onToggleBrandBadge={(hide) => handleThemeChange({ hideBrandBadge: hide })}
              storeSettings={workspace.storeSettingsJson}
              canEdit={canEdit}
              busyAction={busyAction}
              onSaveSettings={handleSaveSettings}
            />
          ) : null}
        </div>

        <div
          id={`${studioTabId}-preview-panel`}
          role={isMobile ? "tabpanel" : undefined}
          aria-labelledby={isMobile ? `${studioTabId}-preview-tab` : undefined}
          className={
            mobileTab === "preview"
              ? "min-w-0"
              : showDesktopPreview
                ? "hidden min-w-0 md:block"
                : "hidden min-w-0"
          }
        >
          <aside aria-label="Live storefront mobile preview">
            <div className="mx-auto w-full max-w-[390px] rounded-[30px] border border-border bg-background p-3 shadow-sm md:sticky md:top-20 md:max-h-[calc(100dvh-6.25rem)] md:overflow-y-auto">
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
