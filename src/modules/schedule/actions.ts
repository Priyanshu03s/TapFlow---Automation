"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  deleteScheduledPost,
  moveScheduledPostDate,
  publishScheduledPostNow,
  upsertScheduledPost,
  type UpsertScheduledPostInput,
} from "./service";

export type ScheduleActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedAction<T>(
  handler: (ctx: { db: TapFlowDb; userId: string }) => Promise<T>
): Promise<ScheduleActionResult<T>> {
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
    revalidatePath("/dashboard/schedule");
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

export async function upsertScheduledPostAction(
  workspaceId: string,
  input: UpsertScheduledPostInput
) {
  return runAuthorizedAction(({ db, userId }) =>
    upsertScheduledPost(db, userId, workspaceId, input)
  );
}

export async function moveScheduledPostDateAction(
  workspaceId: string,
  postId: string,
  targetYmd: string
) {
  return runAuthorizedAction(({ db, userId }) =>
    moveScheduledPostDate(db, userId, workspaceId, postId, targetYmd)
  );
}

export async function publishScheduledPostNowAction(workspaceId: string, postId: string) {
  return runAuthorizedAction(({ db, userId }) =>
    publishScheduledPostNow(db, userId, workspaceId, postId)
  );
}

export async function deleteScheduledPostAction(workspaceId: string, postId: string) {
  return runAuthorizedAction(({ db, userId }) =>
    deleteScheduledPost(db, userId, workspaceId, postId)
  );
}
