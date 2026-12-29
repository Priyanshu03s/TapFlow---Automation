import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb, type TapFlowDb } from "@/db";
import { user } from "@/db/auth-schema";
import { bookings, workspaceMembers } from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { upsertProduct } from "@/modules/storefront/service";
import {
  getBookingDashboardState,
  getPublicBookingSlotsForProduct,
  saveBookingConfig,
  updateBookingEntry,
} from "@/modules/bookings/service";

describe("Plan 6: Bookings & Calendar Availability Service", () => {
  let db: TapFlowDb;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
  });

  async function seedUser(id: string, email: string) {
    await db.insert(user).values({
      id,
      name: id,
      email,
      emailVerified: true,
    });
  }

  it("enforces analyst read vs editor mutate RBAC, saves availability, excludes active bookings, and updates meetingUrl", async () => {
    await seedUser("u_owner", "owner@tapflow.test");
    await seedUser("u_analyst", "analyst@tapflow.test");
    await seedUser("u_stranger", "stranger@tapflow.test");

    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "coachbooking",
      displayName: "Coach Booking",
    });

    await db.insert(workspaceMembers).values({
      id: "mem_analyst",
      workspaceId: ws.id,
      userId: "u_analyst",
      role: "analyst",
    });

    const { product: offer } = await upsertProduct(db, "u_owner", ws.id, {
      title: "1:1 Strategy Session",
      kind: "booking_1on1",
      priceMinor: 99900,
      currency: "INR",
      status: "published",
    });

    // Analyst can read dashboard state
    const state = await getBookingDashboardState(db, {
      workspaceId: ws.id,
      userId: "u_analyst",
    });
    expect(state.offers).toHaveLength(1);
    expect(state.offers[0].hasSavedConfig).toBe(false);

    // Analyst cannot save availability config
    await expect(
      saveBookingConfig(db, {
        workspaceId: ws.id,
        userId: "u_analyst",
        input: {
          productId: offer.id,
          durationMinutes: 45,
          timezone: "Asia/Kolkata",
          weeklySlots: { mon: [{ start: "10:00", end: "12:00" }] },
        },
      })
    ).rejects.toThrow(/Forbidden/i);

    // Owner saves availability config
    const saved = await saveBookingConfig(db, {
      workspaceId: ws.id,
      userId: "u_owner",
      input: {
        productId: offer.id,
        durationMinutes: 60,
        timezone: "Asia/Kolkata",
        weeklySlots: { mon: [{ start: "10:00", end: "12:00" }] },
      },
    });
    expect(saved.config.durationMinutes).toBe(60);
    expect(saved.config.hasSavedConfig).toBe(true);

    // Insert 1 confirmed booking at 10:00 IST on Monday 2026-12-07 (04:30Z - 05:30Z)
    await db.insert(bookings).values({
      id: "bk_one",
      workspaceId: ws.id,
      productId: offer.id,
      orderId: "ord_one",
      buyerEmail: "buyer@example.com",
      startsAt: new Date("2026-12-07T04:30:00.000Z"),
      endsAt: new Date("2026-12-07T05:30:00.000Z"),
      status: "confirmed",
    });

    // Public slots API helper excludes 10:00 IST and returns 11:00 IST (05:30Z)
    const now = new Date("2026-12-07T03:00:00.000Z");
    const publicSlots = await getPublicBookingSlotsForProduct(db, {
      handle: "coachbooking",
      productId: offer.id,
      now,
    });
    expect(publicSlots).not.toBeNull();
    expect(publicSlots!.slots.some((s) => s.startsAtIso === "2026-12-07T04:30:00.000Z")).toBe(false);
    expect(publicSlots!.slots.some((s) => s.startsAtIso === "2026-12-07T05:30:00.000Z")).toBe(true);

    // Owner sets https:// meetingUrl on booking; stranger is blocked
    await expect(
      updateBookingEntry(db, {
        workspaceId: ws.id,
        userId: "u_stranger",
        input: { bookingId: "bk_one", meetingUrl: "https://meet.google.com/xyz-abcd-efg" },
      })
    ).rejects.toThrow(/Forbidden/i);

    const updated = await updateBookingEntry(db, {
      workspaceId: ws.id,
      userId: "u_owner",
      input: {
        bookingId: "bk_one",
        meetingUrl: "https://meet.google.com/xyz-abcd-efg",
      },
    });
    expect(updated.booking.meetingUrl).toBe("https://meet.google.com/xyz-abcd-efg");

    // Cancelling booking frees the 10:00 IST slot again
    await updateBookingEntry(db, {
      workspaceId: ws.id,
      userId: "u_owner",
      input: { bookingId: "bk_one", status: "cancelled" },
    });
    const slotsAfterCancel = await getPublicBookingSlotsForProduct(db, {
      handle: "coachbooking",
      productId: offer.id,
      now,
    });
    expect(
      slotsAfterCancel!.slots.some((s) => s.startsAtIso === "2026-12-07T04:30:00.000Z")
    ).toBe(true);
  });
});
