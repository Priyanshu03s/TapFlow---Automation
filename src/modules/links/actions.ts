"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  deleteShortLink,
  toggleShortLinkStatus,
  upsertShortLink,
  type ShortLinkStatus,
  type UpsertShortLinkInput,
} from "./service";

type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedLinkAction<T>(
  handler: (db: TapFlowDb, userId: string) => Promise<T>
): Promise<ActionResult<T>> {
  try {
    const auth = await getAuth();
    const sessionData = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    if (!sessionData?.user || !sessionData.session) {
      return { ok: false, error: "Unauthorized: please sign in to continue" };
    }
    const db = await getInitializedDb();
    const data = await handler(db, sessionData.user.id);
    revalidatePath("/dashboard/links");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    }
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Unable to save short link right now." };
  }
}

export async function upsertShortLinkAction(workspaceId: string, input: UpsertShortLinkInput) {
  return runAuthorizedLinkAction((db, userId) => upsertShortLink(db, userId, workspaceId, input));
}

export async function toggleShortLinkStatusAction(
  workspaceId: string,
  linkId: string,
  status: ShortLinkStatus
) {
  return runAuthorizedLinkAction((db, userId) =>
    toggleShortLinkStatus(db, userId, workspaceId, linkId, status)
  );
}

export async function deleteShortLinkAction(workspaceId: string, linkId: string) {
  return runAuthorizedLinkAction((db, userId) => deleteShortLink(db, userId, workspaceId, linkId));
}
