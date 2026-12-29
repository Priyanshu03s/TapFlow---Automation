"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Clock } from "lucide-react";
import type { AvailableBookingSlot } from "@/modules/bookings/slots";

interface BookingSlotPickerProps {
  handle: string;
  productId: string;
  selectedStartsAt: string | null;
  onSelect: (startsAtIso: string | null, durationMinutes: number | null) => void;
}

export function BookingSlotPicker({
  handle,
  productId,
  selectedStartsAt,
  onSelect,
}: BookingSlotPickerProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timezone, setTimezone] = useState<string>("Asia/Kolkata");
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [slots, setSlots] = useState<AvailableBookingSlot[]>([]);
  const [activeDateKey, setActiveDateKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(
      `/api/storefront/bookings/slots?handle=${encodeURIComponent(handle)}&productId=${encodeURIComponent(productId)}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        if (!res.ok) throw new Error("Unable to load available time slots.");
        return (await res.json()) as {
          ok: boolean;
          timezone: string;
          durationMinutes: number;
          slots: AvailableBookingSlot[];
        };
      })
      .then((data) => {
        if (cancelled) return;
        setTimezone(data.timezone);
        setDurationMinutes(data.durationMinutes);
        setSlots(data.slots);
        if (data.slots.length > 0) {
          setActiveDateKey(data.slots[0].dateKey);
          onSelect(data.slots[0].startsAtIso, data.durationMinutes);
        } else {
          setActiveDateKey(null);
          onSelect(null, data.durationMinutes);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Unable to load slots.");
        onSelect(null, null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle, productId]);

  const dateGroups = useMemo(() => {
    const map = new Map<string, { dateLabel: string; slots: AvailableBookingSlot[] }>();
    for (const s of slots) {
      const group = map.get(s.dateKey) ?? { dateLabel: s.dateLabel, slots: [] };
      group.slots.push(s);
      map.set(s.dateKey, group);
    }
    return Array.from(map.entries()).map(([dateKey, value]) => ({
      dateKey,
      ...value,
    }));
  }, [slots]);

  const activeSlots =
    dateGroups.find((g) => g.dateKey === activeDateKey)?.slots ?? dateGroups[0]?.slots ?? [];

  return (
    <div className="rounded-xl border border-[var(--store-border)] bg-[var(--store-bg)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--store-ink)]">
          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Choose a 1:1 time slot ({durationMinutes} min)</span>
        </p>
        <span className="font-mono text-[11px] text-[var(--store-muted)]">{timezone}</span>
      </div>

      {loading ? (
        <p className="mt-2.5 text-xs text-[var(--store-muted)]">Loading open slots...</p>
      ) : error ? (
        <p className="mt-2.5 text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : dateGroups.length === 0 ? (
        <p className="mt-2.5 text-xs text-[var(--store-muted)]">
          No open slots in the next 14 days. Check back soon.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select booking date">
            {dateGroups.slice(0, 6).map((group) => {
              const isSelected = group.dateKey === (activeDateKey ?? dateGroups[0]?.dateKey);
              return (
                <button
                  key={group.dateKey}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setActiveDateKey(group.dateKey);
                    if (group.slots[0]) {
                      onSelect(group.slots[0].startsAtIso, durationMinutes);
                    }
                  }}
                  className={
                    isSelected
                      ? "min-h-[38px] rounded-lg border-2 border-[var(--store-accent)] px-2.5 text-xs font-semibold text-[var(--store-ink)]"
                      : "min-h-[38px] rounded-lg border border-[var(--store-border)] px-2.5 text-xs font-medium text-[var(--store-muted)]"
                  }
                >
                  {group.dateLabel}
                </button>
              );
            })}
          </div>

          <div
            className="grid grid-cols-3 gap-1.5 sm:grid-cols-4"
            role="group"
            aria-label="Select booking time"
          >
            {activeSlots.slice(0, 12).map((slot) => {
              const isSelected = selectedStartsAt === slot.startsAtIso;
              return (
                <button
                  key={slot.startsAtIso}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(slot.startsAtIso, durationMinutes)}
                  className={
                    isSelected
                      ? "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border-2 border-[var(--store-accent)] bg-[var(--store-surface)] px-2 font-mono text-xs font-semibold text-[var(--store-ink)]"
                      : "inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border border-[var(--store-border)] px-2 font-mono text-xs text-[var(--store-muted)]"
                  }
                >
                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{slot.timeLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
