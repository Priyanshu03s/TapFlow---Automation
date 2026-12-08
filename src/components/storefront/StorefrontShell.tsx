"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import { BrandMark } from "@/components/brand/BrandLogo";
import type {
  PublicStorefrontProduct,
  PublicStorefrontWorkspace,
} from "@/modules/storefront/queries";
import { resolveThemeVariables } from "@/modules/storefront/themes";

interface StorefrontShellProps {
  workspace: PublicStorefrontWorkspace;
  products: PublicStorefrontProduct[];
  previewMode?: boolean;
}

const KIND_LABELS: Record<string, string> = {
  digital: "Digital Download",
  booking_1on1: "1:1 Session",
  webinar: "Live Webinar",
  course: "Cohort / Course",
  community: "Community",
  link: "Featured Link",
};

function KindIcon({ kind }: { kind: string }) {
  switch (kind) {
    case "booking_1on1":
      return <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "webinar":
      return <Video className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "course":
      return <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "community":
      return <Users className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "link":
      return <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />;
    default:
      return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

function getCreatorInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function isSafeImageUrl(url: string | null): url is string {
  if (!url) return false;
  return url.startsWith("https://") || (url.startsWith("/") && !url.startsWith("//"));
}

export function StorefrontShell({
  workspace,
  products,
  previewMode = false,
}: StorefrontShellProps) {
  const themeVars = resolveThemeVariables(workspace.themeConfigJson);
  const layoutMode = workspace.themeConfigJson?.layout === "bento_pro" ? "bento_pro" : "list";
  const HeadingTag = previewMode ? "h2" : "h1";
  const MainTag = previewMode ? "div" : "main";

  const [selectedProduct, setSelectedProduct] = useState<PublicStorefrontProduct | null>(null);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [selectedRail, setSelectedRail] = useState<"upi_direct" | "byo_gateway">("upi_direct");
  const [previewConfirmed, setPreviewConfirmed] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const pressedOutsideRef = useRef(false);
  const dialogHeadingId = useId();
  const emailInputId = useId();

  function openCheckoutPreview(product: PublicStorefrontProduct) {
    setPreviewConfirmed(false);
    setSelectedProduct(product);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedProduct && !dialog.open) {
      dialog.showModal();
      emailInputRef.current?.focus();
    }
  }, [selectedProduct]);

  function closeCheckoutPreview(reason = "dismiss") {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close(reason);
    }
  }

  function handleDialogClose() {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    setSelectedProduct(null);
    setPreviewConfirmed(false);
  }

  function isPointerOutsideDialog(clientX: number, clientY: number, dialog: HTMLDialogElement) {
    const rect = dialog.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  }

  function handlePreviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (previewConfirmed) {
      closeCheckoutPreview("confirmed");
      return;
    }
    if (!buyerEmail.trim()) return;
    setPreviewConfirmed(true);
  }

  const containerWidthClass = layoutMode === "bento_pro" ? "max-w-3xl" : "max-w-xl";

  return (
    <div
      style={themeVars as CSSProperties}
      className={
        previewMode
          ? "min-h-[540px] rounded-[22px] bg-[var(--store-bg)] text-[var(--store-ink)] transition-colors duration-150"
          : "min-h-dvh bg-[var(--store-bg)] text-[var(--store-ink)] transition-colors duration-150"
      }
    >
      <div
        className={
          previewMode
            ? `mx-auto ${containerWidthClass} px-4 pb-10 pt-8`
            : `mx-auto ${containerWidthClass} px-4 pb-16 pt-12 sm:px-6 sm:pt-16`
        }
      >
        <header className="flex flex-col items-center text-center">
          {isSafeImageUrl(workspace.avatarUrl) ? (
            <img
              src={workspace.avatarUrl}
              alt={workspace.displayName}
              width={80}
              height={80}
              className="h-20 w-20 rounded-full border border-[var(--store-border)] object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-20 w-20 items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-accent)] text-xl font-semibold text-[var(--store-accent-fg)]"
            >
              {getCreatorInitials(workspace.displayName)}
            </div>
          )}

          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--store-border)] bg-[var(--store-card)] px-3.5 py-1 text-xs">
            <span className="font-mono font-medium text-[var(--store-ink)]">
              @{workspace.handle}
            </span>
            <span aria-hidden="true" className="text-[var(--store-muted)]">
              ·
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-[var(--store-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 text-verified" aria-hidden="true" />
              <span>0% Fee Storefront</span>
            </span>
          </div>

          <HeadingTag className="mt-4 text-3xl font-semibold tracking-tight text-[var(--store-ink)] sm:text-4xl">
            {workspace.displayName}
          </HeadingTag>

          {workspace.bio ? (
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--store-muted)] sm:text-base">
              {workspace.bio}
            </p>
          ) : null}
        </header>

        <MainTag className="mt-10">
          {products.length === 0 ? (
            <div className="rounded-2xl border border-[var(--store-border)] bg-[var(--store-card)] p-8 text-center">
              <p className="text-sm font-medium text-[var(--store-ink)]">
                No public offers published yet.
              </p>
              <p className="mt-1 text-xs text-[var(--store-muted)]">
                Check back soon for digital guides, sessions, and workshops from @
                {workspace.handle}.
              </p>
            </div>
          ) : (
            <div
              className={
                !previewMode && layoutMode === "bento_pro"
                  ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
                  : "flex flex-col gap-3.5"
              }
            >
              {products.map((product, index) => {
                const isFeaturedBento =
                  !previewMode && layoutMode === "bento_pro" && index === 0 && products.length >= 2;
                const priceText = formatMinorCurrency(product.priceMinor, product.currency);
                const compareAtText =
                  product.compareAtMinor && product.compareAtMinor > product.priceMinor
                    ? formatMinorCurrency(product.compareAtMinor, product.currency)
                    : null;
                const kindLabel = KIND_LABELS[product.kind] ?? "Digital Offer";

                return (
                  <article
                    key={product.id}
                    id={`offer-${product.slug}`}
                    className={
                      isFeaturedBento
                        ? "group relative flex min-h-[140px] w-full cursor-pointer flex-col justify-between rounded-2xl border border-[var(--store-border)] bg-[var(--store-card)] p-6 text-left transition-[transform,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[var(--store-accent)] has-[button:focus-visible]:border-[var(--store-accent)] has-[button:active]:scale-[0.98] sm:col-span-2"
                        : "group relative flex min-h-[116px] w-full cursor-pointer flex-col justify-between rounded-2xl border border-[var(--store-border)] bg-[var(--store-card)] p-5 text-left transition-[transform,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[var(--store-accent)] has-[button:focus-visible]:border-[var(--store-accent)] has-[button:active]:scale-[0.98]"
                    }
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--store-muted)]">
                          <KindIcon kind={product.kind} />
                          <span>{kindLabel}</span>
                        </span>
                        <h2 className="mt-2 text-lg font-semibold leading-snug text-[var(--store-ink)]">
                          {product.title}
                        </h2>
                        {product.description ? (
                          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--store-muted)]">
                            {product.description}
                          </p>
                        ) : null}
                      </div>

                      <div className="shrink-0 text-right">
                        <p className="font-mono text-lg font-semibold tabular-nums text-[var(--store-ink)]">
                          {priceText}
                        </p>
                        {compareAtText ? (
                          <p className="mt-0.5 font-mono text-xs tabular-nums text-[var(--store-muted)] line-through">
                            {compareAtText}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-[var(--store-border)] pt-2">
                      <button
                        type="button"
                        onClick={() => openCheckoutPreview(product)}
                        aria-label={`Open quick checkout: ${product.title}`}
                        className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-between text-xs font-semibold text-[var(--store-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--store-accent)] after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                      >
                        <span>Open quick checkout</span>
                        <ArrowUpRight
                          className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </MainTag>

        <footer className="mt-14 flex flex-col items-center gap-2 border-t border-[var(--store-border)] pt-6 text-center text-xs text-[var(--store-muted)]">
          {resolveBrandAttribution({
            planTier: workspace.planTier,
            hideBrandBadge: workspace.themeConfigJson.hideBrandBadge,
          }).showBadge ? (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-2 font-medium text-[var(--store-ink)] hover:underline"
              >
                <BrandMark
                  size={20}
                  variant={workspace.themeConfigJson.preset === "midnight_slate" ? "ice" : "badge"}
                />
                <span>Powered by TapFlow</span>
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center font-medium text-[var(--store-accent)] hover:underline"
              >
                Create your own @handle
              </Link>
            </div>
          ) : (
            <p className="font-medium text-[var(--store-muted)]">
              {workspace.displayName} · Direct Checkout
            </p>
          )}
        </footer>
      </div>

      {/* Native top-layer modal <dialog> opened exclusively via showModal() */}
      <dialog
        ref={dialogRef}
        aria-labelledby={dialogHeadingId}
        onClose={handleDialogClose}
        onPointerDown={(event) => {
          const dialog = dialogRef.current;
          if (!dialog) return;
          pressedOutsideRef.current = isPointerOutsideDialog(
            event.clientX,
            event.clientY,
            dialog
          );
        }}
        onPointerUp={(event) => {
          const dialog = dialogRef.current;
          if (!dialog) return;
          if (
            pressedOutsideRef.current &&
            isPointerOutsideDialog(event.clientX, event.clientY, dialog)
          ) {
            closeCheckoutPreview("backdrop");
          }
          pressedOutsideRef.current = false;
        }}
        className="m-auto w-[min(92vw,30rem)] max-h-[88dvh] overflow-y-auto rounded-3xl border border-[var(--store-border)] bg-[var(--store-card)] p-0 text-[var(--store-ink)] shadow-xl"
      >
        {selectedProduct ? (
          <div className="p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--store-border)] pb-4">
              <div>
                <p className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--store-muted)]">
                  <KindIcon kind={selectedProduct.kind} />
                  <span>{KIND_LABELS[selectedProduct.kind] ?? "Digital Offer"}</span>
                </p>
                <h2
                  id={dialogHeadingId}
                  className="mt-1.5 text-xl font-semibold tracking-tight text-[var(--store-ink)]"
                >
                  {selectedProduct.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => closeCheckoutPreview("close-button")}
                aria-label="Close quick checkout preview"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] text-[var(--store-ink)] transition-colors hover:border-[var(--store-accent)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {selectedProduct.description ? (
                <p className="text-sm leading-relaxed text-[var(--store-muted)]">
                  {selectedProduct.description}
                </p>
              ) : null}

              <div className="flex items-center justify-between rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] px-4 py-3.5">
                <div>
                  <p className="text-xs text-[var(--store-muted)]">
                    Total due to @{workspace.handle}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-xs text-[var(--store-muted)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" aria-hidden="true" />
                    <span>0% TapFlow platform fee</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--store-ink)]">
                    {formatMinorCurrency(selectedProduct.priceMinor, selectedProduct.currency)}
                  </p>
                </div>
              </div>

              <form onSubmit={handlePreviewSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor={emailInputId}
                    className="block text-xs font-semibold text-[var(--store-ink)]"
                  >
                    Email for instant access
                  </label>
                  <input
                    ref={emailInputRef}
                    id={emailInputId}
                    type="email"
                    required
                    autoFocus
                    value={buyerEmail}
                    onChange={(e) => {
                      setBuyerEmail(e.target.value);
                      if (previewConfirmed) setPreviewConfirmed(false);
                    }}
                    placeholder="you@example.com"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 text-sm text-[var(--store-ink)] placeholder:text-[var(--store-muted)]"
                  />
                </div>

                <div>
                  <p className="text-xs font-semibold text-[var(--store-ink)]">
                    Preferred payment rail
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={selectedRail === "upi_direct"}
                      onClick={() => setSelectedRail("upi_direct")}
                      className={
                        selectedRail === "upi_direct"
                          ? "min-h-[44px] rounded-xl border-2 border-[var(--store-accent)] bg-[var(--store-bg)] px-3 text-xs font-semibold text-[var(--store-ink)]"
                          : "min-h-[44px] rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3 text-xs font-medium text-[var(--store-muted)]"
                      }
                    >
                      Direct UPI (0% fee)
                    </button>
                    <button
                      type="button"
                      aria-pressed={selectedRail === "byo_gateway"}
                      onClick={() => setSelectedRail("byo_gateway")}
                      className={
                        selectedRail === "byo_gateway"
                          ? "min-h-[44px] rounded-xl border-2 border-[var(--store-accent)] bg-[var(--store-bg)] px-3 text-xs font-semibold text-[var(--store-ink)]"
                          : "min-h-[44px] rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3 text-xs font-medium text-[var(--store-muted)]"
                      }
                    >
                      Card / Gateway
                    </button>
                  </div>
                </div>

                {previewConfirmed ? (
                  <div className="rounded-2xl border border-verified/35 bg-verified-surface p-4 text-xs text-foreground">
                    <p className="font-semibold text-verified-ink">Quick-checkout preview ready</p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      Delivery preview staged for <span className="font-mono">{buyerEmail}</span>{" "}
                      via{" "}
                      {selectedRail === "upi_direct" ? "Direct UPI (0% fee)" : "BYO Gateway"}.
                    </p>
                  </div>
                ) : null}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => closeCheckoutPreview("cancel")}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--store-border)] px-5 text-sm font-medium text-[var(--store-ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[var(--store-accent)] px-5 text-sm font-semibold text-[var(--store-accent-fg)] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
                  >
                    {previewConfirmed ? "Done" : "Preview Checkout"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
