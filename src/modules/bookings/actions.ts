"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  saveBookingConfig,
  updateBookingEntry,
  type BookingOfferConfigDto,
  type UpdateBookingEntryInput,
} from "./service";
import type { BookingConfigInput } from "./slots";

export type BookingActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedBookingAction<T>(
  handler: (ctx: { db: TapFlowDb; userId: string }) => Promise<T>,
  getHandle?: (result: T) => string | undefined
): Promise<BookingActionResult<T>> {
  try {
    const auth = await getAuth();
    const sessionData = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    if (!sessionData?.user || !sessionData.session) {
      return { ok: false, error: "Unauthorized: please sign in to continue." };
    }
    const db = await getInitializedDb();
    const result = await handler({ db, userId: sessionData.user.id });

    revalidatePath("/dashboard/bookings");
    const handle = getHandle?.(result);
    if (handle) {
      revalidatePath(`/@${handle}`);
    }
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid booking input." };
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Booking action failed.",
    };
  }
}

export async function saveBookingConfigAction(
  workspaceId: string,
  input: BookingConfigInput
): Promise<BookingActionResult<{ config: BookingOfferConfigDto }>> {
  return runAuthorizedBookingAction(
    async ({ db, userId }) => saveBookingConfig(db, { workspaceId, userId, input }),
    (res) => res.handle
  );
}

export async function updateBookingEntryAction(
  workspaceId: string,
  input: UpdateBookingEntryInput
): Promise<
  BookingActionResult<{
    booking: {
      id: string;
      status: "confirmed" | "pending_payment" | "cancelled";
      meetingUrl: string | null;
    };
  }>
> {
  return runAuthorizedBookingAction(
    async ({ db, userId }) => updateBookingEntry(db, { workspaceId, userId, input }),
    (res) => res.handle
  );
}
