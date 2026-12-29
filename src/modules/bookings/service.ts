import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { bookingConfigs, bookings, products, workspaces } from "@/db/schema";
import { normalizeHandle } from "@/modules/workspaces/reserved-handles";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import {
  bookingConfigInputSchema,
  DEFAULT_WEEKLY_SLOTS,
  generateAvailableBookingSlots,
  meetingUrlSchema,
  type AvailableBookingSlot,
  type BookingConfigInput,
  type WeeklySlotsMap,
} from "./slots";

export interface BookingOfferConfigDto {
  productId: string;
  title: string;
  slug: string;
  status: string;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
  timezone: string;
  weeklySlots: WeeklySlotsMap;
  hasSavedConfig: boolean;
}

export interface BookingListItemDto {
  id: string;
  productId: string;
  productTitle: string;
  orderId: string | null;
  buyerEmail: string;
  startsAtIso: string;
  endsAtIso: string;
  status: "confirmed" | "pending_payment" | "cancelled";
  meetingUrl: string | null;
  createdAtIso: string;
}

export interface BookingDashboardStateDto {
  workspaceId: string;
  workspaceHandle: string;
  workspaceDisplayName: string;
  offers: BookingOfferConfigDto[];
  bookings: BookingListItemDto[];
}

export interface PublicBookingSlotsDto {
  productId: string;
  durationMinutes: number;
  timezone: string;
  slots: AvailableBookingSlot[];
}

const updateBookingEntrySchema = z.object({
  bookingId: z.string().min(1).max(128),
  status: z.enum(["confirmed", "cancelled"]).optional(),
  meetingUrl: meetingUrlSchema.optional(),
});

export type UpdateBookingEntryInput = z.input<typeof updateBookingEntrySchema>;

export async function getBookingDashboardState(
  db: TapFlowDb,
  params: { workspaceId: string; userId: string }
): Promise<BookingDashboardStateDto> {
  await requireWorkspaceRole(db, params.userId, params.workspaceId, "analyst");

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
    })
    .from(workspaces)
    .where(eq(workspaces.id, params.workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found.");
  }

  const bookingProducts = await db
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      status: products.status,
      priceMinor: products.priceMinor,
      currency: products.currency,
    })
    .from(products)
    .where(and(eq(products.workspaceId, ws.id), eq(products.kind, "booking_1on1")))
    .orderBy(products.sortOrder, products.createdAt);

  const configs = await db
    .select({
      productId: bookingConfigs.productId,
      durationMinutes: bookingConfigs.durationMinutes,
      timezone: bookingConfigs.timezone,
      weeklySlotsJson: bookingConfigs.weeklySlotsJson,
    })
    .from(bookingConfigs)
    .where(eq(bookingConfigs.workspaceId, ws.id));

  const configByProductId = new Map(configs.map((c) => [c.productId, c]));
  const titleByProductId = new Map(bookingProducts.map((p) => [p.id, p.title]));

  const offers: BookingOfferConfigDto[] = bookingProducts.map((p) => {
    const cfg = configByProductId.get(p.id);
    return {
      productId: p.id,
      title: p.title,
      slug: p.slug,
      status: p.status,
      priceMinor: p.priceMinor,
      currency: p.currency,
      durationMinutes: cfg?.durationMinutes ?? 30,
      timezone: cfg?.timezone ?? "Asia/Kolkata",
      weeklySlots: (cfg?.weeklySlotsJson as WeeklySlotsMap | undefined) ?? DEFAULT_WEEKLY_SLOTS,
      hasSavedConfig: Boolean(cfg),
    };
  });

  const bookingRows = await db
    .select({
      id: bookings.id,
      productId: bookings.productId,
      orderId: bookings.orderId,
      buyerEmail: bookings.buyerEmail,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      status: bookings.status,
      meetingUrl: bookings.meetingUrl,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .where(eq(bookings.workspaceId, ws.id))
    .orderBy(desc(bookings.startsAt))
    .limit(50);

  return {
    workspaceId: ws.id,
    workspaceHandle: ws.handle,
    workspaceDisplayName: ws.displayName,
    offers,
    bookings: bookingRows.map((row) => ({
      id: row.id,
      productId: row.productId,
      productTitle: titleByProductId.get(row.productId) ?? "1:1 Session",
      orderId: row.orderId,
      buyerEmail: row.buyerEmail,
      startsAtIso: row.startsAt.toISOString(),
      endsAtIso: row.endsAt.toISOString(),
      status:
        row.status === "confirmed" || row.status === "cancelled"
          ? row.status
          : "pending_payment",
      meetingUrl: row.meetingUrl,
      createdAtIso: row.createdAt.toISOString(),
    })),
  };
}

export async function saveBookingConfig(
  db: TapFlowDb,
  params: { workspaceId: string; userId: string; input: BookingConfigInput }
): Promise<{ handle: string; config: BookingOfferConfigDto }> {
  await requireWorkspaceRole(db, params.userId, params.workspaceId, "editor");
  const parsed = bookingConfigInputSchema.parse(params.input);

  const [ws] = await db
    .select({ id: workspaces.id, handle: workspaces.handle })
    .from(workspaces)
    .where(eq(workspaces.id, params.workspaceId))
    .limit(1);
  if (!ws) throw new UserFacingError("Workspace not found.");

  const [product] = await db
    .select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      status: products.status,
      priceMinor: products.priceMinor,
      currency: products.currency,
      kind: products.kind,
    })
    .from(products)
    .where(and(eq(products.id, parsed.productId), eq(products.workspaceId, ws.id)))
    .limit(1);

  if (!product || product.kind !== "booking_1on1") {
    throw new UserFacingError("1:1 booking offer not found in this workspace.");
  }

  const [existing] = await db
    .select({ id: bookingConfigs.id })
    .from(bookingConfigs)
    .where(
      and(
        eq(bookingConfigs.workspaceId, ws.id),
        eq(bookingConfigs.productId, product.id)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(bookingConfigs)
      .set({
        durationMinutes: parsed.durationMinutes,
        timezone: parsed.timezone,
        weeklySlotsJson: parsed.weeklySlots as Record<
          string,
          Array<{ start: string; end: string }>
        >,
      })
      .where(eq(bookingConfigs.id, existing.id));
  } else {
    await db.insert(bookingConfigs).values({
      id: `bkc_${nanoid(16)}`,
      workspaceId: ws.id,
      productId: product.id,
      durationMinutes: parsed.durationMinutes,
      timezone: parsed.timezone,
      weeklySlotsJson: parsed.weeklySlots as Record<
        string,
        Array<{ start: string; end: string }>
      >,
    });
  }

  return {
    handle: ws.handle,
    config: {
      productId: product.id,
      title: product.title,
      slug: product.slug,
      status: product.status,
      priceMinor: product.priceMinor,
      currency: product.currency,
      durationMinutes: parsed.durationMinutes,
      timezone: parsed.timezone,
      weeklySlots: parsed.weeklySlots,
      hasSavedConfig: true,
    },
  };
}

export async function updateBookingEntry(
  db: TapFlowDb,
  params: { workspaceId: string; userId: string; input: UpdateBookingEntryInput }
): Promise<{
  handle: string;
  booking: { id: string; status: "confirmed" | "pending_payment" | "cancelled"; meetingUrl: string | null };
}> {
  await requireWorkspaceRole(db, params.userId, params.workspaceId, "editor");
  const parsed = updateBookingEntrySchema.parse(params.input);

  const [ws] = await db
    .select({ id: workspaces.id, handle: workspaces.handle })
    .from(workspaces)
    .where(eq(workspaces.id, params.workspaceId))
    .limit(1);
  if (!ws) throw new UserFacingError("Workspace not found.");

  const [existing] = await db
    .select({
      id: bookings.id,
      status: bookings.status,
      meetingUrl: bookings.meetingUrl,
    })
    .from(bookings)
    .where(and(eq(bookings.id, parsed.bookingId), eq(bookings.workspaceId, ws.id)))
    .limit(1);

  if (!existing) {
    throw new UserFacingError("Booking not found in this workspace.");
  }

  const nextStatus = parsed.status ?? existing.status;
  const nextMeetingUrl =
    parsed.meetingUrl !== undefined ? parsed.meetingUrl : existing.meetingUrl;

  await db
    .update(bookings)
    .set({
      status: nextStatus,
      meetingUrl: nextMeetingUrl,
    })
    .where(and(eq(bookings.id, existing.id), eq(bookings.workspaceId, ws.id)));

  return {
    handle: ws.handle,
    booking: {
      id: existing.id,
      status:
        nextStatus === "confirmed" || nextStatus === "cancelled"
          ? nextStatus
          : "pending_payment",
      meetingUrl: nextMeetingUrl,
    },
  };
}

export async function getPublicBookingSlotsForProduct(
  db: TapFlowDb,
  params: { handle: string; productId: string; now?: Date }
): Promise<PublicBookingSlotsDto | null> {
  const cleanHandle = normalizeHandle(params.handle);
  if (!cleanHandle) return null;

  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(sql`LOWER(${workspaces.handle}) = ${cleanHandle}`)
    .limit(1);
  if (!ws) return null;

  const [product] = await db
    .select({ id: products.id, kind: products.kind, status: products.status })
    .from(products)
    .where(and(eq(products.id, params.productId), eq(products.workspaceId, ws.id)))
    .limit(1);
  if (!product || product.kind !== "booking_1on1" || product.status !== "published") {
    return null;
  }

  const [cfg] = await db
    .select({
      durationMinutes: bookingConfigs.durationMinutes,
      timezone: bookingConfigs.timezone,
      weeklySlotsJson: bookingConfigs.weeklySlotsJson,
    })
    .from(bookingConfigs)
    .where(
      and(eq(bookingConfigs.workspaceId, ws.id), eq(bookingConfigs.productId, product.id))
    )
    .limit(1);

  const durationMinutes = cfg?.durationMinutes ?? 30;
  const timezone = cfg?.timezone ?? "Asia/Kolkata";
  const weeklySlots =
    (cfg?.weeklySlotsJson as WeeklySlotsMap | undefined) ?? DEFAULT_WEEKLY_SLOTS;

  const now = params.now ?? new Date();
  const activeBookings = await db
    .select({
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.workspaceId, ws.id),
        inArray(bookings.status, ["confirmed", "pending_payment"]),
        gte(bookings.endsAt, now)
      )
    );

  const slots = generateAvailableBookingSlots({
    durationMinutes,
    timezone,
    weeklySlots,
    bookedIntervals: activeBookings,
    now,
    daysAhead: 14,
  });

  return {
    productId: product.id,
    durationMinutes,
    timezone,
    slots,
  };
}
