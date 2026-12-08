import { and, asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { TapFlowDb } from "@/db";
import { workspaceMembers, workspaces } from "@/db/schema";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import { isReservedHandle, normalizeHandle } from "./reserved-handles";

export type WorkspaceRole = "owner" | "agency_admin" | "editor" | "analyst";

const ROLE_WEIGHT: Record<WorkspaceRole, number> = {
  analyst: 1,
  editor: 2,
  agency_admin: 3,
  owner: 4,
};

/**
 * Creates a creator workspace with a non-reserved normalized handle and grants the creator owner membership.
 */
export async function createWorkspaceForUser(
  db: TapFlowDb,
  input: { userId: string; handle: string; displayName: string; currencyDefault?: "INR" | "USD" }
) {
  const cleanHandle = normalizeHandle(input.handle);
  if (isReservedHandle(cleanHandle)) {
    throw new UserFacingError(`Handle "${cleanHandle}" is invalid or reserved`);
  }
  const cleanDisplayName = input.displayName.trim();
  if (!cleanDisplayName) {
    throw new UserFacingError("Workspace display name is required");
  }

  const currencyDefault = input.currencyDefault ?? "INR";
  const wsId = `ws_${nanoid(16)}`;
  try {
    await db.insert(workspaces).values({
      id: wsId,
      ownerUserId: input.userId,
      handle: cleanHandle,
      displayName: cleanDisplayName,
      currencyDefault,
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error, "workspaces_handle_lower_idx")) {
      throw new UserFacingError("That handle is already taken — please choose another.");
    }
    throw error;
  }

  // Compensate manually if membership creation fails because neon-http does not support multi-statement transactions.
  try {
    await db.insert(workspaceMembers).values({
      id: `wm_${nanoid(16)}`,
      workspaceId: wsId,
      userId: input.userId,
      role: "owner",
      invitedBy: input.userId,
    });
  } catch (error) {
    await db.delete(workspaces).where(eq(workspaces.id, wsId)).catch(() => undefined);
    throw error;
  }

  return {
    id: wsId,
    handle: cleanHandle,
    displayName: cleanDisplayName,
    currencyDefault,
  };
}

/**
 * Enforces workspace membership and minimum RBAC role hierarchy for an authenticated user.
 */
export async function requireWorkspaceRole(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  minRole: WorkspaceRole
) {
  if (!Object.hasOwn(ROLE_WEIGHT, minRole)) {
    throw new Error(`Invalid required workspace role: ${String(minRole)}`);
  }

  const [membership] = await db
    .select({
      workspaceId: workspaceMembers.workspaceId,
      userId: workspaceMembers.userId,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);

  if (!membership) {
    throw new UserFacingError("Forbidden: no access to workspace");
  }

  const actualWeight = Object.hasOwn(ROLE_WEIGHT, membership.role)
    ? ROLE_WEIGHT[membership.role as WorkspaceRole]
    : 0;

  if (actualWeight < ROLE_WEIGHT[minRole]) {
    throw new UserFacingError(`Forbidden: requires ${minRole} role`);
  }

  return {
    workspaceId: membership.workspaceId,
    userId: membership.userId,
    role: membership.role as WorkspaceRole,
  };
}

/**
 * Lists public workspace metadata and member roles accessible to a user (owner or agency member).
 */
export async function listWorkspacesForUser(db: TapFlowDb, userId: string) {
  return db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      planTier: workspaces.planTier,
      role: workspaceMembers.role,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.createdAt));
}
