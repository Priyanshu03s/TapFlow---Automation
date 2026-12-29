import { z } from "zod";

export const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export const BOOKING_DURATIONS = [15, 30, 45, 60, 90] as const;

export const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Dubai",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
] as const;

const TIME_HH_MM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function isValidIanaTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const timeWindowSchema = z
  .object({
    start: z.string().regex(TIME_HH_MM_RE, "Use 24-hour HH:MM format (e.g. 10:00)."),
    end: z.string().regex(TIME_HH_MM_RE, "Use 24-hour HH:MM format (e.g. 17:00)."),
  })
  .refine((w) => toMinutes(w.start) < toMinutes(w.end), {
    message: "End time must be after start time.",
  });

export type TimeWindow = z.infer<typeof timeWindowSchema>;

export const weeklySlotsSchema = z
  .object({
    mon: z.array(timeWindowSchema).max(6).optional(),
    tue: z.array(timeWindowSchema).max(6).optional(),
    wed: z.array(timeWindowSchema).max(6).optional(),
    thu: z.array(timeWindowSchema).max(6).optional(),
    fri: z.array(timeWindowSchema).max(6).optional(),
    sat: z.array(timeWindowSchema).max(6).optional(),
    sun: z.array(timeWindowSchema).max(6).optional(),
  })
  .default({});

export type WeeklySlotsMap = Partial<Record<WeekdayKey, TimeWindow[]>>;

export const bookingConfigInputSchema = z.object({
  productId: z.string().min(1).max(128),
  durationMinutes: z.number().int().min(15).max(180),
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine(isValidIanaTimeZone, "Invalid IANA timezone."),
  weeklySlots: weeklySlotsSchema,
});

export type BookingConfigInput = z.infer<typeof bookingConfigInputSchema>;

export const meetingUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((raw) => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (val) => {
      if (val === null) return true;
      try {
        const url = new URL(val);
        return url.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Meeting link must be a valid https:// URL." }
  );

export const DEFAULT_WEEKLY_SLOTS: WeeklySlotsMap = {
  mon: [
    { start: "10:00", end: "13:00" },
    { start: "15:00", end: "18:00" },
  ],
  tue: [
    { start: "10:00", end: "13:00" },
    { start: "15:00", end: "18:00" },
  ],
  wed: [
    { start: "10:00", end: "13:00" },
    { start: "15:00", end: "18:00" },
  ],
  thu: [
    { start: "10:00", end: "13:00" },
    { start: "15:00", end: "18:00" },
  ],
  fri: [
    { start: "10:00", end: "13:00" },
    { start: "15:00", end: "18:00" },
  ],
  sat: [],
  sun: [],
};

export interface AvailableBookingSlot {
  startsAtIso: string;
  endsAtIso: string;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
}

const SHORT_WEEKDAY_TO_KEY: Record<string, WeekdayKey> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

function getZonedDateParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    weekdayKey: SHORT_WEEKDAY_TO_KEY[map.weekday] ?? "mon",
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Converts a wall-clock date+time in an IANA timezone to a UTC Date. */
function zonedWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = new Date(targetWallMs);
  for (let i = 0; i < 2; i++) {
    const p = getZonedDateParts(guess, timeZone);
    const guessWallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diff = targetWallMs - guessWallMs;
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }
  return guess;
}

export function generateAvailableBookingSlots(params: {
  durationMinutes: number;
  timezone: string;
  weeklySlots: WeeklySlotsMap;
  bookedIntervals: Array<{ startsAt: Date; endsAt: Date }>;
  now?: Date;
  daysAhead?: number;
  minLeadMinutes?: number;
}): AvailableBookingSlot[] {
  const now = params.now ?? new Date();
  const daysAhead = params.daysAhead ?? 14;
  const minLeadMs = (params.minLeadMinutes ?? 30) * 60_000;
  const earliestAllowedMs = now.getTime() + minLeadMs;
  const durationMs = params.durationMinutes * 60_000;
  const tz = isValidIanaTimeZone(params.timezone) ? params.timezone : "Asia/Kolkata";

  const startParts = getZonedDateParts(now, tz);
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  });

  const results: AvailableBookingSlot[] = [];

  for (let offset = 0; offset < daysAhead; offset++) {
    const calendarRef = new Date(
      Date.UTC(startParts.year, startParts.month - 1, startParts.day + offset, 12, 0, 0)
    );
    const year = calendarRef.getUTCFullYear();
    const month = calendarRef.getUTCMonth() + 1;
    const day = calendarRef.getUTCDate();
    const dayKey = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    const noonUtc = zonedWallClockToUtc(year, month, day, 12, 0, tz);
    const { weekdayKey } = getZonedDateParts(noonUtc, tz);
    const windows = params.weeklySlots[weekdayKey] ?? [];
    if (windows.length === 0) continue;

    for (const window of windows) {
      const startMins = toMinutes(window.start);
      const endMins = toMinutes(window.end);
      for (let m = startMins; m + params.durationMinutes <= endMins; m += params.durationMinutes) {
        const h = Math.floor(m / 60);
        const min = m % 60;
        const slotStart = zonedWallClockToUtc(year, month, day, h, min, tz);
        const slotStartMs = slotStart.getTime();
        if (slotStartMs < earliestAllowedMs) continue;

        const slotEnd = new Date(slotStartMs + durationMs);
        const slotEndMs = slotEnd.getTime();

        const hasOverlap = params.bookedIntervals.some(
          (b) => slotStartMs < b.endsAt.getTime() && slotEndMs > b.startsAt.getTime()
        );
        if (hasOverlap) continue;

        results.push({
          startsAtIso: slotStart.toISOString(),
          endsAtIso: slotEnd.toISOString(),
          dateKey: dayKey,
          dateLabel: dateFormatter.format(slotStart),
          timeLabel: timeFormatter.format(slotStart),
        });
      }
    }
  }

  return results;
}
