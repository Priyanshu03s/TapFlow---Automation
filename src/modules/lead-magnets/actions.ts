"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  cloneLeadMagnetTemplateByCode,
  listCampaignEntries,
  pickGiveawayWinner,
  toggleLeadMagnetStatus,
  toggleLeadMagnetStorefrontListing,
  upsertLeadMagnet,
  type LeadMagnetStatus,
  type UpsertLeadMagnetInput,
} from "./service";

export type LeadMagnetActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedAction<T>(
  handler: (ctx: { db: TapFlowDb; userId: string }) => Promise<T>
): Promise<LeadMagnetActionResult<T>> {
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
    revalidatePath("/dashboard/lead-magnets");
    revalidatePath("/dashboard/automations");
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

export async function upsertLeadMagnetAction(
  workspaceId: string,
  input: UpsertLeadMagnetInput
) {
  return runAuthorizedAction(({ db, userId }) =>
    upsertLeadMagnet(db, userId, workspaceId, input)
  );
}

export async function toggleLeadMagnetStatusAction(
  workspaceId: string,
  campaignId: string,
  status: LeadMagnetStatus
) {
  return runAuthorizedAction(({ db, userId }) =>
    toggleLeadMagnetStatus(db, userId, workspaceId, campaignId, status)
  );
}

export async function pickGiveawayWinnerAction(
  workspaceId: string,
  campaignId: string
) {
  return runAuthorizedAction(({ db, userId }) =>
    pickGiveawayWinner(db, userId, workspaceId, campaignId)
  );
}

export async function listCampaignEntriesAction(
  workspaceId: string,
  campaignId: string
) {
  return runAuthorizedAction(({ db, userId }) =>
    listCampaignEntries(db, userId, workspaceId, campaignId)
  );
}

export async function toggleLeadMagnetStorefrontAction(
  workspaceId: string,
  campaignId: string,
  showOnStorefront: boolean
) {
  return runAuthorizedAction(({ db, userId }) =>
    toggleLeadMagnetStorefrontListing(db, userId, workspaceId, campaignId, showOnStorefront)
  );
}

export async function cloneLeadMagnetTemplateAction(
  workspaceId: string,
  templateCode: string
) {
  return runAuthorizedAction(({ db, userId }) =>
    cloneLeadMagnetTemplateByCode(db, userId, workspaceId, templateCode)
  );
}
