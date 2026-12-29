"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  deleteCoupon,
  sendAudienceBroadcast,
  toggleCouponStatus,
  upsertCoupon,
  type CouponStatus,
  type SendBroadcastInput,
  type UpsertCouponInput,
} from "./service";

export type AudienceActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedAction<T>(
  handler: (ctx: { db: TapFlowDb; userId: string }) => Promise<T>
): Promise<AudienceActionResult<T>> {
  try {
    const auth = await getAuth();
    const sessionData = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    if (!sessionData?.user) {
      return { ok: false, error: "Unauthorized: please sign in to continue" };
    }

    const db = await getInitializedDb();
    const data = await handler({ db, userId: sessionData.user.id });
    revalidatePath("/dashboard/audience");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    }
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

export async function upsertCouponAction(workspaceId: string, input: UpsertCouponInput) {
  return runAuthorizedAction(({ db, userId }) =>
    upsertCoupon(db, userId, workspaceId, input)
  );
}

export async function toggleCouponStatusAction(
  workspaceId: string,
  couponId: string,
  nextStatus: CouponStatus
) {
  return runAuthorizedAction(({ db, userId }) =>
    toggleCouponStatus(db, userId, workspaceId, couponId, nextStatus)
  );
}

export async function deleteCouponAction(workspaceId: string, couponId: string) {
  return runAuthorizedAction(({ db, userId }) =>
    deleteCoupon(db, userId, workspaceId, couponId)
  );
}

export async function sendAudienceBroadcastAction(
  workspaceId: string,
  input: SendBroadcastInput
) {
  return runAuthorizedAction(({ db, userId }) =>
    sendAudienceBroadcast(db, userId, workspaceId, input)
  );
}
