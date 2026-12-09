"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { ZodError } from "zod";
import { getInitializedDb, type TapFlowDb } from "@/db";
import { getAuth } from "@/lib/auth";
import {
  UserFacingError,
  createStarterWorkspace,
  exportWorkspaceJson,
  generateStarterStore,
  reorderProduct,
  switchActiveWorkspace,
  toggleProductStatus,
  updateStorefrontTheme,
  upsertProduct,
  type UpdateStorefrontThemeInput,
  type UpsertProductInput,
} from "./service";
import type { UpdateStoreSettingsInput } from "./settings";
import { updateStorefrontSettings } from "./settings-service";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

interface ActionContext {
  db: TapFlowDb;
  userId: string;
  userName: string;
  sessionId: string;
}

function revalidateStorefrontPaths(handle?: string) {
  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/storefront");
  if (handle) {
    revalidatePath(`/@${handle}`);
  }
}

async function runAuthorizedAction<T>(
  handler: (ctx: ActionContext) => Promise<T>,
  options?: {
    revalidate?: boolean;
    getHandle?: (result: T) => string | undefined;
  }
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
    const result = await handler({
      db,
      userId: sessionData.user.id,
      userName: sessionData.user.name,
      sessionId: sessionData.session.id,
    });

    if (options?.revalidate !== false) {
      revalidateStorefrontPaths(options?.getHandle?.(result));
    }

    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof ZodError) {
      return { ok: false, error: error.issues[0]?.message ?? "Invalid input" };
    }
    if (error instanceof UserFacingError) {
      return { ok: false, error: error.message };
    }
    return {
      ok: false,
      error: "Something went wrong. Please try again.",
    };
  }
}

export async function createStarterWorkspaceAction(input: {
  handle?: string;
  displayName?: string;
  currencyDefault?: "INR" | "USD";
}): Promise<ActionResult<Awaited<ReturnType<typeof createStarterWorkspace>>>> {
  return runAuthorizedAction(
    ({ db, userId, userName, sessionId }) =>
      createStarterWorkspace(db, userId, {
        handle: input.handle,
        displayName: input.displayName?.trim() || userName,
        currencyDefault: input.currencyDefault,
        sessionId,
      }),
    { getHandle: (res) => res.workspace.handle }
  );
}

export async function switchActiveWorkspaceAction(
  workspaceId: string
): Promise<ActionResult<Awaited<ReturnType<typeof switchActiveWorkspace>>>> {
  return runAuthorizedAction(({ db, userId, sessionId }) =>
    switchActiveWorkspace(db, userId, sessionId, workspaceId)
  );
}

export async function generateStarterStoreAction(
  workspaceId: string,
  input: { niche: string; currency?: "INR" | "USD" }
): Promise<ActionResult<Awaited<ReturnType<typeof generateStarterStore>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => generateStarterStore(db, userId, workspaceId, input),
    { getHandle: (res) => res.workspace.handle }
  );
}

export async function upsertProductAction(
  workspaceId: string,
  productInput: UpsertProductInput
): Promise<ActionResult<Awaited<ReturnType<typeof upsertProduct>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => upsertProduct(db, userId, workspaceId, productInput),
    { getHandle: (res) => res.workspaceHandle }
  );
}

export async function toggleProductStatusAction(
  workspaceId: string,
  productId: string,
  status: "draft" | "published" | "archived"
): Promise<ActionResult<Awaited<ReturnType<typeof toggleProductStatus>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => toggleProductStatus(db, userId, workspaceId, productId, status),
    { getHandle: (res) => res.workspaceHandle }
  );
}

export async function reorderProductAction(
  workspaceId: string,
  productId: string,
  direction: "up" | "down"
): Promise<ActionResult<Awaited<ReturnType<typeof reorderProduct>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => reorderProduct(db, userId, workspaceId, productId, direction),
    { getHandle: (res) => res.workspaceHandle }
  );
}

export async function updateStorefrontThemeAction(
  workspaceId: string,
  input: UpdateStorefrontThemeInput
): Promise<ActionResult<Awaited<ReturnType<typeof updateStorefrontTheme>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => updateStorefrontTheme(db, userId, workspaceId, input),
    { getHandle: (res) => res.workspace.handle }
  );
}

export async function updateStorefrontSettingsAction(
  workspaceId: string,
  input: UpdateStoreSettingsInput
): Promise<ActionResult<Awaited<ReturnType<typeof updateStorefrontSettings>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => updateStorefrontSettings(db, userId, workspaceId, input),
    { getHandle: (res) => res.workspaceHandle }
  );
}

export async function exportWorkspaceJsonAction(
  workspaceId: string
): Promise<ActionResult<Awaited<ReturnType<typeof exportWorkspaceJson>>>> {
  return runAuthorizedAction(
    ({ db, userId }) => exportWorkspaceJson(db, userId, workspaceId),
    { revalidate: false }
  );
}
