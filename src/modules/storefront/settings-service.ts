import { and, eq } from "drizzle-orm";
import type { TapFlowDb } from "@/db";
import { paymentRails, workspaces } from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import {
  buildSanitizedStoreSettings,
  normalizeStoreSettings,
  type StoreSettingsConfig,
  type UpdateStoreSettingsInput,
} from "./settings";

/**
 * Updates public storefront metadata (`metaTitle`, `metaDescription`, `socialLinks`,
 * `sensitiveWarning`, `footerPosition`, optional tracking IDs) after enforcing `editor` RBAC.
 */
export async function updateStorefrontSettings(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpdateStoreSettingsInput
): Promise<{
  workspaceHandle: string;
  storeSettingsJson: StoreSettingsConfig;
}> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      storeSettingsJson: workspaces.storeSettingsJson,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const nextSettings = buildSanitizedStoreSettings(ws.storeSettingsJson, rawInput);

  await db
    .update(workspaces)
    .set({
      storeSettingsJson: nextSettings,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  return {
    workspaceHandle: ws.handle,
    storeSettingsJson: normalizeStoreSettings(nextSettings),
  };
}

/**
 * Lightweight boolean readiness check (no secrets queried) for the Storefront Studio
 * beginner launch checklist to verify whether at least one payment rail is active.
 */
export async function getWorkspaceHasActivePaymentRail(
  db: TapFlowDb,
  workspaceId: string
): Promise<boolean> {
  const [rail] = await db
    .select({ id: paymentRails.id })
    .from(paymentRails)
    .where(and(eq(paymentRails.workspaceId, workspaceId), eq(paymentRails.isLive, true)))
    .limit(1);
  return Boolean(rail);
}
