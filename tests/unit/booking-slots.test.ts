import { describe, expect, it } from "vitest";
import {
  bookingConfigInputSchema,
  DEFAULT_WEEKLY_SLOTS,
  generateAvailableBookingSlots,
  meetingUrlSchema,
} from "@/modules/bookings/slots";

describe("Booking Slots & Validation Engine", () => {
  it("validates IANA timezones, HH:MM windows, and rejects inverted or malformed windows", () => {
    const valid = bookingConfigInputSchema.safeParse({
      productId: "prd_123",
      durationMinutes: 30,
      timezone: "Asia/Kolkata",
      weeklySlots: DEFAULT_WEEKLY_SLOTS,
    });
    expect(valid.success).toBe(true);

    const badTz = bookingConfigInputSchema.safeParse({
      productId: "prd_123",
      durationMinutes: 30,
      timezone: "Mars/Olympus",
      weeklySlots: DEFAULT_WEEKLY_SLOTS,
    });
    expect(badTz.success).toBe(false);

    const invertedWindow = bookingConfigInputSchema.safeParse({
      productId: "prd_123",
      durationMinutes: 30,
      timezone: "Asia/Kolkata",
      weeklySlots: { mon: [{ start: "14:00", end: "12:00" }] },
    });
    expect(invertedWindow.success).toBe(false);
  });

  it("enforces https://-only meetingUrl and allows clearing to null/empty", () => {
    expect(meetingUrlSchema.parse("https://meet.google.com/abc-defg-hij")).toBe(
      "https://meet.google.com/abc-defg-hij"
    );
    expect(meetingUrlSchema.parse("")).toBeNull();
    expect(meetingUrlSchema.parse(null)).toBeNull();
    expect(() => meetingUrlSchema.parse("http://meet.google.com/abc")).toThrow();
    expect(() => meetingUrlSchema.parse("javascript:alert(1)")).toThrow();
  });

  it("generates conflict-free slots in creator IANA timezone and excludes booked intervals & past lead buffer", () => {
    // 2026-12-07 is a Monday (UTC 04:00 = 09:30 IST)
    const now = new Date("2026-12-07T04:00:00.000Z");
    const slots = generateAvailableBookingSlots({
      durationMinutes: 30,
      timezone: "Asia/Kolkata",
      weeklySlots: {
        mon: [{ start: "10:00", end: "11:30" }], // 04:30Z, 05:00Z, 05:30Z
      },
      // Book 10:30–11:00 IST (05:00Z–05:30Z)
      bookedIntervals: [
        {
          startsAt: new Date("2026-12-07T05:00:00.000Z"),
          endsAt: new Date("2026-12-07T05:30:00.000Z"),
        },
      ],
      now,
      daysAhead: 2,
    });

    // 10:00 IST (04:30Z) is exactly 30m from now (excluded if <= now + 30m, wait: let's make sure 04:30Z >= now + 30m is included!)
    // Actually 10:00 IST = 04:30Z, which is >= 04:00Z + 30m, so 10:00 IST is available, 10:30 IST is booked, 11:00 IST is available.
    expect(slots.map((s) => s.startsAtIso)).toEqual([
      "2026-12-07T04:30:00.000Z",
      "2026-12-07T05:30:00.000Z",
    ]);
  });
});
