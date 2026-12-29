"use client";

import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Gift,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { FormEvent, useId, useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import type { OrderDetailsDto } from "@/modules/commerce/order-queries";
import { CoursePlayerCard } from "./CoursePlayerCard";
import { EventTicketCard } from "./EventTicketCard";
import { GstInvoiceCard } from "./GstInvoiceCard";

interface OrderFulfillmentViewProps {
  details: OrderDetailsDto;
  accessToken?: string | null;
  appUrl: string;
}

const STATUS_META: Record<
  string,
  { label: string; className: string; icon: "paid" | "pending" | "alert" }
> = {
  paid: {
    label: "Paid & Fulfilled",
    className: "border-verified/35 bg-verified-surface text-verified-ink",
    icon: "paid",
  },
  awaiting_proof: {
    label: "Awaiting Creator Verification",
    className: "border-amber-300 bg-amber-50 text-amber-900",
    icon: "pending",
  },
  pending: {
    label: "Payment Pending",
    className: "border-border bg-surface-subtle text-foreground",
    icon: "pending",
  },
  settling: {
    label: "Settling Payment",
    className: "border-border bg-surface-subtle text-foreground",
    icon: "pending",
  },
  refunded: {
    label: "Refunded",
    className: "border-red-300 bg-red-50 text-red-800",
    icon: "alert",
  },
  failed: {
    label: "Payment Failed",
    className: "border-red-300 bg-red-50 text-red-800",
    icon: "alert",
  },
};

function StatusIcon({ kind }: { kind: "paid" | "pending" | "alert" }) {
  if (kind === "paid") {
    return <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
  if (kind === "alert") {
    return <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
  return <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

function formatBookingWindow(startsAt: Date | string, endsAt: Date | string): string {
  const start = startsAt instanceof Date ? startsAt : new Date(startsAt);
  const end = endsAt instanceof Date ? endsAt : new Date(endsAt);
  const dateFmt = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const endFmt = new Intl.DateTimeFormat("en-IN", { timeStyle: "short" });
  return `${dateFmt.format(start)} – ${endFmt.format(end)}`;
}

export function OrderFulfillmentView({
  details,
  accessToken,
  appUrl,
}: OrderFulfillmentViewProps) {
  const { order, workspace, product, entitlements, booking, shareProgress, communityPass } = details;
  const statusInfo = STATUS_META[order.status] ?? STATUS_META.pending;

  const [orderStatus, setOrderStatus] = useState(order.status);
  const [utrReference, setUtrReference] = useState(order.utrReference ?? "");
  const [utrInput, setUtrInput] = useState("");
  const [utrBusy, setUtrBusy] = useState(false);
  const [utrError, setUtrError] = useState<string | null>(null);

  const [copiedShare, setCopiedShare] = useState(false);
  const [rating, setRating] = useState<number>(5);
  const [quote, setQuote] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submittedReview, setSubmittedReview] = useState(details.existingReview);

  const utrFieldId = useId();
  const reviewQuoteId = useId();

  const cleanAppUrl = appUrl.replace(/\/+$/, "");
  const shareUrl = shareProgress.shareCode
    ? `${cleanAppUrl}/@${workspace.handle}?ref=${encodeURIComponent(shareProgress.shareCode)}`
    : null;

  const sharePercent =
    shareProgress.shareThreshold > 0
      ? Math.min(100, Math.round((shareProgress.shareCount / shareProgress.shareThreshold) * 100))
      : 0;

  async function handleCopyShareLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setCopiedShare(false);
    }
  }

  async function handleUtrSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (utrBusy) return;
    setUtrError(null);
    setUtrBusy(true);

    try {
      const res = await fetch("/api/checkout/upi-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          buyerEmail: order.buyerEmail,
          utrReference: utrInput.trim(),
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        status?: string;
        utrReference?: string;
      };
      if (!res.ok) {
        setUtrError(json.error ?? "Unable to record UTR reference.");
        return;
      }
      setOrderStatus(json.status ?? "awaiting_proof");
      setUtrReference(json.utrReference ?? utrInput.trim());
    } catch {
      setUtrError("Network error while submitting UTR proof.");
    } finally {
      setUtrBusy(false);
    }
  }

  async function handleReviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reviewBusy || submittedReview) return;
    setReviewError(null);
    setReviewBusy(true);

    try {
      const res = await fetch(`/api/orders/${order.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerEmail: order.buyerEmail,
          rating,
          quote: quote.trim(),
          accessToken: accessToken || undefined,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        review?: {
          id: string;
          rating: number;
          quote: string;
          maskedBuyer: string;
          createdAt: string;
        };
      };
      if (!res.ok || !json.review) {
        setReviewError(json.error ?? "Unable to submit review.");
        return;
      }
      setSubmittedReview({
        id: json.review.id,
        rating: json.review.rating,
        quote: json.review.quote,
        maskedBuyer: json.review.maskedBuyer,
        createdAt: new Date(json.review.createdAt),
      });
    } catch {
      setReviewError("Network error while submitting review.");
    } finally {
      setReviewBusy(false);
    }
  }

  const activeDownloads = entitlements.filter((ent) => !ent.revoked && ent.downloadPath);

  return (
    <div className="space-y-6">
      {/* Order Summary & Status Header */}
      <section className="rounded-3xl border border-border bg-background p-6 shadow-xs print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                (STATUS_META[orderStatus] ?? statusInfo).className
              }`}
            >
              <StatusIcon kind={(STATUS_META[orderStatus] ?? statusInfo).icon} />
              <span>{(STATUS_META[orderStatus] ?? statusInfo).label}</span>
            </div>

            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {product.title}
            </h1>

            <p className="mt-1 text-sm text-muted-foreground">
              From <span className="font-semibold text-foreground">{workspace.displayName}</span> (
              <span className="font-mono">@{workspace.handle}</span>) ·{" "}
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {formatMinorCurrency(order.grossMinor, order.currency)}
              </span>
              {order.couponCode && order.discountMinor > 0 ? (
                <span className="ml-2 inline-flex items-center rounded-full border border-verified/35 bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                  Promo {order.couponCode} (-{formatMinorCurrency(order.discountMinor, order.currency)})
                </span>
              ) : null}
            </p>
          </div>

          {order.invoiceNumber ? (
            <div className="rounded-2xl border border-border bg-surface-subtle px-4 py-2.5 text-right">
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Invoice
              </p>
              <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                {order.invoiceNumber}
              </p>
            </div>
          ) : null}
        </div>

        {/* Pending / Awaiting Proof Panel */}
        {orderStatus === "awaiting_proof" ? (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <p className="font-semibold">UPI Payment Proof Submitted</p>
            <p className="mt-1 leading-relaxed">
              UTR Reference <span className="font-mono font-semibold">{utrReference}</span> is
              queued for creator verification. Once confirmed, your downloads and GST invoice will
              unlock here automatically.
            </p>
          </div>
        ) : null}

        {orderStatus === "pending" && order.railType === "upi_direct" ? (
          <form
            onSubmit={handleUtrSubmit}
            className="mt-5 space-y-3 rounded-2xl border border-border bg-surface-subtle p-4"
          >
            <div>
              <label htmlFor={utrFieldId} className="block text-xs font-semibold text-foreground">
                Already paid via UPI? Submit your 12-digit UTR Reference
              </label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  id={utrFieldId}
                  type="text"
                  required
                  minLength={12}
                  maxLength={22}
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value)}
                  placeholder="426819044123"
                  className="min-h-[44px] flex-1 rounded-xl border border-border bg-background px-3.5 font-mono text-sm text-foreground"
                />
                <button
                  type="submit"
                  disabled={utrBusy}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground disabled:opacity-60"
                >
                  {utrBusy ? "Submitting..." : "Submit UTR Proof"}
                </button>
              </div>
            </div>
            {utrError ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {utrError}
              </p>
            ) : null}
          </form>
        ) : null}

        {/* Course Classroom & Event Ticket Pass */}
        {orderStatus === "paid" && product.kind === "course" && product.courseLessons.length > 0 ? (
          <div className="mt-6">
            <CoursePlayerCard courseTitle={product.title} lessons={product.courseLessons} />
          </div>
        ) : null}

        {orderStatus === "paid" && product.kind === "webinar" ? (
          <div className="mt-6">
            <EventTicketCard
              orderId={order.id}
              productTitle={product.title}
              creatorDisplayName={workspace.displayName}
              buyerEmail={order.buyerEmail}
              startsAt={product.eventDetails?.startsAt ?? null}
              location={product.eventDetails?.location ?? null}
            />
          </div>
        ) : null}

        {orderStatus === "paid" && communityPass ? (
          <div className="mt-6 rounded-2xl border border-brand-ice bg-brand-ice-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-cobalt px-2.5 py-0.5 text-[11px] font-semibold uppercase text-white">
                  <Users className="h-3 w-3" aria-hidden="true" />
                  <span>{communityPass.platform} VIP Pass</span>
                </div>
                <h2 className="mt-2 text-base font-semibold text-foreground">
                  {communityPass.communityName}
                </h2>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  {communityPass.handleOrGuildId} · {communityPass.planLabel}
                  {communityPass.roleName ? ` · Role: ${communityPass.roleName}` : ""}
                </p>
              </div>

              <span className="inline-flex items-center gap-1 rounded-full bg-verified-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-verified-ink">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{communityPass.inviteToken}</span>
              </span>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand-ice pt-3">
              <p className="font-mono text-xs text-muted-foreground">
                {communityPass.expiresAt
                  ? `Valid until ${new Date(communityPass.expiresAt).toLocaleDateString()}`
                  : "Lifetime Access"}
              </p>

              {communityPass.status === "active" ? (
                <a
                  href={communityPass.inviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover"
                >
                  <span>Join {communityPass.platform === "discord" ? "Discord Server" : "Telegram Group"}</span>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="rounded-full bg-red-100 px-3 py-1 font-mono text-xs font-semibold text-red-800">
                  Pass {communityPass.status}
                </span>
              )}
            </div>
          </div>
        ) : null}

        {/* Instant Entitlements */}
        {orderStatus === "paid" && (activeDownloads.length > 0 || product.fulfillmentUrl) ? (
          <div className="mt-6 space-y-3 border-t border-border pt-5">
            <h2 className="text-sm font-semibold text-foreground">Instant Access &amp; Downloads</h2>

            <div className="space-y-2.5">
              {activeDownloads.map((ent) => (
                <div
                  key={ent.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{ent.productTitle}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      Signed private download link
                    </p>
                  </div>
                  <a
                    href={ent.downloadPath!}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Download File</span>
                  </a>
                </div>
              ))}

              {product.fulfillmentUrl ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{product.title}</p>
                    <p className="font-mono text-xs text-muted-foreground">Member access link</p>
                  </div>
                  <a
                    href={product.fulfillmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    <span>Open Access Link</span>
                    <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* 1:1 Booking Confirmation */}
        {booking ? (
          <div className="mt-6 rounded-2xl border border-border bg-surface-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    1:1 Session {booking.status === "confirmed" ? "Confirmed" : "Reserved"}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    {formatBookingWindow(booking.startsAt, booking.endsAt)}
                  </p>
                </div>
              </div>

              {booking.meetingUrl ? (
                <a
                  href={booking.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground"
                >
                  <span>Join Session</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      {/* Share-to-Unlock Bonus Card */}
      {shareProgress.bonusTitle && shareUrl ? (
        <section
          aria-label="Share to unlock bonus"
          className="rounded-3xl border border-border bg-background p-6 shadow-xs print:hidden"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-surface-subtle text-primary">
                <Gift className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  Share to Unlock: {shareProgress.bonusTitle}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Share your link with {shareProgress.shareThreshold} friends to unlock this bonus.
                </p>
              </div>
            </div>

            <span className="rounded-full border border-border bg-surface-subtle px-3 py-1 font-mono text-xs font-semibold tabular-nums text-foreground">
              {shareProgress.shareCount} / {shareProgress.shareThreshold} visits
            </span>
          </div>

          <div className="mt-4">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${sharePercent}%` }}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              readOnly
              aria-label="Your referral share link"
              value={shareUrl}
              className="min-h-[44px] flex-1 rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-xs text-foreground"
            />
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle"
            >
              {copiedShare ? (
                <>
                  <Check className="h-4 w-4 text-verified" aria-hidden="true" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy Share Link</span>
                </>
              )}
            </button>
          </div>

          {shareProgress.unlocked && shareProgress.bonusTargetUrl ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-verified/35 bg-verified-surface p-4">
              <div>
                <p className="text-xs font-semibold text-verified-ink">
                  Bonus Unlocked: {shareProgress.bonusTitle}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Your referral goal is complete.
                </p>
              </div>
              <a
                href={shareProgress.bonusTargetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground"
              >
                <span>Open Unlocked Bonus</span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Verified Buyer Review Section */}
      {orderStatus === "paid" ? (
        <section
          aria-label="Verified buyer review"
          className="rounded-3xl border border-border bg-background p-6 shadow-xs print:hidden"
        >
          <h2 className="text-base font-semibold text-foreground">
            {submittedReview ? "Your Verified Review" : "Leave a Verified Buyer Review"}
          </h2>

          {submittedReview ? (
            <div className="mt-3 rounded-2xl border border-border bg-surface-subtle p-4">
              <div className="flex items-center gap-1 text-primary">
                <span className="sr-only">{submittedReview.rating} out of 5 stars</span>
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Star
                    key={idx}
                    className={
                      idx < submittedReview.rating
                        ? "h-4 w-4 fill-current"
                        : "h-4 w-4 opacity-25"
                    }
                    aria-hidden="true"
                  />
                ))}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-foreground">
                &ldquo;{submittedReview.quote}&rdquo;
              </p>
              <p className="mt-2 font-mono text-xs text-muted-foreground">
                Published as {submittedReview.maskedBuyer} on @{workspace.handle}
              </p>
            </div>
          ) : (
            <form onSubmit={handleReviewSubmit} className="mt-4 space-y-4">
              <div>
                <p className="text-xs font-semibold text-foreground">Rating</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={rating === value}
                      aria-label={`Rate ${value} out of 5 stars`}
                      onClick={() => setRating(value)}
                      className={
                        rating === value
                          ? "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl border-2 border-primary bg-surface-subtle px-3 font-mono text-xs font-semibold tabular-nums text-foreground"
                          : "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-xl border border-border bg-background px-3 font-mono text-xs font-medium tabular-nums text-muted-foreground"
                      }
                    >
                      <Star
                        className={value <= rating ? "h-3.5 w-3.5 fill-current text-primary" : "h-3.5 w-3.5"}
                        aria-hidden="true"
                      />
                      <span>{value}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor={reviewQuoteId} className="block text-xs font-semibold text-foreground">
                  Your review
                </label>
                <textarea
                  id={reviewQuoteId}
                  required
                  minLength={3}
                  maxLength={600}
                  rows={3}
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  placeholder="Share what helped you most from this offer..."
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground"
                />
              </div>

              {reviewError ? (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {reviewError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={reviewBusy}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
              >
                {reviewBusy ? "Publishing Review..." : "Publish Verified Review"}
              </button>
            </form>
          )}
        </section>
      ) : null}

      {/* GST Tax Invoice Card */}
      <GstInvoiceCard details={details} />
    </div>
  );
}
