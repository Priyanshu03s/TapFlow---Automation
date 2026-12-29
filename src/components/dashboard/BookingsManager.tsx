"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { Calendar, Clock, ExternalLink, Link2, Plus, Trash2 } from "lucide-react";
import { saveBookingConfigAction, updateBookingEntryAction } from "@/modules/bookings/actions";
import type {
  BookingDashboardStateDto,
  BookingListItemDto,
  BookingOfferConfigDto,
} from "@/modules/bookings/service";
import {
  BOOKING_DURATIONS,
  COMMON_TIMEZONES,
  WEEKDAY_KEYS,
  WEEKDAY_LABELS,
  type TimeWindow,
  type WeekdayKey,
  type WeeklySlotsMap,
} from "@/modules/bookings/slots";
import type { WorkspaceRole } from "@/modules/workspaces/rbac";

interface BookingsManagerProps {
  initialState: BookingDashboardStateDto;
  role: WorkspaceRole;
}

const STATUS_BADGES: Record<BookingListItemDto["status"], string> = {
  confirmed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  pending_payment: "border-amber-200 bg-amber-50 text-amber-900",
  cancelled: "border-border bg-surface-subtle text-muted",
};

function formatBookingRange(startsAtIso: string, endsAtIso: string, timeZone: string): string {
  const start = new Date(startsAtIso);
  const end = new Date(endsAtIso);
  try {
    const datePart = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(start);
    const startPart = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    }).format(start);
    const endPart = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(end);
    return `${datePart} · ${startPart} – ${endPart}`;
  } catch {
    return `${start.toISOString()} – ${end.toISOString()}`;
  }
}

export function BookingsManager({ initialState, role }: BookingsManagerProps) {
  const canEdit = role === "owner" || role === "agency_admin" || role === "editor";
  const formId = useId();

  const [offers, setOffers] = useState<BookingOfferConfigDto[]>(initialState.offers);
  const [bookingsList, setBookingsList] = useState<BookingListItemDto[]>(initialState.bookings);
  const [selectedOfferId, setSelectedOfferId] = useState<string>(
    initialState.offers[0]?.productId ?? ""
  );

  const activeOffer = offers.find((o) => o.productId === selectedOfferId) ?? offers[0] ?? null;

  const [durationMinutes, setDurationMinutes] = useState<number>(
    activeOffer?.durationMinutes ?? 30
  );
  const [timezone, setTimezone] = useState<string>(activeOffer?.timezone ?? "Asia/Kolkata");
  const [weeklySlots, setWeeklySlots] = useState<WeeklySlotsMap>(
    activeOffer?.weeklySlots ?? {}
  );

  const [meetingDrafts, setMeetingDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialState.bookings.map((b) => [b.id, b.meetingUrl ?? ""]))
  );
  const [statusMessage, setStatusMessage] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSelectOffer(nextId: string) {
    setSelectedOfferId(nextId);
    const next = offers.find((o) => o.productId === nextId);
    if (next) {
      setDurationMinutes(next.durationMinutes);
      setTimezone(next.timezone);
      setWeeklySlots(next.weeklySlots);
    }
    setStatusMessage(null);
  }

  function updateDayWindows(day: WeekdayKey, nextWindows: TimeWindow[]) {
    setWeeklySlots((prev) => ({
      ...prev,
      [day]: nextWindows,
    }));
  }

  function toggleDay(day: WeekdayKey) {
    const current = weeklySlots[day] ?? [];
    if (current.length > 0) {
      updateDayWindows(day, []);
    } else {
      updateDayWindows(day, [{ start: "10:00", end: "17:00" }]);
    }
  }

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOffer || !canEdit) return;
    setStatusMessage(null);

    startTransition(async () => {
      const res = await saveBookingConfigAction(initialState.workspaceId, {
        productId: activeOffer.productId,
        durationMinutes,
        timezone,
        weeklySlots,
      });
      if (!res.ok) {
        setStatusMessage({ tone: "error", text: res.error });
        return;
      }
      setOffers((prev) =>
        prev.map((o) => (o.productId === res.data.config.productId ? res.data.config : o))
      );
      setStatusMessage({
        tone: "ok",
        text: `Saved availability for ${res.data.config.title}.`,
      });
    });
  }

  function handleUpdateBooking(
    bookingId: string,
    patch: { status?: "confirmed" | "cancelled"; meetingUrl?: string | null }
  ) {
    if (!canEdit) return;
    setStatusMessage(null);

    startTransition(async () => {
      const res = await updateBookingEntryAction(initialState.workspaceId, {
        bookingId,
        ...patch,
      });
      if (!res.ok) {
        setStatusMessage({ tone: "error", text: res.error });
        return;
      }
      setBookingsList((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? {
                ...b,
                status: res.data.booking.status,
                meetingUrl: res.data.booking.meetingUrl,
              }
            : b
        )
      );
      setStatusMessage({
        tone: "ok",
        text:
          patch.status === "cancelled"
            ? "Booking cancelled and slot reopened."
            : patch.status === "confirmed"
              ? "Booking confirmed."
              : "Meeting link saved.",
      });
    });
  }

  const confirmedCount = bookingsList.filter((b) => b.status === "confirmed").length;
  const pendingCount = bookingsList.filter((b) => b.status === "pending_payment").length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            1:1 Bookings & Availability
          </h1>
          <p className="mt-1 text-sm text-muted">
            Manage scheduled creator calls, attach meeting links, and set weekly booking windows.
          </p>
        </div>

        <Link
          href={`/@${initialState.workspaceHandle}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-surface-subtle"
        >
          <span>View Live Storefront</span>
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            statusMessage.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Summary metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-background p-4">
          <p className="text-xs font-medium text-muted">Total Bookings</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
            {bookingsList.length}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-background p-4">
          <p className="text-xs font-medium text-muted">Confirmed Sessions</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
            {confirmedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-background p-4">
          <p className="text-xs font-medium text-muted">Awaiting Payment</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
            {pendingCount}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-background p-4">
          <p className="text-xs font-medium text-muted">1:1 Offers</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
            {offers.length}
          </p>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        {/* Bookings list */}
        <section
          aria-labelledby={`${formId}-sessions-heading`}
          className="rounded-2xl border border-border bg-background p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id={`${formId}-sessions-heading`}
              className="flex items-center gap-2 text-lg font-bold text-foreground"
            >
              <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
              <span>Scheduled Sessions</span>
            </h2>
          </div>

          {bookingsList.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center">
              <p className="text-sm font-semibold text-foreground">No 1:1 bookings yet</p>
              <p className="mt-1 text-xs text-muted">
                When buyers pick a slot on your storefront checkout, their session appears here.
              </p>
            </div>
          ) : (
            <ul className="mt-5 space-y-4">
              {bookingsList.map((booking) => {
                const offerTz =
                  offers.find((o) => o.productId === booking.productId)?.timezone ?? timezone;
                const draftUrl = meetingDrafts[booking.id] ?? "";
                return (
                  <li
                    key={booking.id}
                    className="rounded-2xl border border-border bg-surface-subtle/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          {booking.productTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">{booking.buyerEmail}</p>
                        <p className="mt-1.5 flex items-center gap-1.5 font-mono text-xs text-foreground">
                          <Clock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                          <span>
                            {formatBookingRange(
                              booking.startsAtIso,
                              booking.endsAtIso,
                              offerTz
                            )}
                          </span>
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          STATUS_BADGES[booking.status]
                        }`}
                      >
                        {booking.status.replace("_", " ")}
                      </span>
                    </div>

                    {canEdit && (
                      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <label className="sr-only" htmlFor={`${formId}-meet-${booking.id}`}>
                          Meeting link for {booking.buyerEmail}
                        </label>
                        <div className="relative flex-1">
                          <Link2
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                            aria-hidden="true"
                          />
                          <input
                            id={`${formId}-meet-${booking.id}`}
                            type="url"
                            placeholder="https://meet.google.com/..."
                            value={draftUrl}
                            onChange={(e) =>
                              setMeetingDrafts((prev) => ({
                                ...prev,
                                [booking.id]: e.target.value,
                              }))
                            }
                            className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-9 pr-3 text-base text-foreground sm:text-sm"
                          />
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleUpdateBooking(booking.id, {
                                meetingUrl: draftUrl.trim() || null,
                              })
                            }
                            className="min-h-[44px] rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-50"
                          >
                            Save Link
                          </button>

                          {booking.status !== "confirmed" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                handleUpdateBooking(booking.id, { status: "confirmed" })
                              }
                              className="min-h-[44px] rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              Confirm
                            </button>
                          )}

                          {booking.status !== "cancelled" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                handleUpdateBooking(booking.id, { status: "cancelled" })
                              }
                              className="min-h-[44px] rounded-xl border border-red-200 bg-background px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Weekly availability editor */}
        <section
          aria-labelledby={`${formId}-avail-heading`}
          className="rounded-2xl border border-border bg-background p-5 sm:p-6"
        >
          <h2 id={`${formId}-avail-heading`} className="text-lg font-bold text-foreground">
            Weekly Availability
          </h2>
          <p className="mt-1 text-xs text-muted">
            Configure session length, timezone, and open hours for each 1:1 offer.
          </p>

          {!activeOffer ? (
            <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface-subtle p-6 text-center">
              <p className="text-sm font-semibold text-foreground">No 1:1 booking offers yet</p>
              <p className="mt-1 text-xs text-muted">
                Create a 1:1 Session offer in Storefront Studio to configure availability.
              </p>
              <Link
                href="/dashboard/storefront"
                className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-primary px-5 text-xs font-semibold text-primary-foreground"
              >
                Open Storefront Studio
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSaveConfig} className="mt-5 space-y-5">
              <div>
                <label
                  htmlFor={`${formId}-offer`}
                  className="block text-xs font-semibold text-foreground"
                >
                  1:1 Offer
                </label>
                <select
                  id={`${formId}-offer`}
                  value={activeOffer.productId}
                  onChange={(e) => handleSelectOffer(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:text-sm"
                >
                  {offers.map((o) => (
                    <option key={o.productId} value={o.productId}>
                      {o.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`${formId}-duration`}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Session Duration
                  </label>
                  <select
                    id={`${formId}-duration`}
                    value={durationMinutes}
                    disabled={!canEdit}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:text-sm"
                  >
                    {BOOKING_DURATIONS.map((mins) => (
                      <option key={mins} value={mins}>
                        {mins} minutes
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-timezone`}
                    className="block text-xs font-semibold text-foreground"
                  >
                    Creator Timezone
                  </label>
                  <select
                    id={`${formId}-timezone`}
                    value={timezone}
                    disabled={!canEdit}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-border bg-background px-3 text-base text-foreground sm:text-sm"
                  >
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-xs font-semibold text-foreground">
                  Weekly Open Windows
                </legend>
                {WEEKDAY_KEYS.map((day) => {
                  const windows = weeklySlots[day] ?? [];
                  const enabled = windows.length > 0;
                  return (
                    <div
                      key={day}
                      className="rounded-xl border border-border bg-surface-subtle/40 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={!canEdit}
                            onChange={() => toggleDay(day)}
                            className="h-4 w-4 rounded border-border accent-primary"
                          />
                          <span>{WEEKDAY_LABELS[day]}</span>
                        </label>

                        {enabled && canEdit && windows.length < 3 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDayWindows(day, [
                                ...windows,
                                { start: "15:00", end: "18:00" },
                              ])
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-surface-subtle"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Add window</span>
                          </button>
                        )}
                      </div>

                      {enabled ? (
                        <div className="mt-2 space-y-2">
                          {windows.map((win, idx) => (
                            <div key={idx} className="flex flex-wrap items-center gap-2">
                              <input
                                type="time"
                                aria-label={`${WEEKDAY_LABELS[day]} window ${idx + 1} start`}
                                value={win.start}
                                disabled={!canEdit}
                                onChange={(e) => {
                                  const next = [...windows];
                                  next[idx] = { ...win, start: e.target.value };
                                  updateDayWindows(day, next);
                                }}
                                className="min-h-[44px] rounded-xl border border-border bg-background px-2.5 font-mono text-sm text-foreground"
                              />
                              <span className="text-xs text-muted">to</span>
                              <input
                                type="time"
                                aria-label={`${WEEKDAY_LABELS[day]} window ${idx + 1} end`}
                                value={win.end}
                                disabled={!canEdit}
                                onChange={(e) => {
                                  const next = [...windows];
                                  next[idx] = { ...win, end: e.target.value };
                                  updateDayWindows(day, next);
                                }}
                                className="min-h-[44px] rounded-xl border border-border bg-background px-2.5 font-mono text-sm text-foreground"
                              />
                              {canEdit && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${WEEKDAY_LABELS[day]} window ${idx + 1}`}
                                  onClick={() =>
                                    updateDayWindows(
                                      day,
                                      windows.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-border bg-background text-muted hover:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-1 text-xs text-muted">Unavailable</p>
                      )}
                    </div>
                  );
                })}
              </fieldset>

              {canEdit && (
                <button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[44px] w-full rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Saving Availability..." : "Save Availability"}
                </button>
              )}
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
