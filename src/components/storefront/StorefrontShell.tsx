"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Gift,
  Sparkles,
  Star,
  Tag,
  Users,
  Video,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import { BrandMark } from "@/components/brand/BrandLogo";
import { BookingSlotPicker } from "./BookingSlotPicker";
import { StorefrontSocialBar } from "./StorefrontSocialBar";
import { resolveStorefrontVisualClasses } from "./storefront-visuals";
import type {
  PublicGatewayRailType,
  PublicPaymentCapabilities,
  PublicReviewDto,
  PublicStorefrontLeadMagnetCard,
  PublicStorefrontProduct,
  PublicStorefrontWorkspace,
} from "@/modules/storefront/queries";
import { normalizeStoreSettings } from "@/modules/storefront/settings";
import { resolveThemeVariables } from "@/modules/storefront/themes";

interface StorefrontShellProps {
  workspace: PublicStorefrontWorkspace;
  products: PublicStorefrontProduct[];
  leadMagnets?: PublicStorefrontLeadMagnetCard[];
  paymentCapabilities?: PublicPaymentCapabilities;
  reviews?: PublicReviewDto[];
  allowSandboxFallback?: boolean;
  previewMode?: boolean;
  previewDesktop?: boolean;
}

type CheckoutRailOption = "upi_direct" | "sandbox_test" | PublicGatewayRailType;

interface UpiPendingOrderState {
  orderId: string;
  accessToken: string;
  grossMinor: number;
  currency: string;
  upiUri: string;
  upiQrSvg: string;
  utrSubmitted: string | null;
}

const KIND_LABELS: Record<string, string> = {
  digital: "Digital Download",
  booking_1on1: "1:1 Session",
  webinar: "Live Webinar",
  course: "Cohort / Course",
  community: "Community",
  link: "Featured Link",
};

const GATEWAY_LABELS: Record<PublicGatewayRailType, string> = {
  razorpay_byo: "Razorpay",
  cashfree_byo: "Cashfree",
  stripe_byo: "Stripe",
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

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

function isSafeImageUrl(url: string | null): url is string {
  if (!url) return false;
  return (
    url.startsWith("https://") ||
    (url.startsWith("/") && !url.startsWith("//")) ||
    SAFE_RASTER_DATA_URI_RE.test(url)
  );
}

function normalizeAttributionChannel(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return cleaned.length >= 2 ? cleaned : "direct";
}

function computeDiscountedBumpMinor(
  bumpProduct: PublicStorefrontProduct,
  discountBps: number | undefined
): number {
  const safeBps = typeof discountBps === "number" ? Math.max(0, Math.min(10_000, discountBps)) : 0;
  const discount = Math.floor((bumpProduct.priceMinor * safeBps) / 10_000);
  return bumpProduct.priceMinor - discount;
}

export function StorefrontShell({
  workspace,
  products,
  leadMagnets = [],
  paymentCapabilities,
  reviews = [],
  allowSandboxFallback = false,
  previewMode = false,
  previewDesktop = false,
}: StorefrontShellProps) {
  const router = useRouter();
  const themeVars = resolveThemeVariables(workspace.themeConfigJson);
  const layoutMode = workspace.themeConfigJson?.layout === "bento_pro" ? "bento_pro" : "list";
  const HeadingTag = previewMode ? "h2" : "h1";
  const MainTag = previewMode ? "div" : "main";

  const availableLiveRails = useMemo(() => {
    const rails: Array<{ railType: CheckoutRailOption; label: string }> = [];
    if (paymentCapabilities?.hasUpi) {
      rails.push({ railType: "upi_direct", label: "Direct UPI (0% Fee)" });
    }
    if (paymentCapabilities?.hasSandbox || allowSandboxFallback) {
      rails.push({ railType: "sandbox_test", label: "Sandbox Instant Test" });
    }
    if (paymentCapabilities?.hasGateway && paymentCapabilities.gatewayRailType) {
      const gwType = paymentCapabilities.gatewayRailType;
      rails.push({
        railType: gwType,
        label: `Card / ${GATEWAY_LABELS[gwType]}`,
      });
    }
    return rails;
  }, [paymentCapabilities, allowSandboxFallback]);

  const storeSettings = useMemo(
    () => normalizeStoreSettings(workspace.storeSettingsJson),
    [workspace.storeSettingsJson]
  );
  const visuals = useMemo(
    () => resolveStorefrontVisualClasses(workspace.themeConfigJson, themeVars),
    [workspace.themeConfigJson, themeVars]
  );

  const [sensitiveAccepted, setSensitiveAccepted] = useState(false);
  const viewTrackedRef = useRef(false);

  const [selectedProduct, setSelectedProduct] = useState<PublicStorefrontProduct | null>(null);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerStateCode, setBuyerStateCode] = useState("");
  const [buyerGstin, setBuyerGstin] = useState("");
  const [pwywMajor, setPwywMajor] = useState("");
  const [includeBump, setIncludeBump] = useState(false);
  const [bookingStartsAt, setBookingStartsAt] = useState<string | null>(null);
  const [bookingDurationMinutes, setBookingDurationMinutes] = useState<number | null>(null);

  const [previewRail, setPreviewRail] = useState<"upi_direct" | "byo_gateway">("upi_direct");
  const [liveRail, setLiveRail] = useState<CheckoutRailOption>("upi_direct");
  const [previewConfirmed, setPreviewConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [upiPending, setUpiPending] = useState<UpiPendingOrderState | null>(null);
  const [utrInput, setUtrInput] = useState("");
  const [utrSubmitting, setUtrSubmitting] = useState(false);
  const [utrError, setUtrError] = useState<string | null>(null);
  const [secretTokenFromUrl, setSecretTokenFromUrl] = useState<string | null>(null);
  const [couponCodeInput, setCouponCodeInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountMinor: number;
    finalMinor: number;
    discountLabel: string;
  } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const pressedOutsideRef = useRef(false);
  const attrTrackedRef = useRef(false);

  const dialogHeadingId = useId();
  const emailInputId = useId();
  const phoneInputId = useId();
  const pwywInputId = useId();
  const couponInputId = useId();
  const stateInputId = useId();
  const gstinInputId = useId();
  const utrInputId = useId();
  const proofWallHeadingId = useId();

  // Capture first-party attribution cookie when landing on a live storefront with UTM / ref / kw params.
  useEffect(() => {
    if (previewMode || attrTrackedRef.current) return;
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (!viewTrackedRef.current) {
      viewTrackedRef.current = true;
      const detectedChannel =
        params.get("utm_source")?.trim() ||
        (params.get("kw")?.trim() ? "keyword" : params.get("ref")?.trim() ? "referral" : "direct");
      void fetch("/api/storefront/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          workspaceId: workspace.id,
          eventName: "storefront_view",
          sourceChannel: detectedChannel.toLowerCase().slice(0, 32),
        }),
      }).catch(() => undefined);
    }

    const secretParam = params.get("secretToken") ?? params.get("secret");
    if (secretParam?.trim()) {
      setSecretTokenFromUrl(secretParam.trim());
    }
    const couponParam = params.get("coupon")?.trim();
    if (couponParam) {
      setCouponCodeInput(couponParam.toUpperCase());
    }

    const utmSource = params.get("utm_source")?.trim() ?? "";
    const refParam = params.get("ref")?.trim() ?? "";
    const kwParam = params.get("kw")?.trim() ?? "";
    if (!utmSource && !refParam && !kwParam) return;

    attrTrackedRef.current = true;
    const sourceChannel = normalizeAttributionChannel(
      utmSource || (kwParam ? "keyword" : "referral")
    );
    const postOrKeywordRef = (kwParam || refParam || params.get("utm_campaign") || "").trim() || null;
    const utmJson: Record<string, string> = {};
    for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref", "kw"]) {
      const val = params.get(key)?.trim();
      if (val) utmJson[key] = val;
    }

    void fetch("/api/attribution/touch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: workspace.id,
        sourceChannel,
        postOrKeywordRef,
        utmJson,
      }),
    }).catch(() => undefined);
  }, [previewMode, workspace.id]);

  function openCheckoutDialog(product: PublicStorefrontProduct) {
    if (!previewMode) {
      void fetch("/api/storefront/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          workspaceId: workspace.id,
          eventName: "offer_click",
          productId: product.id,
        }),
      }).catch(() => undefined);
    }
    setPreviewConfirmed(false);
    setCheckoutError(null);
    setUpiPending(null);
    setUtrInput("");
    setUtrError(null);
    setIncludeBump(false);
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponBusy(false);
    setBookingStartsAt(null);
    setBookingDurationMinutes(null);
    if (product.pwywMinMinor != null) {
      const suggestedMinor = Math.max(product.priceMinor, product.pwywMinMinor);
      setPwywMajor((suggestedMinor / 100).toFixed(suggestedMinor % 100 === 0 ? 0 : 2));
    } else {
      setPwywMajor("");
    }
    if (!previewMode && availableLiveRails.length > 0) {
      setLiveRail(availableLiveRails[0].railType);
    }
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

  function closeCheckoutDialog(reason = "dismiss") {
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
    setCheckoutError(null);
    setUpiPending(null);
    setUtrError(null);
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponBusy(false);
    setBookingStartsAt(null);
    setBookingDurationMinutes(null);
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

  const activeBumpProduct = useMemo(() => {
    if (!selectedProduct?.bumpProductId) return null;
    return products.find((p) => p.id === selectedProduct.bumpProductId) ?? null;
  }, [selectedProduct, products]);

  const activeBumpMinor = useMemo(() => {
    if (!selectedProduct || !activeBumpProduct) return 0;
    return computeDiscountedBumpMinor(activeBumpProduct, selectedProduct.bumpDiscountBps);
  }, [selectedProduct, activeBumpProduct]);

  const parsedPwywMinor = useMemo(() => {
    if (selectedProduct?.pwywMinMinor == null) return null;
    const num = Number(pwywMajor);
    if (!Number.isFinite(num) || num < 0) return selectedProduct.pwywMinMinor;
    return Math.round(num * 100);
  }, [selectedProduct, pwywMajor]);

  const baseSubtotalMinor = useMemo(() => {
    if (!selectedProduct) return 0;
    const baseUnit =
      parsedPwywMinor !== null ? Math.max(parsedPwywMinor, 0) : selectedProduct.priceMinor;
    return baseUnit + (includeBump && activeBumpProduct ? activeBumpMinor : 0);
  }, [selectedProduct, parsedPwywMinor, includeBump, activeBumpProduct, activeBumpMinor]);

  const displayedTotalMinor = useMemo(() => {
    if (!appliedCoupon) return baseSubtotalMinor;
    return Math.max(0, baseSubtotalMinor - appliedCoupon.discountMinor);
  }, [baseSubtotalMinor, appliedCoupon]);

  async function handleApplyCoupon() {
    if (!selectedProduct || couponBusy) return;
    const cleanCode = couponCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setCouponError("Enter a promo code to apply.");
      return;
    }
    setCouponError(null);
    setCouponBusy(true);
    try {
      const res = await fetch("/api/checkout/coupon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          productId: selectedProduct.id,
          code: cleanCode,
          includeBump: Boolean(includeBump && activeBumpProduct),
          secretToken: secretTokenFromUrl || undefined,
          pwywCustomMinor:
            selectedProduct.pwywMinMinor != null ? parsedPwywMinor : undefined,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        coupon?: {
          code: string;
          discountMinor: number;
          finalMinor: number;
          discountLabel: string;
        };
      };
      if (!res.ok || !json.coupon) {
        setAppliedCoupon(null);
        setCouponError(json.error ?? "Promo code could not be applied.");
        return;
      }
      setCouponCodeInput(json.coupon.code);
      setAppliedCoupon(json.coupon);
    } catch {
      setCouponError("Unable to validate promo code right now.");
    } finally {
      setCouponBusy(false);
    }
  }

  function handlePreviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (previewConfirmed) {
      closeCheckoutDialog("confirmed");
      return;
    }
    if (!buyerEmail.trim()) return;
    setPreviewConfirmed(true);
  }

  async function handleLiveCheckoutSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct || submitting) return;
    if (availableLiveRails.length === 0) {
      setCheckoutError("This creator has not activated a live payment rail yet.");
      return;
    }

    if (
      selectedProduct.pwywMinMinor != null &&
      (parsedPwywMinor === null || parsedPwywMinor < selectedProduct.pwywMinMinor)
    ) {
      setCheckoutError(
        `Please enter at least ${formatMinorCurrency(selectedProduct.pwywMinMinor, selectedProduct.currency)}.`
      );
      return;
    }

    setCheckoutError(null);
    setSubmitting(true);

    try {
      const checkoutRes = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          productId: selectedProduct.id,
          buyerEmail: buyerEmail.trim(),
          buyerPhone: buyerPhone.trim() || undefined,
          railType: liveRail,
          includeBump: Boolean(includeBump && activeBumpProduct),
          secretToken: secretTokenFromUrl || undefined,
          pwywCustomMinor:
            selectedProduct.pwywMinMinor != null ? parsedPwywMinor : undefined,
          buyerStateCode: buyerStateCode.trim().toUpperCase() || undefined,
          buyerGstin: buyerGstin.trim().toUpperCase() || undefined,
          bookingStartsAt:
            selectedProduct.kind === "booking_1on1" ? bookingStartsAt : undefined,
          bookingDurationMinutes:
            selectedProduct.kind === "booking_1on1" ? bookingDurationMinutes : undefined,
          couponCode: appliedCoupon?.code || undefined,
        }),
      });

      const checkoutJson = (await checkoutRes.json()) as {
        error?: string;
        accessToken?: string;
        autoSettled?: boolean;
        order?: { id: string; grossMinor: number; currency: string; status: string };
        paymentInit?: {
          mode: string;
          upiUri?: string;
          upiQrSvg?: string;
        };
      };

      if (!checkoutRes.ok || !checkoutJson.order || !checkoutJson.accessToken) {
        setCheckoutError(checkoutJson.error ?? "Unable to start checkout.");
        return;
      }

      const orderId = checkoutJson.order.id;
      const accessToken = checkoutJson.accessToken;

      if (checkoutJson.autoSettled || checkoutJson.order.status === "paid") {
        closeCheckoutDialog("paid");
        router.push(`/orders/${orderId}?access=${encodeURIComponent(accessToken)}`);
        return;
      }

      if (liveRail === "sandbox_test") {
        const confirmRes = await fetch("/api/checkout/sandbox-confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId, accessToken }),
        });
        const confirmJson = (await confirmRes.json()) as { error?: string };
        if (!confirmRes.ok) {
          setCheckoutError(confirmJson.error ?? "Sandbox payment confirmation failed.");
          return;
        }
        closeCheckoutDialog("paid");
        router.push(`/orders/${orderId}?access=${encodeURIComponent(accessToken)}`);
        return;
      }

      if (
        liveRail === "upi_direct" &&
        checkoutJson.paymentInit?.upiUri &&
        checkoutJson.paymentInit?.upiQrSvg
      ) {
        setUpiPending({
          orderId,
          accessToken,
          grossMinor: checkoutJson.order.grossMinor,
          currency: checkoutJson.order.currency,
          upiUri: checkoutJson.paymentInit.upiUri,
          upiQrSvg: checkoutJson.paymentInit.upiQrSvg,
          utrSubmitted: null,
        });
        return;
      }

      closeCheckoutDialog("redirect");
      router.push(`/orders/${orderId}?access=${encodeURIComponent(accessToken)}`);
    } catch {
      setCheckoutError("Network error while starting checkout. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUtrSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!upiPending || utrSubmitting) return;
    setUtrError(null);
    setUtrSubmitting(true);

    try {
      const res = await fetch("/api/checkout/upi-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: upiPending.orderId,
          buyerEmail: buyerEmail.trim(),
          utrReference: utrInput.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string; utrReference?: string };
      if (!res.ok) {
        setUtrError(json.error ?? "Invalid UTR reference.");
        return;
      }
      setUpiPending({
        ...upiPending,
        utrSubmitted: json.utrReference ?? utrInput.trim(),
      });
    } catch {
      setUtrError("Unable to submit UTR proof right now.");
    } finally {
      setUtrSubmitting(false);
    }
  }

  const containerWidthClass = layoutMode === "bento_pro" ? "max-w-3xl" : "max-w-xl";
  const showSensitiveGate =
    storeSettings.sensitiveWarning && !previewMode && !sensitiveAccepted;
  const isPinnedFooter = !previewMode && storeSettings.footerPosition === "pinned";
  const headerStyle = visuals.appearance.headerStyle;
  const bannerBgHex = visuals.appearance.bannerColorHex;

  const avatarNode = isSafeImageUrl(workspace.avatarUrl) ? (
    <img
      src={workspace.avatarUrl}
      alt={workspace.displayName}
      width={80}
      height={80}
      className={
        headerStyle === "banner"
          ? "h-20 w-20 rounded-full border-4 border-[var(--store-bg)] object-cover shadow-xs"
          : "h-20 w-20 rounded-full border border-[var(--store-border)] object-cover"
      }
    />
  ) : (
    <div
      aria-hidden="true"
      className={
        headerStyle === "banner"
          ? "flex h-20 w-20 items-center justify-center rounded-full border-4 border-[var(--store-bg)] bg-[var(--store-accent)] text-xl font-semibold text-[var(--store-accent-fg)] shadow-xs"
          : "flex h-20 w-20 items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-accent)] text-xl font-semibold text-[var(--store-accent-fg)]"
      }
    >
      {getCreatorInitials(workspace.displayName)}
    </div>
  );

  return (
    <div
      style={visuals.surfaceStyle}
      className={
        previewMode
          ? `min-h-[540px] rounded-[22px] text-[var(--store-ink)] transition-colors duration-150 ${visuals.fontClass} ${visuals.surfaceAnimationClass}`
          : `min-h-dvh text-[var(--store-ink)] transition-colors duration-150 ${visuals.fontClass} ${visuals.surfaceAnimationClass} ${isPinnedFooter ? "pb-24" : ""}`
      }
    >
      <div
        className={
          previewMode
            ? `mx-auto ${containerWidthClass} px-4 pb-10 pt-6`
            : `mx-auto ${containerWidthClass} px-4 pb-16 pt-10 sm:px-6 sm:pt-14`
        }
      >
        {headerStyle === "banner" ? (
          <header className="flex flex-col items-center text-center">
            <div
              aria-hidden="true"
              style={
                bannerBgHex
                  ? {
                      background: `linear-gradient(135deg, ${bannerBgHex} 0%, color-mix(in oklch, ${bannerBgHex} 65%, var(--store-bg)) 100%)`,
                    }
                  : {
                      background:
                        "linear-gradient(135deg, var(--store-accent) 0%, color-mix(in oklch, var(--store-accent) 55%, var(--store-bg)) 100%)",
                    }
              }
              className="h-28 w-full rounded-3xl border border-[var(--store-border)] sm:h-32"
            />
            <div className="-mt-10">{avatarNode}</div>
            <div className="mt-3 inline-flex items-center rounded-full border border-[var(--store-border)] bg-[var(--store-card)] px-3.5 py-1 text-xs">
              <span className="font-mono font-medium text-[var(--store-ink)]">
                @{workspace.handle}
              </span>
            </div>
            <HeadingTag
              style={visuals.headingFontStyle}
              className={`mt-3 text-3xl text-[var(--store-ink)] sm:text-4xl ${visuals.headingFontClass}`}
            >
              {workspace.displayName}
            </HeadingTag>
            {workspace.bio ? (
              <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[var(--store-muted)] sm:text-base">
                {workspace.bio}
              </p>
            ) : null}
            <StorefrontSocialBar
              socialLinks={storeSettings.socialLinks}
              socialStyle={visuals.appearance.socialStyle}
            />
            {previewMode && storeSettings.sensitiveWarning ? (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--store-border)] bg-[var(--store-card)] px-3 py-1 text-[11px] font-medium text-[var(--store-muted)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>18+ Sensitive notice active for visitors</span>
              </p>
            ) : null}
          </header>
        ) : headerStyle === "split" ? (
          <header className="rounded-3xl border border-[var(--store-border)] bg-[var(--store-card)]/90 p-5 text-left sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="shrink-0">{avatarNode}</div>
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] px-3 py-0.5 text-xs">
                  <span className="font-mono font-medium text-[var(--store-ink)]">
                    @{workspace.handle}
                  </span>
                </div>
                <HeadingTag
                  style={visuals.headingFontStyle}
                  className={`mt-2 text-2xl text-[var(--store-ink)] sm:text-3xl ${visuals.headingFontClass}`}
                >
                  {workspace.displayName}
                </HeadingTag>
                {workspace.bio ? (
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--store-muted)]">
                    {workspace.bio}
                  </p>
                ) : null}
                <StorefrontSocialBar
                  socialLinks={storeSettings.socialLinks}
                  socialStyle={visuals.appearance.socialStyle}
                  align="start"
                />
              </div>
            </div>
            {previewMode && storeSettings.sensitiveWarning ? (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] px-3 py-1 text-[11px] font-medium text-[var(--store-muted)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>18+ Sensitive notice active for visitors</span>
              </p>
            ) : null}
          </header>
        ) : (
          <header className="flex flex-col items-center text-center">
            {avatarNode}

            <div className="mt-4 inline-flex items-center rounded-full border border-[var(--store-border)] bg-[var(--store-card)] px-3.5 py-1 text-xs">
              <span className="font-mono font-medium text-[var(--store-ink)]">
                @{workspace.handle}
              </span>
            </div>

            <HeadingTag
              style={visuals.headingFontStyle}
              className={`mt-4 text-3xl text-[var(--store-ink)] sm:text-4xl ${visuals.headingFontClass}`}
            >
              {workspace.displayName}
            </HeadingTag>

            {workspace.bio ? (
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--store-muted)] sm:text-base">
                {workspace.bio}
              </p>
            ) : null}

            <StorefrontSocialBar
              socialLinks={storeSettings.socialLinks}
              socialStyle={visuals.appearance.socialStyle}
            />

            {previewMode && storeSettings.sensitiveWarning ? (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--store-border)] bg-[var(--store-card)] px-3 py-1 text-[11px] font-medium text-[var(--store-muted)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>18+ Sensitive notice active for visitors</span>
              </p>
            ) : null}
          </header>
        )}

        <MainTag className="mt-10 space-y-12">
          {showSensitiveGate ? (
            <section
              aria-label="Sensitive content confirmation"
              className="rounded-3xl border border-[var(--store-border)] bg-[var(--store-card)] p-6 text-center shadow-xs sm:p-8"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] text-[var(--store-accent)]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className={`mt-4 text-xl text-[var(--store-ink)] ${visuals.headingFontClass}`}>
                Creator content notice (18+)
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--store-muted)]">
                @{workspace.handle} enabled an age and content notice for this storefront.
                Confirm before viewing offers or starting checkout.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSensitiveAccepted(true)}
                  className={`inline-flex min-h-[44px] items-center justify-center bg-[var(--store-accent)] px-5 text-sm font-semibold text-[var(--store-accent-fg)] transition-opacity hover:opacity-90 ${visuals.pillRadiusClass}`}
                >
                  I understand, view storefront
                </button>
                <Link
                  href="/"
                  className={`inline-flex min-h-[44px] items-center justify-center border border-[var(--store-border)] bg-[var(--store-bg)] px-5 text-sm font-medium text-[var(--store-ink)] hover:border-[var(--store-accent)] ${visuals.pillRadiusClass}`}
                >
                  Leave page
                </Link>
              </div>
            </section>
          ) : products.length === 0 && leadMagnets.length === 0 ? (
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
            <>
              {leadMagnets.length > 0 ? (
                <section aria-label="Freebies and giveaways" className="space-y-3">
                  {leadMagnets.map((lm) => (
                    <article
                      key={lm.id}
                      className={`p-5 transition-colors hover:border-[var(--store-accent)] sm:p-6 ${visuals.cardClass}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 border border-[var(--store-border)] bg-[var(--store-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--store-ink)] ${visuals.pillRadiusClass}`}
                        >
                          {lm.campaignType === "giveaway" ? (
                            <Gift className="h-3.5 w-3.5 text-[var(--store-accent)]" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-[var(--store-accent)]" aria-hidden="true" />
                          )}
                          <span>
                            {lm.campaignType === "giveaway" ? "Giveaway" : "Free Resource"}
                          </span>
                        </span>
                        <span className="font-mono text-xs font-semibold text-[var(--store-accent)]">
                          Free · {lm.entriesCount} joined
                        </span>
                      </div>

                      <h3
                        style={visuals.headingFontStyle}
                        className={`mt-3 text-lg text-[var(--store-ink)] ${visuals.headingFontClass}`}
                      >
                        {lm.title}
                      </h3>
                      {lm.description ? (
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--store-muted)]">
                          {lm.description}
                        </p>
                      ) : null}

                      <div className="mt-4">
                        <Link
                          href={`/g/@${workspace.handle}/${lm.slug}`}
                          className={
                            visuals.appearance.buttonFill === "outline"
                              ? `inline-flex min-h-[44px] w-full items-center justify-center gap-2 border-2 border-[var(--store-accent)] bg-transparent px-4 text-sm font-semibold text-[var(--store-accent)] transition-colors hover:bg-[var(--store-accent)] hover:text-[var(--store-accent-fg)] ${visuals.buttonRadiusClass}`
                              : `inline-flex min-h-[44px] w-full items-center justify-center gap-2 bg-[var(--store-accent)] px-4 text-sm font-semibold text-[var(--store-accent-fg)] transition-opacity hover:opacity-90 ${visuals.buttonRadiusClass}`
                          }
                        >
                          <span>{lm.buttonText || lm.rewardLabel}</span>
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  ))}
                </section>
              ) : null}

              {products.length > 0 ? (
            <div
              className={
                (!previewMode || previewDesktop) && layoutMode === "bento_pro"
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
                    className={isFeaturedBento ? visuals.featuredCardClass : visuals.cardClass}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[var(--store-muted)]">
                          <KindIcon kind={product.kind} />
                          <span>{kindLabel}</span>
                        </span>
                        <h2
                          style={visuals.headingFontStyle}
                          className={`mt-2 text-lg leading-snug text-[var(--store-ink)] ${visuals.headingFontClass}`}
                        >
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
                        onClick={() => openCheckoutDialog(product)}
                        aria-label={`Open quick checkout: ${product.title}`}
                        className={visuals.ctaButtonClass}
                      >
                        <span>{previewMode ? "Open quick checkout" : "Get instant access"}</span>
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
              ) : null}
            </>
          )}

          {!showSensitiveGate && reviews.length > 0 ? (
            <section aria-labelledby={proofWallHeadingId} className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2
                  id={proofWallHeadingId}
                  className="text-lg font-semibold tracking-tight text-[var(--store-ink)]"
                >
                  Verified Buyer Reviews
                </h2>
                <span className="font-mono text-xs text-[var(--store-muted)] tabular-nums">
                  {reviews.length} verified
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {reviews.map((review) => (
                  <article
                    key={review.id}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--store-border)] bg-[var(--store-card)] p-4"
                  >
                    <div>
                      <div className="flex items-center gap-1 text-[var(--store-accent)]">
                        <span className="sr-only">{review.rating} out of 5 stars</span>
                        {Array.from({ length: 5 }).map((_, starIdx) => (
                          <Star
                            key={starIdx}
                            className={
                              starIdx < review.rating
                                ? "h-3.5 w-3.5 fill-current"
                                : "h-3.5 w-3.5 opacity-25"
                            }
                            aria-hidden="true"
                          />
                        ))}
                      </div>

                      <p className="mt-2.5 text-sm leading-relaxed text-[var(--store-ink)]">
                        &ldquo;{review.quote}&rdquo;
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--store-border)] pt-2.5 text-xs text-[var(--store-muted)]">
                      <span className="font-mono font-medium">{review.maskedBuyer}</span>
                      <span className="rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] px-2.5 py-0.5 font-medium">
                        {review.productTitle}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </MainTag>

        <footer
          className={
            isPinnedFooter
              ? "fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-1 border-t border-[var(--store-border)] bg-[var(--store-card)]/95 px-4 py-2 text-center text-xs text-[var(--store-muted)] backdrop-blur-xs"
              : "mt-14 flex flex-col items-center gap-2 border-t border-[var(--store-border)] pt-6 text-center text-xs text-[var(--store-muted)]"
          }
        >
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
            closeCheckoutDialog("backdrop");
          }
          pressedOutsideRef.current = false;
        }}
        className="m-auto w-[min(92vw,31rem)] max-h-[88dvh] overflow-y-auto rounded-3xl border border-[var(--store-border)] bg-[var(--store-card)] p-0 text-[var(--store-ink)] shadow-xl"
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
                onClick={() => closeCheckoutDialog("close-button")}
                aria-label="Close quick checkout preview"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] text-[var(--store-ink)] transition-colors hover:border-[var(--store-accent)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {previewMode ? (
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
                  {selectedProduct.kind === "booking_1on1" ? (
                    <BookingSlotPicker
                      handle={workspace.handle}
                      productId={selectedProduct.id}
                      selectedStartsAt={bookingStartsAt}
                      onSelect={(startsAtIso, durationMins) => {
                        setBookingStartsAt(startsAtIso);
                        setBookingDurationMinutes(durationMins);
                      }}
                    />
                  ) : null}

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
                        aria-pressed={previewRail === "upi_direct"}
                        onClick={() => setPreviewRail("upi_direct")}
                        className={
                          previewRail === "upi_direct"
                            ? "min-h-[44px] rounded-xl border-2 border-[var(--store-accent)] bg-[var(--store-bg)] px-3 text-xs font-semibold text-[var(--store-ink)]"
                            : "min-h-[44px] rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3 text-xs font-medium text-[var(--store-muted)]"
                        }
                      >
                        Direct UPI (0% fee)
                      </button>
                      <button
                        type="button"
                        aria-pressed={previewRail === "byo_gateway"}
                        onClick={() => setPreviewRail("byo_gateway")}
                        className={
                          previewRail === "byo_gateway"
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
                        {previewRail === "upi_direct" ? "Direct UPI (0% fee)" : "BYO Gateway"}.
                      </p>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => closeCheckoutDialog("cancel")}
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
            ) : upiPending ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] p-4 text-center">
                  <p className="text-xs font-medium text-[var(--store-muted)]">
                    Amount-locked UPI payment to @{workspace.handle}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[var(--store-ink)]">
                    {formatMinorCurrency(upiPending.grossMinor, upiPending.currency)}
                  </p>

                  <div className="mt-4 flex justify-center">
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(upiPending.upiQrSvg)}`}
                      alt="UPI Payment QR Code"
                      width={196}
                      height={196}
                      className="h-48 w-48 rounded-xl border border-[var(--store-border)] bg-white p-2"
                    />
                  </div>

                  <a
                    href={upiPending.upiUri}
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--store-accent)] px-5 text-sm font-semibold text-[var(--store-accent-fg)]"
                  >
                    <span>
                      Pay {formatMinorCurrency(upiPending.grossMinor, upiPending.currency)} via UPI App
                    </span>
                    <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>

                {upiPending.utrSubmitted ? (
                  <div
                    aria-live="polite"
                    className="rounded-2xl border border-verified/35 bg-verified-surface p-4 text-xs text-foreground"
                  >
                    <p className="font-semibold text-verified-ink">
                      UTR Proof Recorded — Awaiting Creator Verification
                    </p>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      Reference <span className="font-mono font-semibold">{upiPending.utrSubmitted}</span>{" "}
                      has been attached to order <span className="font-mono">{upiPending.orderId}</span>.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleUtrSubmit} className="space-y-3">
                    <div>
                      <label
                        htmlFor={utrInputId}
                        className="block text-xs font-semibold text-[var(--store-ink)]"
                      >
                        Enter 12-digit UTR Reference after paying
                      </label>
                      <input
                        id={utrInputId}
                        type="text"
                        required
                        minLength={12}
                        maxLength={22}
                        value={utrInput}
                        onChange={(e) => setUtrInput(e.target.value)}
                        placeholder="e.g. 426819044123"
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 font-mono text-sm text-[var(--store-ink)] placeholder:text-[var(--store-muted)]"
                      />
                    </div>

                    {utrError ? (
                      <p role="alert" className="text-xs font-medium text-red-600">
                        {utrError}
                      </p>
                    ) : null}

                    <button
                      type="submit"
                      disabled={utrSubmitting}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-bg)] px-5 text-sm font-semibold text-[var(--store-ink)] transition-colors hover:border-[var(--store-accent)] disabled:opacity-60"
                    >
                      {utrSubmitting ? "Submitting UTR..." : "Submit UTR Reference"}
                    </button>
                  </form>
                )}

                <div className="pt-1">
                  <Link
                    href={`/orders/${upiPending.orderId}?access=${encodeURIComponent(upiPending.accessToken)}`}
                    onClick={() => closeCheckoutDialog("order-link")}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--store-ink)] px-5 text-sm font-semibold text-[var(--store-bg)]"
                  >
                    <span>View Order &amp; GST Invoice</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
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
                      <span>
                        0% TapFlow fee
                        {selectedProduct.taxRateBps && selectedProduct.taxRateBps > 0
                          ? ` · Incl. ${(selectedProduct.taxRateBps / 100).toFixed(0)}% GST`
                          : ""}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    {appliedCoupon && appliedCoupon.discountMinor > 0 ? (
                      <p className="font-mono text-xs line-through tabular-nums text-[var(--store-muted)]">
                        {formatMinorCurrency(baseSubtotalMinor, selectedProduct.currency)}
                      </p>
                    ) : null}
                    <p className="font-mono text-2xl font-semibold tabular-nums text-[var(--store-ink)]">
                      {formatMinorCurrency(displayedTotalMinor, selectedProduct.currency)}
                    </p>
                    {appliedCoupon ? (
                      <p className="mt-0.5 font-mono text-[11px] font-semibold text-verified">
                        {appliedCoupon.code} · {appliedCoupon.discountLabel}
                      </p>
                    ) : null}
                  </div>
                </div>

                <form onSubmit={handleLiveCheckoutSubmit} className="space-y-4">
                  {selectedProduct.pwywMinMinor != null ? (
                    <div>
                      <label
                        htmlFor={pwywInputId}
                        className="block text-xs font-semibold text-[var(--store-ink)]"
                      >
                        Name your price ({selectedProduct.currency}, min{" "}
                        {formatMinorCurrency(
                          selectedProduct.pwywMinMinor,
                          selectedProduct.currency
                        )}
                        )
                      </label>
                      <input
                        id={pwywInputId}
                        type="number"
                        step="0.01"
                        min={selectedProduct.pwywMinMinor / 100}
                        required
                        value={pwywMajor}
                        onChange={(e) => {
                          setPwywMajor(e.target.value);
                          setAppliedCoupon(null);
                        }}
                        className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 font-mono text-sm tabular-nums text-[var(--store-ink)]"
                      />
                    </div>
                  ) : null}

                  {activeBumpProduct ? (
                    <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] p-3.5">
                      <input
                        type="checkbox"
                        checked={includeBump}
                        onChange={(e) => {
                          setIncludeBump(e.target.checked);
                          setAppliedCoupon(null);
                        }}
                        className="mt-0.5 h-5 w-5 shrink-0 rounded border-[var(--store-border)] accent-[var(--store-accent)]"
                      />
                      <span className="text-xs leading-relaxed">
                        <span className="block font-semibold text-[var(--store-ink)]">
                          Add {activeBumpProduct.title} (+
                          <span className="font-mono tabular-nums">
                            {formatMinorCurrency(activeBumpMinor, activeBumpProduct.currency)}
                          </span>
                          )
                        </span>
                        {activeBumpProduct.description ? (
                          <span className="mt-0.5 block text-[var(--store-muted)]">
                            {activeBumpProduct.description}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  ) : null}

                  {selectedProduct.kind === "booking_1on1" ? (
                    <BookingSlotPicker
                      handle={workspace.handle}
                      productId={selectedProduct.id}
                      selectedStartsAt={bookingStartsAt}
                      onSelect={(startsAtIso, durationMins) => {
                        setBookingStartsAt(startsAtIso);
                        setBookingDurationMinutes(durationMins);
                      }}
                    />
                  ) : null}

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
                      autoComplete="email"
                      value={buyerEmail}
                      onChange={(e) => setBuyerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 text-sm text-[var(--store-ink)] placeholder:text-[var(--store-muted)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={phoneInputId}
                      className="block text-xs font-semibold text-[var(--store-ink)]"
                    >
                      Phone / WhatsApp (optional)
                    </label>
                    <input
                      id={phoneInputId}
                      type="tel"
                      autoComplete="tel"
                      value={buyerPhone}
                      onChange={(e) => setBuyerPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 text-sm text-[var(--store-ink)] placeholder:text-[var(--store-muted)]"
                    />
                  </div>

                  <details className="rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 py-2.5">
                    <summary className="cursor-pointer py-1.5 text-xs font-semibold text-[var(--store-ink)]">
                      GST Invoice Details (optional)
                    </summary>
                    <div className="mt-2.5 grid grid-cols-1 gap-3 pb-1 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={stateInputId}
                          className="block text-xs font-medium text-[var(--store-muted)]"
                        >
                          State Code (2-letter)
                        </label>
                        <input
                          id={stateInputId}
                          type="text"
                          maxLength={2}
                          value={buyerStateCode}
                          onChange={(e) => setBuyerStateCode(e.target.value.toUpperCase())}
                          placeholder="KA"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-card)] px-3 font-mono text-sm uppercase text-[var(--store-ink)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={gstinInputId}
                          className="block text-xs font-medium text-[var(--store-muted)]"
                        >
                          Buyer GSTIN
                        </label>
                        <input
                          id={gstinInputId}
                          type="text"
                          maxLength={15}
                          value={buyerGstin}
                          onChange={(e) => setBuyerGstin(e.target.value.toUpperCase())}
                          placeholder="29ABCDE1234F1Z5"
                          className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--store-border)] bg-[var(--store-card)] px-3 font-mono text-sm uppercase text-[var(--store-ink)]"
                        />
                      </div>
                    </div>
                  </details>

                  <div className="rounded-2xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3.5 py-3">
                    <label
                      htmlFor={couponInputId}
                      className="flex items-center gap-1.5 text-xs font-semibold text-[var(--store-ink)]"
                    >
                      <Tag className="h-3.5 w-3.5 text-[var(--store-accent)]" aria-hidden="true" />
                      <span>Promo / Discount Code (optional)</span>
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input
                        id={couponInputId}
                        type="text"
                        value={couponCodeInput}
                        onChange={(e) => {
                          setCouponCodeInput(e.target.value.toUpperCase());
                          if (appliedCoupon && e.target.value.toUpperCase() !== appliedCoupon.code) {
                            setAppliedCoupon(null);
                          }
                          setCouponError(null);
                        }}
                        placeholder="e.g. LAUNCH20"
                        maxLength={32}
                        className="min-h-[44px] min-w-[140px] flex-1 rounded-xl border border-[var(--store-border)] bg-[var(--store-card)] px-3 font-mono text-sm uppercase text-[var(--store-ink)]"
                      />
                      {appliedCoupon ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponCodeInput("");
                            setCouponError(null);
                          }}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--store-border)] px-4 text-xs font-semibold text-[var(--store-ink)] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
                        >
                          Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={couponBusy}
                          onClick={() => void handleApplyCoupon()}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--store-border)] bg-[var(--store-card)] px-4 text-xs font-semibold text-[var(--store-ink)] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[var(--store-accent)] active:scale-[0.97] disabled:opacity-60"
                        >
                          {couponBusy ? "Applying..." : "Apply Code"}
                        </button>
                      )}
                    </div>
                    {appliedCoupon ? (
                      <p role="status" className="mt-1.5 text-xs font-medium text-verified">
                        Applied {appliedCoupon.code}: saving{" "}
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMinorCurrency(appliedCoupon.discountMinor, selectedProduct.currency)}
                        </span>
                      </p>
                    ) : null}
                    {couponError ? (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">
                        {couponError}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-[var(--store-ink)]">
                      Payment method
                    </p>
                    {availableLiveRails.length === 0 ? (
                      <p className="mt-1.5 rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] p-3 text-xs text-[var(--store-muted)]">
                        This creator has not activated a live payment rail yet.
                      </p>
                    ) : (
                      <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {availableLiveRails.map((rail) => {
                          const isSelected = liveRail === rail.railType;
                          return (
                            <button
                              key={rail.railType}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setLiveRail(rail.railType)}
                              className={
                                isSelected
                                  ? "min-h-[44px] rounded-xl border-2 border-[var(--store-accent)] bg-[var(--store-bg)] px-3 text-xs font-semibold text-[var(--store-ink)]"
                                  : "min-h-[44px] rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] px-3 text-xs font-medium text-[var(--store-muted)]"
                              }
                            >
                              {rail.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {liveRail !== "upi_direct" && liveRail !== "sandbox_test" ? (
                      <p className="mt-2 text-xs text-[var(--store-muted)]">
                        BYO gateway checkout initializes an order and settles automatically via{" "}
                        {GATEWAY_LABELS[liveRail]} webhook.
                      </p>
                    ) : null}
                  </div>

                  {checkoutError ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                    >
                      {checkoutError}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => closeCheckoutDialog("cancel")}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--store-border)] px-5 text-sm font-medium text-[var(--store-ink)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || availableLiveRails.length === 0}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-[var(--store-accent)] px-5 text-sm font-semibold text-[var(--store-accent-fg)] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:opacity-60"
                    >
                      {submitting
                        ? "Processing..."
                        : `Continue (${formatMinorCurrency(displayedTotalMinor, selectedProduct.currency)})`}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
