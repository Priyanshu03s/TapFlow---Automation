"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import { UserFacingError } from "@/lib/errors";
import {
  grantCommunityMembership,
  listCommunityMembers,
  updateCommunityMembershipStatus,
  upsertCommunity,
  type CommunityMembershipStatus,
  type GrantMembershipInput,
  type UpsertCommunityInput,
} from "./service";

export type CommunityActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function runAuthorizedAction<T>(
  handler: (ctx: { db: TapFlowDb; userId: string }) => Promise<T>
): Promise<CommunityActionResult<T>> {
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
    revalidatePath("/dashboard/communities");
    revalidatePath("/dashboard/storefront");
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

export async function upsertCommunityAction(workspaceId: string, input: UpsertCommunityInput) {
  return runAuthorizedAction(({ db, userId }) => upsertCommunity(db, userId, workspaceId, input));
}

export async function grantCommunityMembershipAction(
  workspaceId: string,
  input: GrantMembershipInput
) {
  return runAuthorizedAction(({ db, userId }) =>
    grantCommunityMembership(db, userId, workspaceId, input)
  );
}

export async function updateCommunityMembershipStatusAction(
  workspaceId: string,
  memberId: string,
  status: CommunityMembershipStatus
) {
  return runAuthorizedAction(({ db, userId }) =>
    updateCommunityMembershipStatus(db, userId, workspaceId, memberId, status)
  );
}

export async function listCommunityMembersAction(workspaceId: string, communityId?: string) {
  return runAuthorizedAction(({ db, userId }) =>
    listCommunityMembers(db, userId, workspaceId, communityId)
  );
}
