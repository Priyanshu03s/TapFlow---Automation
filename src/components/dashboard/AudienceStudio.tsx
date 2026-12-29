"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Copy,
  Download,
  Mail,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { FormEvent, useId, useMemo, useState } from "react";
import { formatMinorCurrency } from "@/lib/pricing";
import {
  deleteCouponAction,
  sendAudienceBroadcastAction,
  toggleCouponStatusAction,
  upsertCouponAction,
} from "@/modules/audience/actions";
import type {
  AudienceContactDto,
  AudienceSegment,
  AudienceStudioState,
  BroadcastChannel,
  BroadcastDto,
  CouponDiscountType,
  CouponDto,
} from "@/modules/audience/service";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface AudienceStudioProps {
  initialState: AudienceStudioState;
  role: WorkspaceRole;
  appUrl: string;
}

const SEGMENT_LABELS: Record<AudienceSegment, string> = {
  all: "All Contacts",
  buyers: "Paying Buyers",
  leads_only: "Leads Only",
  community_members: "Community Members",
  repeat_buyers: "Repeat Buyers",
};

const SOURCE_LABELS: Record<AudienceContactDto["sources"][number], string> = {
  order: "Checkout Order",
  lead_magnet: "Lead Magnet",
  community: "Community",
  booking: "1:1 Booking",
  dm_lead: "AutoDM / Link",
};

function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function AudienceStudio({ initialState, role, appUrl }: AudienceStudioProps) {
  const router = useRouter();
  const canEdit = role !== "analyst";
  const { workspace, contacts, summary, products } = initialState;

  const [activeTab, setActiveTab] = useState<"contacts" | "coupons" | "broadcasts">("contacts");
  const [segmentFilter, setSegmentFilter] = useState<AudienceSegment>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Coupons state
  const [couponsList, setCouponsList] = useState<CouponDto[]>(initialState.coupons);
  const [showCouponForm, setShowCouponForm] = useState(initialState.coupons.length === 0);
  const [couponCode, setCouponCode] = useState("");
  const [couponDescription, setCouponDescription] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percent");
  const [discountMajorOrPct, setDiscountMajorOrPct] = useState("20");
  const [minOrderMajor, setMinOrderMajor] = useState("0");
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [appliesToProductId, setAppliesToProductId] = useState("");
  const [expiresAtInput, setExpiresAtInput] = useState("");

  // Broadcast state
  const [broadcastsList, setBroadcastsList] = useState<BroadcastDto[]>(initialState.broadcasts);
  const [broadcastSegment, setBroadcastSegment] = useState<AudienceSegment>("all");
  const [broadcastChannel, setBroadcastChannel] = useState<BroadcastChannel>("email");
  const [broadcastSubject, setBroadcastSubject] = useState("");
  const [broadcastBody, setBroadcastBody] = useState("");
  const [broadcastCouponCode, setBroadcastCouponCode] = useState("");
  const [broadcastCtaLabel, setBroadcastCtaLabel] = useState("Claim Offer");
  const [broadcastCtaUrl, setBroadcastCtaUrl] = useState(
    `${appUrl.replace(/\/+$/, "")}/@${workspace.handle}`
  );
  const [latestShareCopy, setLatestShareCopy] = useState<string | null>(null);

  // Feedback & busy state
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchInputId = useId();
  const couponCodeId = useId();
  const couponDescId = useId();
  const discountTypeId = useId();
  const discountValId = useId();
  const minOrderId = useId();
  const maxRedeemId = useId();
  const productScopeId = useId();
  const expiresAtId = useId();
  const broadcastSegmentId = useId();
  const broadcastChannelId = useId();
  const broadcastSubjectId = useId();
  const broadcastBodyId = useId();
  const broadcastCouponId = useId();
  const broadcastCtaLabelId = useId();
  const broadcastCtaUrlId = useId();

  const segmentCounts = useMemo(() => {
    return {
      all: contacts.length,
      buyers: contacts.filter((c) => c.segments.includes("buyers")).length,
      leads_only: contacts.filter((c) => c.segments.includes("leads_only")).length,
      community_members: contacts.filter((c) => c.segments.includes("community_members")).length,
      repeat_buyers: contacts.filter((c) => c.segments.includes("repeat_buyers")).length,
    };
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (!contact.segments.includes(segmentFilter)) return false;
      if (!q) return true;
      return (
        contact.name.toLowerCase().includes(q) ||
        (contact.email ?? "").toLowerCase().includes(q) ||
        (contact.phone ?? "").toLowerCase().includes(q) ||
        (contact.socialHandle ?? "").toLowerCase().includes(q) ||
        contact.purchasedProducts.some((p) => p.toLowerCase().includes(q)) ||
        contact.leadMagnetsClaimed.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [contacts, segmentFilter, searchQuery]);

  const matchingBroadcastStats = useMemo(() => {
    const segContacts = contacts.filter((c) => c.segments.includes(broadcastSegment));
    return {
      total: segContacts.length,
      withEmail: segContacts.filter((c) => Boolean(c.email?.trim())).length,
      withPhone: segContacts.filter((c) => Boolean(c.phone?.trim())).length,
    };
  }, [contacts, broadcastSegment]);

  function exportAudienceCsv() {
    const rows = [
      [
        "Name",
        "Email",
        "Phone",
        "Social Handle",
        "Sources",
        "Paid Orders",
        "Lifetime Value",
        "Currency",
        "Purchased Products",
        "Lead Magnets",
        "Active Communities",
        "Last Activity",
      ],
      ...filteredContacts.map((c) => [
        c.name,
        c.email ?? "",
        c.phone ?? "",
        c.socialHandle ?? "",
        c.sources.join(" | "),
        String(c.paidOrdersCount),
        (c.ltvMinor / 100).toFixed(2),
        c.currency,
        c.purchasedProducts.join(" | "),
        c.leadMagnetsClaimed.join(" | "),
        c.communitiesActive.join(" | "),
        new Date(c.lastActivityAt).toISOString(),
      ]),
    ];

    const csv = rows.map((r) => r.map(sanitizeCsvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tapflow-audience-${workspace.handle}-${segmentFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Exported ${filteredContacts.length} contacts as CSV.`);
  }

  function applyQuickCouponPreset(preset: {
    code: string;
    type: CouponDiscountType;
    value: string;
    desc: string;
  }) {
    setCouponCode(preset.code);
    setDiscountType(preset.type);
    setDiscountMajorOrPct(preset.value);
    setCouponDescription(preset.desc);
    setShowCouponForm(true);
    setActiveTab("coupons");
  }

  async function handleSaveCoupon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const parsedNum = Number(discountMajorOrPct);
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) {
      setErrorMsg("Enter a positive discount value.");
      return;
    }

    const discountValue =
      discountType === "percent" ? Math.round(parsedNum) : Math.round(parsedNum * 100);
    const minOrderNum = Number(minOrderMajor || "0");
    if (!Number.isFinite(minOrderNum) || minOrderNum < 0) {
      setErrorMsg("Minimum order amount cannot be negative.");
      return;
    }

    const parsedMax = maxRedemptions.trim() ? Number(maxRedemptions.trim()) : null;
    if (parsedMax !== null && (!Number.isInteger(parsedMax) || parsedMax < 1)) {
      setErrorMsg("Max redemptions must be a positive whole number.");
      return;
    }

    setBusyAction("save-coupon");
    try {
      const res = await upsertCouponAction(workspace.id, {
        code: couponCode,
        description: couponDescription,
        discountType,
        discountValue,
        currency: workspace.currencyDefault === "USD" ? "USD" : "INR",
        minOrderMinor: Math.round(minOrderNum * 100),
        maxRedemptions: parsedMax,
        appliesToProductId: appliesToProductId || null,
        expiresAt: expiresAtInput || null,
        status: "active",
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setCouponsList((prev) => [res.data, ...prev.filter((c) => c.id !== res.data.id)]);
      setStatusMsg(`Created promo code "${res.data.code}". Buyers can apply it at checkout.`);
      setCouponCode("");
      setCouponDescription("");
      setMaxRedemptions("");
      setExpiresAtInput("");
      setShowCouponForm(false);
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleCoupon(coupon: CouponDto) {
    if (!canEdit || busyAction) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction(`toggle-${coupon.id}`);
    const nextStatus = coupon.status === "active" ? "paused" : "active";
    try {
      const res = await toggleCouponStatusAction(workspace.id, coupon.id, nextStatus);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCouponsList((prev) =>
        prev.map((item) => (item.id === coupon.id ? { ...item, status: res.data.status } : item))
      );
      setStatusMsg(
        `Promo code "${coupon.code}" is now ${res.data.status === "active" ? "active" : "paused"}.`
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteCoupon(coupon: CouponDto) {
    if (!canEdit || busyAction) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction(`delete-${coupon.id}`);
    try {
      const res = await deleteCouponAction(workspace.id, coupon.id);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCouponsList((prev) => prev.filter((item) => item.id !== coupon.id));
      setStatusMsg(`Deleted promo code "${coupon.code}".`);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyPromoLink(code: string) {
    const url = `${appUrl.replace(/\/+$/, "")}/@${workspace.handle}?coupon=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatusMsg(`Copied storefront checkout link with ${code} prefilled.`);
    } catch {
      setStatusMsg(`Share link: ${url}`);
    }
  }

  async function handleSendBroadcast(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyAction("send-broadcast");

    try {
      const res = await sendAudienceBroadcastAction(workspace.id, {
        segment: broadcastSegment,
        channel: broadcastChannel,
        subject: broadcastSubject,
        bodyText: broadcastBody,
        ctaLabel: broadcastCtaLabel || null,
        ctaUrl: broadcastCtaUrl || null,
        attachedCouponCode: broadcastCouponCode || null,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setBroadcastsList((prev) => [res.data.broadcast, ...prev]);
      setLatestShareCopy(res.data.shareCopyText);
      setStatusMsg(
        broadcastChannel === "email"
          ? `Broadcast "${res.data.broadcast.subject}" delivered to ${res.data.broadcast.deliveredCount}/${res.data.broadcast.recipientCount} subscribers.`
          : `Prepared blast copy for ${res.data.broadcast.recipientCount} matching contacts.`
      );
      setBroadcastSubject("");
      setBroadcastBody("");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatusMsg(`Copied ${label} to clipboard.`);
    } catch {
      setErrorMsg("Unable to copy automatically — please select and copy the text manually.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Cobalt Hero Banner */}
      <section className="overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-[#001389] via-[#0034c7] to-[#0052FF] p-6 text-white shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-white/80">
              UNIFIED CRM · PROMO CODES · SEGMENTED BROADCASTS
            </p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-3xl">
              Audience CRM &amp; Promo Engine
            </h1>
            <p className="mt-1.5 max-w-2xl text-xs text-white/85 sm:text-sm">
              Every buyer, freebie lead, 1:1 booking client, and VIP community member on /@
              {workspace.handle} — deduplicated into segments with launch coupons and email or
              messaging blasts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/@${workspace.handle}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-4 text-xs font-semibold text-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-white/20 active:scale-[0.97]"
            >
              <span>Open Storefront</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {canEdit ? (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("coupons");
                  setShowCouponForm(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-[#001389] shadow-xs transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#E8F0FF] active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Promo Code</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Contacts
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {summary.totalContacts}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Paying Buyers
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {summary.payingBuyers}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Leads Ready to Convert
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
              {summary.leadOnlyCount}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 text-foreground shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Cumulative Audience LTV
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-verified-ink">
              {formatMinorCurrency(summary.totalLtvMinor, summary.currency)}
            </p>
          </div>
        </div>
      </section>

      {/* Persistent live region for WCAG 2.2 status updates */}
      <div role="status" aria-live="polite" className="min-h-0">
        {statusMsg ? (
          <div className="rounded-2xl border border-verified/35 bg-verified-surface px-4 py-3 text-xs font-medium text-verified-ink">
            {statusMsg}
          </div>
        ) : null}
      </div>
      {errorMsg ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {errorMsg}
        </div>
      ) : null}

      {/* Studio Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Audience studio sections">
          <button
            type="button"
            aria-pressed={activeTab === "contacts"}
            onClick={() => setActiveTab("contacts")}
            className={
              activeTab === "contacts"
                ? "inline-flex min-h-[44px] items-center gap-2 rounded-full bg-foreground px-5 text-xs font-semibold text-background"
                : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-semibold text-foreground hover:border-foreground/40"
            }
          >
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Contacts ({contacts.length})</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === "coupons"}
            onClick={() => setActiveTab("coupons")}
            className={
              activeTab === "coupons"
                ? "inline-flex min-h-[44px] items-center gap-2 rounded-full bg-foreground px-5 text-xs font-semibold text-background"
                : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-semibold text-foreground hover:border-foreground/40"
            }
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Promo Codes ({couponsList.length})</span>
          </button>

          <button
            type="button"
            aria-pressed={activeTab === "broadcasts"}
            onClick={() => setActiveTab("broadcasts")}
            className={
              activeTab === "broadcasts"
                ? "inline-flex min-h-[44px] items-center gap-2 rounded-full bg-foreground px-5 text-xs font-semibold text-background"
                : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-semibold text-foreground hover:border-foreground/40"
            }
          >
            <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Broadcasts ({broadcastsList.length})</span>
          </button>
        </div>

        {activeTab === "contacts" ? (
          <button
            type="button"
            onClick={exportAudienceCsv}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        ) : null}
      </div>

      {/* TAB 1: CONTACTS DIRECTORY */}
      {activeTab === "contacts" ? (
        <section className="space-y-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Audience segments">
              {(Object.keys(SEGMENT_LABELS) as AudienceSegment[]).map((seg) => (
                <button
                  key={seg}
                  type="button"
                  aria-pressed={segmentFilter === seg}
                  onClick={() => setSegmentFilter(seg)}
                  className={
                    segmentFilter === seg
                      ? "min-h-[40px] rounded-full bg-[#0052FF] px-3.5 text-xs font-semibold text-white"
                      : "min-h-[40px] rounded-full border border-border bg-surface-subtle px-3.5 text-xs font-medium text-foreground hover:border-foreground/30"
                  }
                >
                  {SEGMENT_LABELS[seg]} ({segmentCounts[seg]})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <label htmlFor={searchInputId} className="sr-only">
                  Search contacts
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  id={searchInputId}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search email, name, offer..."
                  className="min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle pl-9 pr-3 text-sm text-foreground"
                />
              </div>

              {canEdit && filteredContacts.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setBroadcastSegment(segmentFilter);
                    setActiveTab("broadcasts");
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Message Segment</span>
                </button>
              ) : null}
            </div>
          </div>

          {filteredContacts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface-subtle p-8 text-center">
              <p className="text-sm font-semibold text-foreground">
                No contacts in this segment yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Contacts appear automatically whenever visitors claim a Lead Magnet, place a
                Storefront order, book a 1:1 call, or join a Paid Community.
              </p>
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredContacts.map((contact) => (
                <article
                  key={contact.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-subtle/60 p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">{contact.name}</h2>
                      {contact.paidOrdersCount >= 2 ? (
                        <span className="rounded-full bg-[#0052FF]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0052FF]">
                          Repeat Buyer
                        </span>
                      ) : contact.paidOrdersCount === 1 ? (
                        <span className="rounded-full bg-verified-surface px-2.5 py-0.5 text-[11px] font-semibold text-verified-ink">
                          Buyer
                        </span>
                      ) : (
                        <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Lead
                        </span>
                      )}
                      {contact.sources.map((src) => (
                        <span
                          key={src}
                          className="rounded-full border border-border bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                        >
                          {SOURCE_LABELS[src]}
                        </span>
                      ))}
                    </div>

                    <p className="font-mono text-xs text-muted-foreground">
                      {[contact.email, contact.phone, contact.socialHandle]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>

                    {(contact.purchasedProducts.length > 0 ||
                      contact.leadMagnetsClaimed.length > 0 ||
                      contact.communitiesActive.length > 0) && (
                      <p className="text-xs text-muted-foreground">
                        {[
                          contact.purchasedProducts.length > 0
                            ? `Bought: ${contact.purchasedProducts.join(", ")}`
                            : null,
                          contact.leadMagnetsClaimed.length > 0
                            ? `Freebies: ${contact.leadMagnetsClaimed.join(", ")}`
                            : null,
                          contact.communitiesActive.length > 0
                            ? `Communities: ${contact.communitiesActive.join(", ")}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-mono text-base font-semibold tabular-nums text-foreground">
                      {formatMinorCurrency(contact.ltvMinor, contact.currency)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {contact.paidOrdersCount} paid order{contact.paidOrdersCount === 1 ? "" : "s"}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: PROMO & DISCOUNT CODES */}
      {activeTab === "coupons" ? (
        <section className="space-y-5">
          {canEdit && showCouponForm ? (
            <form
              onSubmit={handleSaveCoupon}
              className="space-y-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Create Promo Code</h2>
                  <p className="text-xs text-muted-foreground">
                    Validated server-side at checkout — supports 100% free VIP unlocks too.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      applyQuickCouponPreset({
                        code: "LAUNCH20",
                        type: "percent",
                        value: "20",
                        desc: "20% launch week discount",
                      })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-semibold text-foreground hover:border-primary"
                  >
                    <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                    <span>20% Launch</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyQuickCouponPreset({
                        code: "VIP100",
                        type: "fixed_minor",
                        value: workspace.currencyDefault === "USD" ? "5" : "100",
                        desc: "Flat VIP savings",
                      })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-semibold text-foreground hover:border-primary"
                  >
                    <span>Flat Off</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyQuickCouponPreset({
                        code: "FREE100",
                        type: "percent",
                        value: "100",
                        desc: "100% VIP pass unlock",
                      })
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border bg-surface-subtle px-3 text-[11px] font-semibold text-foreground hover:border-primary"
                  >
                    <span>100% Free Unlock</span>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor={couponCodeId} className="block text-xs font-semibold">
                    Promo Code *
                  </label>
                  <input
                    id={couponCodeId}
                    type="text"
                    required
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="LAUNCH20"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm uppercase"
                  />
                </div>

                <div>
                  <label htmlFor={discountTypeId} className="block text-xs font-semibold">
                    Discount Type
                  </label>
                  <select
                    id={discountTypeId}
                    value={discountType}
                    onChange={(e) =>
                      setDiscountType(e.target.value === "fixed_minor" ? "fixed_minor" : "percent")
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                  >
                    <option value="percent">Percentage (% off)</option>
                    <option value="fixed_minor">Flat Amount ({workspace.currencyDefault} off)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor={discountValId} className="block text-xs font-semibold">
                    {discountType === "percent"
                      ? "Discount Percentage (1-100) *"
                      : `Flat Discount (${workspace.currencyDefault}) *`}
                  </label>
                  <input
                    id={discountValId}
                    type="number"
                    required
                    min={1}
                    max={discountType === "percent" ? 100 : 1000000}
                    step={discountType === "percent" ? "1" : "0.01"}
                    value={discountMajorOrPct}
                    onChange={(e) => setDiscountMajorOrPct(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm"
                  />
                </div>

                <div>
                  <label htmlFor={productScopeId} className="block text-xs font-semibold">
                    Applies To Offer
                  </label>
                  <select
                    id={productScopeId}
                    value={appliesToProductId}
                    onChange={(e) => setAppliesToProductId(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                  >
                    <option value="">All Storefront Offers</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={minOrderId} className="block text-xs font-semibold">
                    Minimum Order ({workspace.currencyDefault})
                  </label>
                  <input
                    id={minOrderId}
                    type="number"
                    min={0}
                    step="0.01"
                    value={minOrderMajor}
                    onChange={(e) => setMinOrderMajor(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm"
                  />
                </div>

                <div>
                  <label htmlFor={maxRedeemId} className="block text-xs font-semibold">
                    Max Redemptions (optional)
                  </label>
                  <input
                    id={maxRedeemId}
                    type="number"
                    min={1}
                    value={maxRedemptions}
                    onChange={(e) => setMaxRedemptions(e.target.value)}
                    placeholder="Unlimited"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 font-mono text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={couponDescId} className="block text-xs font-semibold">
                    Internal Note / Label (optional)
                  </label>
                  <input
                    id={couponDescId}
                    type="text"
                    value={couponDescription}
                    onChange={(e) => setCouponDescription(e.target.value)}
                    placeholder="Weekend flash sale for newsletter subscribers"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor={expiresAtId} className="block text-xs font-semibold">
                    Expires At (optional)
                  </label>
                  <input
                    id={expiresAtId}
                    type="datetime-local"
                    value={expiresAtInput}
                    onChange={(e) => setExpiresAtInput(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                {couponsList.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowCouponForm(false)}
                    className="min-h-[44px] rounded-full border border-border px-5 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={busyAction === "save-coupon"}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#0052FF] px-6 text-xs font-semibold text-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#0034c7] active:scale-[0.97] disabled:opacity-60"
                >
                  {busyAction === "save-coupon" ? "Saving..." : "Save Promo Code"}
                </button>
              </div>
            </form>
          ) : null}

          <div className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Active &amp; Paused Promo Codes</h2>
              {canEdit && !showCouponForm ? (
                <button
                  type="button"
                  onClick={() => setShowCouponForm(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border px-4 text-xs font-semibold hover:bg-surface-subtle"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New Code</span>
                </button>
              ) : null}
            </div>

            {couponsList.length === 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">
                No promo codes created yet. Create a launch discount or VIP free unlock code above.
              </p>
            ) : (
              <div className="mt-4 grid gap-3">
                {couponsList.map((coupon) => (
                  <article
                    key={coupon.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface-subtle/60 p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#0052FF]/10 px-2.5 py-1 font-mono text-sm font-semibold text-[#0052FF]">
                          {coupon.code}
                        </span>
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {coupon.discountType === "percent"
                            ? `${coupon.discountValue}% off`
                            : `${formatMinorCurrency(coupon.discountValue, coupon.currency)} off`}
                        </span>
                        <span
                          className={
                            coupon.status === "active"
                              ? "rounded-full bg-verified-surface px-2.5 py-0.5 text-[11px] font-semibold text-verified-ink"
                              : "rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                          }
                        >
                          {coupon.status === "active" ? "Active" : "Paused"}
                        </span>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        {coupon.appliesToProductTitle
                          ? `Only on "${coupon.appliesToProductTitle}"`
                          : "All storefront offers"}
                        {" · "}
                        Redeemed {coupon.redeemedCount}
                        {coupon.maxRedemptions != null ? ` / ${coupon.maxRedemptions}` : " times"}
                        {coupon.description ? ` · ${coupon.description}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyPromoLink(coupon.code)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold hover:bg-surface-subtle"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copy Link</span>
                      </button>

                      {canEdit ? (
                        <>
                          <button
                            type="button"
                            disabled={busyAction === `toggle-${coupon.id}`}
                            onClick={() => void handleToggleCoupon(coupon)}
                            aria-label={
                              coupon.status === "active"
                                ? `Pause ${coupon.code}`
                                : `Activate ${coupon.code}`
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-semibold hover:bg-surface-subtle"
                          >
                            {coupon.status === "active" ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Activate</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busyAction === `delete-${coupon.id}`}
                            onClick={() => void handleDeleteCoupon(coupon)}
                            aria-label={`Delete ${coupon.code}`}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-background text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* TAB 3: BROADCASTS */}
      {activeTab === "broadcasts" ? (
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <form
            onSubmit={handleSendBroadcast}
            className="space-y-4 rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6"
          >
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Send Segmented Broadcast
              </h2>
              <p className="text-xs text-muted-foreground">
                Deliver directly via Resend email (or copy-ready WhatsApp &amp; Telegram blast text)
                with an optional promo code.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={broadcastSegmentId} className="block text-xs font-semibold">
                  Audience Segment
                </label>
                <select
                  id={broadcastSegmentId}
                  value={broadcastSegment}
                  onChange={(e) => setBroadcastSegment(e.target.value as AudienceSegment)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                >
                  {(Object.keys(SEGMENT_LABELS) as AudienceSegment[]).map((seg) => (
                    <option key={seg} value={seg}>
                      {SEGMENT_LABELS[seg]} ({segmentCounts[seg]})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Reach: {matchingBroadcastStats.withEmail} email · {matchingBroadcastStats.withPhone}{" "}
                  phone
                </p>
              </div>

              <div>
                <label htmlFor={broadcastChannelId} className="block text-xs font-semibold">
                  Delivery Channel
                </label>
                <select
                  id={broadcastChannelId}
                  value={broadcastChannel}
                  onChange={(e) => setBroadcastChannel(e.target.value as BroadcastChannel)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                >
                  <option value="email">Email Broadcast (Resend / Dev Outbox)</option>
                  <option value="whatsapp_copy">WhatsApp Blast Copy</option>
                  <option value="telegram_copy">Telegram Announcement Copy</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor={broadcastSubjectId} className="block text-xs font-semibold">
                Subject Line / Headline *
              </label>
              <input
                id={broadcastSubjectId}
                type="text"
                required
                value={broadcastSubject}
                onChange={(e) => setBroadcastSubject(e.target.value)}
                placeholder="48-Hour Launch Window: 20% off our Workflow Pack"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor={broadcastBodyId} className="block text-xs font-semibold">
                Message *
              </label>
              <textarea
                id={broadcastBodyId}
                required
                rows={5}
                value={broadcastBody}
                onChange={(e) => setBroadcastBody(e.target.value)}
                placeholder="Hey! Thanks for grabbing our free resource. Use the promo code below before Sunday midnight..."
                className="mt-1.5 w-full rounded-xl border border-border bg-surface-subtle p-3.5 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor={broadcastCouponId} className="block text-xs font-semibold">
                  Attach Promo Code
                </label>
                <select
                  id={broadcastCouponId}
                  value={broadcastCouponCode}
                  onChange={(e) => setBroadcastCouponCode(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                >
                  <option value="">None</option>
                  {couponsList
                    .filter((c) => c.status === "active")
                    .map((c) => (
                      <option key={c.id} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor={broadcastCtaLabelId} className="block text-xs font-semibold">
                  CTA Button Label
                </label>
                <input
                  id={broadcastCtaLabelId}
                  type="text"
                  value={broadcastCtaLabel}
                  onChange={(e) => setBroadcastCtaLabel(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                />
              </div>

              <div>
                <label htmlFor={broadcastCtaUrlId} className="block text-xs font-semibold">
                  CTA Destination URL
                </label>
                <input
                  id={broadcastCtaUrlId}
                  type="text"
                  value={broadcastCtaUrl}
                  onChange={(e) => setBroadcastCtaUrl(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-surface-subtle px-3 text-sm"
                />
              </div>
            </div>

            {canEdit ? (
              <button
                type="submit"
                disabled={busyAction === "send-broadcast"}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#0052FF] px-6 text-xs font-semibold text-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#0034c7] active:scale-[0.97] disabled:opacity-60"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                <span>
                  {busyAction === "send-broadcast"
                    ? "Sending Broadcast..."
                    : broadcastChannel === "email"
                      ? `Send Email Broadcast (${matchingBroadcastStats.withEmail})`
                      : `Generate & Save Blast Copy (${matchingBroadcastStats.total})`}
                </span>
              </button>
            ) : null}
          </form>

          <div className="space-y-4">
            {latestShareCopy ? (
              <div className="rounded-3xl border border-primary/25 bg-[#F5F9FF] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">
                    Copy-Ready WhatsApp / Telegram Blast
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(latestShareCopy, "broadcast message")}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-foreground shadow-xs"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Text</span>
                  </button>
                </div>
                <pre className="mt-3 whitespace-pre-wrap rounded-2xl border border-border bg-white p-3 font-sans text-xs leading-relaxed text-foreground">
                  {latestShareCopy}
                </pre>
              </div>
            ) : null}

            <div className="rounded-3xl border border-border bg-background p-5 shadow-xs">
              <h3 className="text-base font-semibold text-foreground">Campaign History</h3>
              {broadcastsList.length === 0 ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  No broadcasts sent yet. Your past email campaigns and messaging blasts appear here.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {broadcastsList.map((b) => (
                    <article
                      key={b.id}
                      className="rounded-2xl border border-border bg-surface-subtle/60 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-foreground">{b.subject}</p>
                        <span className="rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                          {b.deliveredCount}/{b.recipientCount}{" "}
                          {b.channel === "email" ? "sent" : "matched"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{b.bodyText}</p>
                      <p className="mt-1.5 font-mono text-[11px] text-muted-foreground">
                        {SEGMENT_LABELS[b.segment]} · {b.channel}
                        {b.attachedCouponCode ? ` · Promo ${b.attachedCouponCode}` : ""}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
