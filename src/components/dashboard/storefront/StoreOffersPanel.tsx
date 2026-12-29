"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import Link from "next/link";
import { FormEvent } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import type { DashboardProduct } from "@/modules/storefront/service";
import type { StoreLayoutMode } from "@/modules/storefront/themes";

export const NICHE_OPTIONS = [
  { value: "fitness", label: "Fitness & Nutrition" },
  { value: "tech", label: "Tech & Indie Dev" },
  { value: "finance", label: "Personal Finance" },
  { value: "creator", label: "General Creator / Coaching" },
] as const;

export const PRODUCT_KIND_OPTIONS = [
  { value: "digital", label: "Digital Download" },
  { value: "booking_1on1", label: "1:1 Session" },
  { value: "webinar", label: "Live Webinar" },
  { value: "course", label: "Cohort / Course" },
  { value: "community", label: "Community Access" },
  { value: "link", label: "Featured Link" },
] as const;

export type ProductKindValue = (typeof PRODUCT_KIND_OPTIONS)[number]["value"];

interface QuickOfferTemplate {
  kind: ProductKindValue;
  label: string;
  hint: string;
  defaultPriceInr: string;
  defaultPriceUsd: string;
  sampleTitle: string;
}

const QUICK_TEMPLATES: ReadonlyArray<QuickOfferTemplate> = [
  {
    kind: "digital",
    label: "Digital File / Guide",
    hint: "PDF, Notion pack, presets",
    defaultPriceInr: "499",
    defaultPriceUsd: "15",
    sampleTitle: "Starter Guide & Template Pack",
  },
  {
    kind: "booking_1on1",
    label: "1:1 Coaching Call",
    hint: "30-min audit or Q&A",
    defaultPriceInr: "1499",
    defaultPriceUsd: "39",
    sampleTitle: "30-Min 1:1 Strategy Session",
  },
  {
    kind: "course",
    label: "Mini Course / Cohort",
    hint: "Multi-lesson curriculum",
    defaultPriceInr: "1999",
    defaultPriceUsd: "49",
    sampleTitle: "4-Week Creator Accelerator",
  },
  {
    kind: "webinar",
    label: "Live Workshop",
    hint: "Ticketed live session",
    defaultPriceInr: "799",
    defaultPriceUsd: "19",
    sampleTitle: "Live Breakdown Workshop",
  },
  {
    kind: "community",
    label: "VIP Community",
    hint: "Private Telegram / Discord",
    defaultPriceInr: "999",
    defaultPriceUsd: "25",
    sampleTitle: "Inner Circle Community Pass",
  },
  {
    kind: "link",
    label: "Free Lead Link",
    hint: "Portfolio, video, or freebie",
    defaultPriceInr: "0",
    defaultPriceUsd: "0",
    sampleTitle: "Free Weekly Newsletter",
  },
];

function QuickKindIcon({ kind }: { kind: ProductKindValue }) {
  switch (kind) {
    case "booking_1on1":
      return <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />;
    case "course":
      return <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />;
    case "webinar":
      return <Video className="h-4 w-4 text-primary" aria-hidden="true" />;
    case "community":
      return <Users className="h-4 w-4 text-primary" aria-hidden="true" />;
    case "link":
      return <ArrowUpRight className="h-4 w-4 text-primary" aria-hidden="true" />;
    default:
      return <FileText className="h-4 w-4 text-primary" aria-hidden="true" />;
  }
}

export interface CourseLessonDraft {
  id: string;
  title: string;
  durationMin: string;
  videoUrl: string;
  notes: string;
}

export interface OfferFormState {
  editingProductId: string | null;
  title: string;
  kind: ProductKindValue;
  priceMajor: string;
  description: string;
  targetUrl: string;
  status: "published" | "draft";
  taxRateBps: string;
  bumpProductId: string;
  bumpDiscountPct: string;
  splitLabel: string;
  splitRole: "co_creator" | "affiliate";
  splitPct: string;
  bonusTitle: string;
  bonusUrl: string;
  shareThreshold: string;
  courseLessons: CourseLessonDraft[];
  eventStartsAt: string;
  eventLocation: string;
}

interface StoreOffersPanelProps {
  workspaceHandle: string;
  currencyDefault: string;
  canEdit: boolean;
  busyAction: string | null;
  niche: string;
  onNicheChange: (niche: string) => void;
  onGenerateStarterStore: () => void;
  layout: StoreLayoutMode;
  onLayoutChange: (layout: StoreLayoutMode) => void;
  products: DashboardProduct[];
  showOfferForm: boolean;
  onToggleOfferForm: () => void;
  onPickQuickTemplate: (tpl: QuickOfferTemplate) => void;
  onStartEditOffer: (product: DashboardProduct) => void;
  onCancelEditOffer: () => void;
  offerForm: OfferFormState;
  onOfferFormChange: <K extends keyof OfferFormState>(key: K, value: OfferFormState[K]) => void;
  onSubmitOffer: (event: FormEvent<HTMLFormElement>) => void;
  onToggleStatus: (product: DashboardProduct) => void;
  onReorder: (productId: string, direction: "up" | "down") => void;
  onDownloadStorySvg: (product: DashboardProduct) => void;
  onCopyOfferLink: (product: DashboardProduct) => void;
}

export function StoreOffersPanel({
  workspaceHandle,
  currencyDefault,
  canEdit,
  busyAction,
  niche,
  onNicheChange,
  onGenerateStarterStore,
  layout,
  onLayoutChange,
  products,
  showOfferForm,
  onToggleOfferForm,
  onPickQuickTemplate,
  onStartEditOffer,
  onCancelEditOffer,
  offerForm,
  onOfferFormChange,
  onSubmitOffer,
  onToggleStatus,
  onReorder,
  onDownloadStorySvg,
  onCopyOfferLink,
}: StoreOffersPanelProps) {
  const isEditing = Boolean(offerForm.editingProductId);

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Prompt-to-Store Starter</span>
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              New to creator stores? Pick your niche to instantly seed 3 ready-to-sell offers and
              a matching AutoDM keyword reply draft.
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
              onChange={(e) => onNicheChange(e.target.value)}
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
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
            onClick={onGenerateStarterStore}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-[transform,background-color] duration-150 hover:bg-primary-hover active:scale-[0.98] disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {busyAction === "generate" ? "Generating Starter Store..." : "Generate Starter Store"}
            </span>
          </button>
        </div>
      </section>

      {canEdit ? (
        <section
          aria-label="Quick offer starters"
          className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6"
        >
          <h2 className="text-base font-semibold text-foreground">What do you want to sell today?</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Tap any block below to start with beginner-friendly defaults — customize price and details anytime.
          </p>

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.kind}
                type="button"
                disabled={busyAction !== null}
                onClick={() => onPickQuickTemplate(tpl)}
                className="flex min-h-[68px] items-start gap-2.5 rounded-2xl border border-border bg-surface-subtle p-3 text-left transition-colors hover:border-primary hover:bg-background disabled:opacity-60"
              >
                <div className="mt-0.5 rounded-xl border border-border bg-background p-2">
                  <QuickKindIcon kind={tpl.kind} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground">{tpl.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{tpl.hint}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">Offers &amp; Story Cards</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Reorder your storefront blocks, edit prices, or download 1080×1920 Story SVG cards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border bg-surface-subtle p-0.5">
              <button
                type="button"
                disabled={!canEdit || busyAction !== null}
                aria-pressed={layout === "list"}
                onClick={() => onLayoutChange("list")}
                className={
                  layout === "list"
                    ? "min-h-[40px] rounded-full bg-background px-3.5 text-xs font-semibold text-foreground shadow-xs"
                    : "min-h-[40px] rounded-full px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                }
              >
                Classic List
              </button>
              <button
                type="button"
                disabled={!canEdit || busyAction !== null}
                aria-pressed={layout === "bento_pro"}
                onClick={() => onLayoutChange("bento_pro")}
                className={
                  layout === "bento_pro"
                    ? "min-h-[40px] rounded-full bg-background px-3.5 text-xs font-semibold text-foreground shadow-xs"
                    : "min-h-[40px] rounded-full px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                }
              >
                Bento Pro
              </button>
            </div>

            {canEdit ? (
              <button
                type="button"
                onClick={onToggleOfferForm}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground transition-colors hover:bg-background"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{showOfferForm ? "Close Offer Form" : "Add Offer"}</span>
              </button>
            ) : null}
          </div>
        </div>

        {showOfferForm && canEdit ? (
          <form
            onSubmit={onSubmitOffer}
            aria-label={isEditing ? "Edit storefront offer" : "Create new storefront offer"}
            className="mt-4 space-y-4 rounded-2xl border border-border bg-surface-subtle p-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <p className="text-xs font-semibold text-foreground">
                {isEditing ? "Edit Offer Details" : "New Offer Details"}
              </p>
              {isEditing ? (
                <button
                  type="button"
                  onClick={onCancelEditOffer}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Cancel editing
                </button>
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="offer-title" className="block text-xs font-semibold text-foreground">
                  Offer title
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Clear outcome buyers see on your store card.
                </p>
                <input
                  id="offer-title"
                  name="title"
                  type="text"
                  required
                  value={offerForm.title}
                  onChange={(e) => onOfferFormChange("title", e.target.value)}
                  placeholder="30-Min Portfolio Audit"
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:min-h-[44px] sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="offer-kind" className="block text-xs font-semibold text-foreground">
                  Offer type
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Sets the card badge and checkout experience.
                </p>
                <select
                  id="offer-kind"
                  name="kind"
                  value={offerForm.kind}
                  onChange={(e) =>
                    onOfferFormChange("kind", e.target.value as ProductKindValue)
                  }
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:min-h-[44px] sm:text-sm"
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
                <label htmlFor="offer-price" className="block text-xs font-semibold text-foreground">
                  Price ({currencyDefault})
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Enter 0 for a free resource or lead magnet.
                </p>
                <input
                  id="offer-price"
                  name="priceMajor"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={offerForm.priceMajor}
                  onChange={(e) => onOfferFormChange("priceMajor", e.target.value)}
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 font-mono text-base text-foreground sm:min-h-[44px] sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="offer-status" className="block text-xs font-semibold text-foreground">
                  Visibility
                </label>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Draft hides the card while you prepare it.
                </p>
                <select
                  id="offer-status"
                  name="status"
                  value={offerForm.status}
                  onChange={(e) =>
                    onOfferFormChange("status", e.target.value === "draft" ? "draft" : "published")
                  }
                  className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:min-h-[44px] sm:text-sm"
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
                value={offerForm.description}
                onChange={(e) => onOfferFormChange("description", e.target.value)}
                placeholder="What buyers receive immediately after completing checkout..."
                className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-base text-foreground sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="offer-target-url"
                className="block text-xs font-semibold text-foreground"
              >
                Delivery / resource link (optional)
              </label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Notion page, Google Drive file, Cal/Calendly link, or private Telegram invite unlocked after payment.
              </p>
              <input
                id="offer-target-url"
                name="targetUrl"
                type="url"
                value={offerForm.targetUrl}
                onChange={(e) => onOfferFormChange("targetUrl", e.target.value)}
                placeholder="https://notion.so/your-guide-or-calendar"
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:min-h-[44px] sm:text-sm"
              />
            </div>

            {offerForm.kind === "course" ? (
              <fieldset className="space-y-3 rounded-xl border border-border bg-background p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <legend className="text-xs font-semibold text-foreground">
                    Course Curriculum Lessons
                  </legend>
                  <button
                    type="button"
                    onClick={() =>
                      onOfferFormChange("courseLessons", [
                        ...offerForm.courseLessons,
                        {
                          id: `lsn_${Date.now()}_${offerForm.courseLessons.length}`,
                          title: "",
                          durationMin: "10",
                          videoUrl: "",
                          notes: "",
                        },
                      ])
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-semibold text-foreground hover:border-primary"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add Lesson</span>
                  </button>
                </div>

                {offerForm.courseLessons.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Add structured lessons so buyers unlock an interactive Course Classroom after checkout.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {offerForm.courseLessons.map((lesson, lIdx) => (
                      <div
                        key={lesson.id}
                        className="grid gap-2 rounded-xl border border-border bg-surface-subtle p-3 sm:grid-cols-2"
                      >
                        <input
                          type="text"
                          aria-label={`Lesson ${lIdx + 1} title`}
                          placeholder={`Lesson ${lIdx + 1} title`}
                          value={lesson.title}
                          onChange={(e) => {
                            const updated = offerForm.courseLessons.map((item, i) =>
                              i === lIdx ? { ...item, title: e.target.value } : item
                            );
                            onOfferFormChange("courseLessons", updated);
                          }}
                          className="min-h-[38px] rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                        />
                        <div className="flex gap-2">
                          <input
                            type="url"
                            aria-label={`Lesson ${lIdx + 1} video URL`}
                            placeholder="Video / Notion link (https://...)"
                            value={lesson.videoUrl}
                            onChange={(e) => {
                              const updated = offerForm.courseLessons.map((item, i) =>
                                i === lIdx ? { ...item, videoUrl: e.target.value } : item
                              );
                              onOfferFormChange("courseLessons", updated);
                            }}
                            className="min-h-[38px] flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onOfferFormChange(
                                "courseLessons",
                                offerForm.courseLessons.filter((_, i) => i !== lIdx)
                              )
                            }
                            className="min-h-[38px] rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium text-red-700"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </fieldset>
            ) : null}

            {offerForm.kind === "webinar" ? (
              <fieldset className="grid gap-3 rounded-xl border border-border bg-background p-3.5 sm:grid-cols-2">
                <legend className="px-1 text-xs font-semibold text-foreground">
                  Event Schedule &amp; QR Ticket Info
                </legend>
                <div>
                  <label htmlFor="offer-event-date" className="block text-[11px] font-semibold text-foreground">
                    Event date &amp; time
                  </label>
                  <input
                    id="offer-event-date"
                    type="text"
                    value={offerForm.eventStartsAt}
                    onChange={(e) => onOfferFormChange("eventStartsAt", e.target.value)}
                    placeholder="Sat, 18 Jan 2027 · 7:00 PM IST"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-border bg-surface-subtle px-2.5 text-xs text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="offer-event-location" className="block text-[11px] font-semibold text-foreground">
                    Live stream link or venue
                  </label>
                  <input
                    id="offer-event-location"
                    type="text"
                    value={offerForm.eventLocation}
                    onChange={(e) => onOfferFormChange("eventLocation", e.target.value)}
                    placeholder="Zoom / Google Meet / Mumbai Studio"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-border bg-surface-subtle px-2.5 text-xs text-foreground"
                  />
                </div>
              </fieldset>
            ) : null}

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
                      value={offerForm.taxRateBps}
                      onChange={(e) => onOfferFormChange("taxRateBps", e.target.value)}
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
                      value={offerForm.bumpProductId}
                      onChange={(e) => onOfferFormChange("bumpProductId", e.target.value)}
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-xs text-foreground"
                    >
                      <option value="">No order bump</option>
                      {products
                        .filter((p) => p.id !== offerForm.editingProductId)
                        .map((item) => (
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
                      value={offerForm.bumpDiscountPct}
                      onChange={(e) => onOfferFormChange("bumpDiscountPct", e.target.value)}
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
                      value={offerForm.splitLabel}
                      onChange={(e) => onOfferFormChange("splitLabel", e.target.value)}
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
                      value={offerForm.splitRole}
                      onChange={(e) =>
                        onOfferFormChange(
                          "splitRole",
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
                      value={offerForm.splitPct}
                      onChange={(e) => onOfferFormChange("splitPct", e.target.value)}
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
                      value={offerForm.bonusTitle}
                      onChange={(e) => onOfferFormChange("bonusTitle", e.target.value)}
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
                      value={offerForm.bonusUrl}
                      onChange={(e) => onOfferFormChange("bonusUrl", e.target.value)}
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
                      value={offerForm.shareThreshold}
                      onChange={(e) => onOfferFormChange("shareThreshold", e.target.value)}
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
              {busyAction === "add-offer"
                ? "Saving Offer..."
                : isEditing
                  ? "Save Changes"
                  : "Save Offer"}
            </button>
          </form>
        ) : null}

        <div className="mt-4 space-y-3">
          {products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center">
              <p className="text-sm font-medium text-foreground">No offers created yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a niche above and click Generate Starter Store, or choose a Quick Offer block.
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
                        {product.status === "published" ? "Live" : "Draft"}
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

                    <h3 className="mt-2 text-sm font-semibold text-foreground">{product.title}</h3>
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
                        onClick={() => onStartEditOffer(product)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onToggleStatus(product)}
                        className="inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60"
                      >
                        {product.status === "published" ? "Unpublish" : "Publish"}
                      </button>

                      <button
                        type="button"
                        aria-label={`Move ${product.title} up`}
                        disabled={index === 0 || busyAction !== null}
                        onClick={() => onReorder(product.id, "up")}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-40"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        aria-label={`Move ${product.title} down`}
                        disabled={index === products.length - 1 || busyAction !== null}
                        onClick={() => onReorder(product.id, "down")}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-40"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  ) : null}

                  <button
                    type="button"
                    aria-label={`Copy link for ${product.title} (@${workspaceHandle})`}
                    onClick={() => onCopyOfferLink(product)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Copy Link</span>
                  </button>

                  <Link
                    href={`/p/${workspaceHandle}/${product.slug}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:bg-surface-subtle"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Sales Page</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => onDownloadStorySvg(product)}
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
  );
}
