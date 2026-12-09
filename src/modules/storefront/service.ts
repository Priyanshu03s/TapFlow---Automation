import { and, asc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { session } from "@/db/auth-schema";
import { automationFlows, products, workspaces } from "@/db/schema";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import {
  createWorkspaceForUser,
  listWorkspacesForUser,
  requireWorkspaceRole,
  type WorkspaceRole,
} from "@/modules/workspaces/rbac";
import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import { buildStarterStoreDraft } from "./prompt-to-store";
import type { StoreLayoutMode, StorePresetId } from "./themes";

export { UserFacingError } from "@/lib/errors";

const FREE_OWNED_WORKSPACE_CAP = 5;

const PRODUCT_KINDS = [
  "digital",
  "booking_1on1",
  "webinar",
  "course",
  "community",
  "link",
] as const;

const PRODUCT_STATUSES = ["draft", "published", "archived"] as const;
const THEME_PRESET_IDS = [
  "studio_paper",
  "minimal_mono",
  "sandstone_warm",
  "midnight_slate",
] as const;
const LAYOUT_MODES = ["list", "bento_pro"] as const;

const CreateStarterWorkspaceSchema = z.object({
  handle: z.string().max(64).optional(),
  displayName: z.string().max(100).optional(),
  currencyDefault: z.enum(["INR", "USD"]).optional(),
  sessionId: z.string().min(1).optional(),
});

const GenerateStarterStoreSchema = z.object({
  niche: z.string().trim().min(1).max(80),
  currency: z.enum(["INR", "USD"]).optional(),
});

const SplitRuleSchema = z.object({
  label: z.string().trim().min(1, "Split recipient label is required").max(80),
  role: z.enum(["co_creator", "affiliate"]),
  shareBps: z.number().int().min(0).max(10_000),
});

const ProductFulfillmentSchema = z.object({
  fileKey: z.string().trim().max(256).optional(),
  targetUrl: z.string().trim().max(500).optional(),
  bonusTitle: z.string().trim().max(120).optional(),
  shareThreshold: z.number().int().min(1).max(100).optional(),
});

const UpsertProductSchema = z.object({
  id: z.string().min(1).optional(),
  slug: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1, "Offer title is required").max(120),
  description: z.string().trim().max(1000).default(""),
  kind: z.enum(PRODUCT_KINDS).default("digital"),
  priceMinor: z.number().int().min(0).max(100_000_000),
  compareAtMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.enum(["INR", "USD"]).default("INR"),
  status: z.enum(PRODUCT_STATUSES).default("published"),
  taxRateBps: z.number().int().min(0).max(10_000).default(0),
  bumpProductId: z.string().trim().min(1).nullable().optional(),
  bumpDiscountBps: z.number().int().min(0).max(10_000).default(0),
  pwywMinMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  geoPppUsdMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  splitRulesJson: z
    .array(SplitRuleSchema)
    .max(10)
    .default([])
    .refine(
      (rules) => rules.reduce((sum, rule) => sum + rule.shareBps, 0) <= 10_000,
      { message: "Split rules total cannot exceed 100% (10000 bps)" }
    ),
  fulfillmentJson: ProductFulfillmentSchema.optional(),
});

const UpdateThemeSchema = z.object({
  preset: z.enum(THEME_PRESET_IDS).optional(),
  layout: z.enum(LAYOUT_MODES).optional(),
  hideBrandBadge: z.boolean().optional(),
  bgMode: z.enum(["solid", "gradient", "pattern"]).optional(),
  patternId: z.enum(["grid", "dots", "diagonal"]).optional(),
  buttonShape: z.enum(["sharp", "rounded", "pill"]).optional(),
  cardStyle: z.enum(["filled", "outline", "soft_shadow", "hard_shadow"]).optional(),
  fontPair: z.enum(["jakarta", "serif", "mono"]).optional(),
  bio: z.string().trim().max(500).optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
});

export type UpsertProductInput = z.input<typeof UpsertProductSchema>;
export type UpdateStorefrontThemeInput = z.input<typeof UpdateThemeSchema>;

const NON_SECRET_WORKSPACE_COLUMNS = {
  id: workspaces.id,
  handle: workspaces.handle,
  displayName: workspaces.displayName,
  bio: workspaces.bio,
  avatarUrl: workspaces.avatarUrl,
  themeConfigJson: workspaces.themeConfigJson,
  storeSettingsJson: workspaces.storeSettingsJson,
  currencyDefault: workspaces.currencyDefault,
  planTier: workspaces.planTier,
};

const PRODUCT_COLUMNS = {
  id: products.id,
  workspaceId: products.workspaceId,
  slug: products.slug,
  kind: products.kind,
  title: products.title,
  description: products.description,
  priceMinor: products.priceMinor,
  compareAtMinor: products.compareAtMinor,
  currency: products.currency,
  geoPppUsdMinor: products.geoPppUsdMinor,
  pwywMinMinor: products.pwywMinMinor,
  taxRateBps: products.taxRateBps,
  bumpProductId: products.bumpProductId,
  bumpDiscountBps: products.bumpDiscountBps,
  splitRulesJson: products.splitRulesJson,
  fulfillmentJson: products.fulfillmentJson,
  status: products.status,
  sortOrder: products.sortOrder,
  createdAt: products.createdAt,
};

export type DashboardWorkspace = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  themeConfigJson: {
    preset: StorePresetId;
    layout: StoreLayoutMode;
    hideBrandBadge?: boolean;
    bgMode?: "solid" | "gradient" | "pattern";
    patternId?: "grid" | "dots" | "diagonal";
    buttonShape?: "sharp" | "rounded" | "pill";
    cardStyle?: "filled" | "outline" | "soft_shadow" | "hard_shadow";
    fontPair?: "jakarta" | "serif" | "mono";
  };
  storeSettingsJson?: import("./settings").StoreSettingsConfig | null;
  currencyDefault: string;
  planTier: string;
};

export type DashboardProduct = {
  id: string;
  workspaceId: string;
  slug: string;
  kind: string;
  title: string;
  description: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  geoPppUsdMinor: number | null;
  pwywMinMinor: number | null;
  taxRateBps: number;
  bumpProductId: string | null;
  bumpDiscountBps: number;
  splitRulesJson: Array<{ label: string; role: "co_creator" | "affiliate"; shareBps: number }>;
  fulfillmentJson: {
    fileKey?: string;
    targetUrl?: string;
    bonusTitle?: string;
    shareThreshold?: number;
  };
  status: string;
  sortOrder: number;
  createdAt: Date;
};

export type AccessibleWorkspaceSummary = {
  id: string;
  handle: string;
  displayName: string;
  planTier: string;
  role: string;
};

function slugifyFragment(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 30);
  if (cleaned.length >= 2 && /^[a-z0-9]/.test(cleaned)) {
    return cleaned;
  }
  return fallback;
}

async function isHandleTaken(db: TapFlowDb, normalizedHandle: string): Promise<boolean> {
  const [existing] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(sql`lower(${workspaces.handle}) = ${normalizedHandle}`)
    .limit(1);
  return Boolean(existing);
}

async function resolveAvailableHandle(
  db: TapFlowDb,
  rawHandle: string | undefined,
  displayName: string
): Promise<string> {
  const explicit = rawHandle?.trim() ?? "";
  if (explicit) {
    const normalized = normalizeHandle(explicit);
    if (isReservedHandle(normalized)) {
      throw new UserFacingError(`Handle "${normalized}" is invalid or reserved`);
    }
    if (await isHandleTaken(db, normalized)) {
      throw new UserFacingError("That handle is already taken — please choose another.");
    }
    return normalized;
  }

  let base = slugifyFragment(displayName, "creator");
  if (isReservedHandle(base)) {
    base = `${base}-store`;
  }
  if (!isReservedHandle(base) && !(await isHandleTaken(db, base))) {
    return base;
  }

  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = nanoid(4).toLowerCase().replace(/[^a-z0-9]/g, "x");
    const candidate = `${base.slice(0, 32)}-${suffix}`;
    if (!isReservedHandle(candidate) && !(await isHandleTaken(db, candidate))) {
      return candidate;
    }
  }

  return `creator-${nanoid(8).toLowerCase().replace(/[^a-z0-9]/g, "0")}`;
}

async function resolveUniqueProductSlug(
  db: TapFlowDb,
  workspaceId: string,
  baseSlug: string
): Promise<string> {
  const existingRows = await db
    .select({ slug: products.slug })
    .from(products)
    .where(eq(products.workspaceId, workspaceId));
  const used = new Set(existingRows.map((row) => row.slug));

  if (!used.has(baseSlug)) {
    return baseSlug;
  }
  for (let i = 2; i < 100; i++) {
    const candidate = `${baseSlug.slice(0, 68)}-${i}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `${baseSlug.slice(0, 60)}-${nanoid(6).toLowerCase()}`;
}

async function listWorkspaceProducts(
  db: TapFlowDb,
  workspaceId: string
): Promise<DashboardProduct[]> {
  return db
    .select(PRODUCT_COLUMNS)
    .from(products)
    .where(eq(products.workspaceId, workspaceId))
    .orderBy(asc(products.sortOrder), asc(products.createdAt), asc(products.id));
}

async function fetchWorkspaceProjection(
  db: TapFlowDb,
  workspaceId: string
): Promise<DashboardWorkspace> {
  const [ws] = await db
    .select(NON_SECRET_WORKSPACE_COLUMNS)
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }
  return ws;
}

async function fetchProductProjection(
  db: TapFlowDb,
  workspaceId: string,
  productId: string
): Promise<DashboardProduct> {
  const [product] = await db
    .select(PRODUCT_COLUMNS)
    .from(products)
    .where(and(eq(products.id, productId), eq(products.workspaceId, workspaceId)))
    .limit(1);

  if (!product) {
    throw new UserFacingError("Product not found in workspace");
  }
  return product;
}

/**
 * Creates a creator's starter workspace (deriving a fallback handle from creator name if blank)
 * and optionally binds it as `activeWorkspaceId` on the current session.
 */
export async function createStarterWorkspace(
  db: TapFlowDb,
  userId: string,
  rawInput: z.input<typeof CreateStarterWorkspaceSchema>
) {
  const input = CreateStarterWorkspaceSchema.parse(rawInput);
  const ownedWorkspaces = await db
    .select({ id: workspaces.id, planTier: workspaces.planTier })
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, userId));

  const hasAgencyPlan = ownedWorkspaces.some((ws) => ws.planTier === "agency");
  if (!hasAgencyPlan && ownedWorkspaces.length >= FREE_OWNED_WORKSPACE_CAP) {
    throw new UserFacingError(
      `Workspace limit reached: free accounts can own up to ${FREE_OWNED_WORKSPACE_CAP} workspaces.`
    );
  }

  const displayName = input.displayName?.trim() || "Creator";
  const hasExplicitHandle = Boolean(input.handle?.trim());
  const handle = await resolveAvailableHandle(db, input.handle, displayName);

  let workspace: Awaited<ReturnType<typeof createWorkspaceForUser>>;
  try {
    workspace = await createWorkspaceForUser(db, {
      userId,
      handle,
      displayName,
      currencyDefault: input.currencyDefault ?? "INR",
    });
  } catch (error) {
    const isDupHandle =
      isUniqueConstraintViolation(error, "workspaces_handle_lower_idx") ||
      (error instanceof UserFacingError &&
        error.message === "That handle is already taken — please choose another.");

    if (isDupHandle && !hasExplicitHandle) {
      const retryHandle = `creator-${nanoid(8).toLowerCase().replace(/[^a-z0-9]/g, "0")}`;
      workspace = await createWorkspaceForUser(db, {
        userId,
        handle: retryHandle,
        displayName,
        currencyDefault: input.currencyDefault ?? "INR",
      });
    } else if (isUniqueConstraintViolation(error, "workspaces_handle_lower_idx")) {
      throw new UserFacingError("That handle is already taken — please choose another.");
    } else {
      throw error;
    }
  }

  if (input.sessionId) {
    await db
      .update(session)
      .set({ activeWorkspaceId: workspace.id, updatedAt: new Date() })
      .where(and(eq(session.id, input.sessionId), eq(session.userId, userId)));
  }

  return {
    workspace,
    activeWorkspaceId: workspace.id,
  };
}

/**
 * Generates and idempotently upserts 3 published starter offers and 1 starter AutoDM flow draft.
 */
export async function generateStarterStore(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: z.input<typeof GenerateStarterStoreSchema>
) {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = GenerateStarterStoreSchema.parse(rawInput);

  const ws = await fetchWorkspaceProjection(db, workspaceId);

  const currency = input.currency ?? (ws.currencyDefault === "USD" ? "USD" : "INR");
  const draft = buildStarterStoreDraft({
    niche: input.niche,
    creatorName: ws.displayName,
    currency,
  });

  const existingProducts = await listWorkspaceProducts(db, workspaceId);
  const existingBySlug = new Map(existingProducts.map((item) => [item.slug, item]));
  let nextSortOrder =
    existingProducts.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1;

  for (const offer of draft.offers) {
    const existingOffer = existingBySlug.get(offer.slug);
    const assignedSortOrder = existingOffer ? existingOffer.sortOrder : nextSortOrder++;

    await db
      .insert(products)
      .values({
        id: `p_${nanoid(16)}`,
        workspaceId,
        slug: offer.slug,
        kind: offer.kind,
        title: offer.title,
        description: offer.description,
        priceMinor: offer.priceMinor,
        currency: offer.currency,
        status: "published",
        sortOrder: assignedSortOrder,
      })
      .onConflictDoUpdate({
        target: [products.workspaceId, products.slug],
        set: {
          kind: offer.kind,
          title: offer.title,
          description: offer.description,
          priceMinor: offer.priceMinor,
          currency: offer.currency,
          status: "published",
          sortOrder: assignedSortOrder,
        },
      });
  }

  const nextBio = ws.bio.trim() ? ws.bio : draft.bio;
  const nextTheme = {
    preset: draft.suggestedPreset,
    layout: ws.themeConfigJson.layout === "bento_pro" ? ("bento_pro" as const) : ("list" as const),
  };

  await db
    .update(workspaces)
    .set({
      bio: nextBio,
      themeConfigJson: nextTheme,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  const updatedWs = await fetchWorkspaceProjection(db, workspaceId);

  const [existingFlow] = await db
    .select({ id: automationFlows.id })
    .from(automationFlows)
    .where(
      and(
        eq(automationFlows.workspaceId, workspaceId),
        eq(automationFlows.name, draft.starterFlow.name)
      )
    )
    .limit(1);

  if (existingFlow) {
    await db
      .update(automationFlows)
      .set({
        channelScope: draft.starterFlow.channelScope,
        triggerType: "dm_keyword",
        triggerRulesJson: {
          keywords: [draft.starterFlow.keyword],
          fuzzyHinglish: draft.starterFlow.fuzzyHinglish,
        },
        draftStepsJson: [{ type: "send_reply", text: draft.starterFlow.replyMessage }],
        updatedAt: new Date(),
      })
      .where(eq(automationFlows.id, existingFlow.id));
  } else {
    await db.insert(automationFlows).values({
      id: `af_${nanoid(16)}`,
      workspaceId,
      name: draft.starterFlow.name,
      channelScope: draft.starterFlow.channelScope,
      triggerType: "dm_keyword",
      triggerRulesJson: {
        keywords: [draft.starterFlow.keyword],
        fuzzyHinglish: draft.starterFlow.fuzzyHinglish,
      },
      draftStepsJson: [{ type: "send_reply", text: draft.starterFlow.replyMessage }],
      status: "draft",
    });
  }

  const allProducts = await listWorkspaceProducts(db, workspaceId);

  return {
    workspace: updatedWs,
    products: allProducts,
    starterFlow: draft.starterFlow,
    draft,
  };
}

function sanitizeProductFulfillmentJson(
  raw?: z.infer<typeof ProductFulfillmentSchema> | null
): DashboardProduct["fulfillmentJson"] {
  if (!raw) return {};
  const cleaned: DashboardProduct["fulfillmentJson"] = {};
  if (raw.fileKey?.trim()) cleaned.fileKey = raw.fileKey.trim();
  if (raw.targetUrl?.trim()) cleaned.targetUrl = raw.targetUrl.trim();
  if (raw.bonusTitle?.trim()) cleaned.bonusTitle = raw.bonusTitle.trim();
  if (
    typeof raw.shareThreshold === "number" &&
    Number.isInteger(raw.shareThreshold) &&
    raw.shareThreshold > 0
  ) {
    cleaned.shareThreshold = raw.shareThreshold;
  }
  return cleaned;
}

async function resolveValidatedBumpProductId(
  db: TapFlowDb,
  workspaceId: string,
  selfProductId: string | undefined,
  rawBumpId: string | null | undefined
): Promise<string | null> {
  const cleanBumpId = rawBumpId?.trim() || null;
  if (!cleanBumpId) return null;
  if (selfProductId && cleanBumpId === selfProductId) {
    throw new UserFacingError("An offer cannot reference itself as an order bump");
  }
  const [bumpProduct] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, cleanBumpId), eq(products.workspaceId, workspaceId)))
    .limit(1);
  if (!bumpProduct) {
    throw new UserFacingError("Selected order bump offer was not found in this workspace");
  }
  return bumpProduct.id;
}

/**
 * Creates or updates a storefront offer within a workspace after enforcing `editor` RBAC.
 */
export async function upsertProduct(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpsertProductInput
) {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpsertProductSchema.parse(rawInput);
  const ws = await fetchWorkspaceProjection(db, workspaceId);
  const validatedBumpId = await resolveValidatedBumpProductId(
    db,
    workspaceId,
    input.id,
    input.bumpProductId
  );

  if (input.id) {
    const existingProduct = await fetchProductProjection(db, workspaceId, input.id);
    const nextFulfillment =
      input.fulfillmentJson !== undefined
        ? sanitizeProductFulfillmentJson({
            ...existingProduct.fulfillmentJson,
            ...input.fulfillmentJson,
          })
        : existingProduct.fulfillmentJson;

    await db
      .update(products)
      .set({
        title: input.title,
        description: input.description,
        kind: input.kind,
        priceMinor: input.priceMinor,
        compareAtMinor: input.compareAtMinor ?? null,
        currency: input.currency,
        status: input.status,
        taxRateBps: input.taxRateBps,
        bumpProductId: validatedBumpId,
        bumpDiscountBps: input.bumpDiscountBps,
        pwywMinMinor: input.pwywMinMinor ?? null,
        geoPppUsdMinor: input.geoPppUsdMinor ?? null,
        splitRulesJson: input.splitRulesJson,
        fulfillmentJson: nextFulfillment,
      })
      .where(and(eq(products.id, input.id), eq(products.workspaceId, workspaceId)));

    return {
      product: await fetchProductProjection(db, workspaceId, input.id),
      workspaceHandle: ws.handle,
    };
  }

  const existing = await listWorkspaceProducts(db, workspaceId);
  const maxOrder = existing.reduce((max, item) => Math.max(max, item.sortOrder), -1);
  const baseSlug = slugifyFragment(input.slug ?? input.title, "offer");
  const uniqueSlug = await resolveUniqueProductSlug(db, workspaceId, baseSlug);
  const newProductId = `p_${nanoid(16)}`;

  await db.insert(products).values({
    id: newProductId,
    workspaceId,
    slug: uniqueSlug,
    kind: input.kind,
    title: input.title,
    description: input.description,
    priceMinor: input.priceMinor,
    compareAtMinor: input.compareAtMinor ?? null,
    currency: input.currency,
    taxRateBps: input.taxRateBps,
    bumpProductId: validatedBumpId,
    bumpDiscountBps: input.bumpDiscountBps,
    pwywMinMinor: input.pwywMinMinor ?? null,
    geoPppUsdMinor: input.geoPppUsdMinor ?? null,
    splitRulesJson: input.splitRulesJson,
    fulfillmentJson: sanitizeProductFulfillmentJson(input.fulfillmentJson),
    status: input.status,
    sortOrder: maxOrder + 1,
  });

  return {
    product: await fetchProductProjection(db, workspaceId, newProductId),
    workspaceHandle: ws.handle,
  };
}

/**
 * Updates product visibility (`draft`, `published`, or `archived`) for an `editor` or higher.
 */
export async function toggleProductStatus(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  productId: string,
  rawStatus: z.infer<typeof UpsertProductSchema>["status"]
) {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const status = z.enum(PRODUCT_STATUSES).parse(rawStatus);
  const ws = await fetchWorkspaceProjection(db, workspaceId);
  await fetchProductProjection(db, workspaceId, productId);

  await db
    .update(products)
    .set({ status })
    .where(and(eq(products.id, productId), eq(products.workspaceId, workspaceId)));

  return {
    product: await fetchProductProjection(db, workspaceId, productId),
    workspaceHandle: ws.handle,
  };
}

/**
 * Moves a product up or down in the workspace storefront order and normalizes `sortOrder` indices.
 */
export async function reorderProduct(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  productId: string,
  direction: "up" | "down"
) {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  if (direction !== "up" && direction !== "down") {
    throw new UserFacingError("Invalid reorder direction");
  }
  const ws = await fetchWorkspaceProjection(db, workspaceId);

  const ordered = await listWorkspaceProducts(db, workspaceId);
  const index = ordered.findIndex((item) => item.id === productId);
  if (index === -1) {
    throw new UserFacingError("Product not found in workspace");
  }

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex >= 0 && targetIndex < ordered.length) {
    const moved = ordered[index];
    ordered[index] = ordered[targetIndex];
    ordered[targetIndex] = moved;
  }

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (item.sortOrder !== i) {
      await db
        .update(products)
        .set({ sortOrder: i })
        .where(and(eq(products.id, item.id), eq(products.workspaceId, workspaceId)));
      item.sortOrder = i;
    }
  }

  return { products: ordered, workspaceHandle: ws.handle };
}

/**
 * Updates theme preset, layout mode, bio, and display name for a workspace after enforcing `editor` RBAC.
 */
export async function updateStorefrontTheme(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpdateStorefrontThemeInput
) {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpdateThemeSchema.parse(rawInput);

  const ws = await fetchWorkspaceProjection(db, workspaceId);

  if (input.hideBrandBadge === true) {
    const attribution = resolveBrandAttribution({
      planTier: ws.planTier,
      hideBrandBadge: true,
    });
    if (!attribution.canHideBadge) {
      throw new UserFacingError(
        "White-label footer removal is available on Pro and Agency plans."
      );
    }
  }

  const nextHideBrandBadge =
    input.hideBrandBadge !== undefined
      ? input.hideBrandBadge
      : ws.themeConfigJson.hideBrandBadge;

  const nextBgMode = input.bgMode ?? ws.themeConfigJson.bgMode;
  const nextPatternId = input.patternId ?? ws.themeConfigJson.patternId;
  const nextButtonShape = input.buttonShape ?? ws.themeConfigJson.buttonShape;
  const nextCardStyle = input.cardStyle ?? ws.themeConfigJson.cardStyle;
  const nextFontPair = input.fontPair ?? ws.themeConfigJson.fontPair;

  const nextTheme: DashboardWorkspace["themeConfigJson"] = {
    preset: input.preset ?? ws.themeConfigJson.preset,
    layout: input.layout ?? ws.themeConfigJson.layout,
    ...(typeof nextHideBrandBadge === "boolean"
      ? { hideBrandBadge: nextHideBrandBadge }
      : {}),
    ...(nextBgMode ? { bgMode: nextBgMode } : {}),
    ...(nextPatternId ? { patternId: nextPatternId } : {}),
    ...(nextButtonShape ? { buttonShape: nextButtonShape } : {}),
    ...(nextCardStyle ? { cardStyle: nextCardStyle } : {}),
    ...(nextFontPair ? { fontPair: nextFontPair } : {}),
  };

  await db
    .update(workspaces)
    .set({
      themeConfigJson: nextTheme,
      bio: input.bio !== undefined ? input.bio : ws.bio,
      displayName: input.displayName !== undefined ? input.displayName : ws.displayName,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  return { workspace: await fetchWorkspaceProjection(db, workspaceId) };
}

/**
 * Switches the authenticated session's `activeWorkspaceId` in Postgres after verifying membership.
 */
export async function switchActiveWorkspace(
  db: TapFlowDb,
  userId: string,
  sessionId: string,
  workspaceId: string
) {
  const membership = await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  await db
    .update(session)
    .set({ activeWorkspaceId: workspaceId, updatedAt: new Date() })
    .where(and(eq(session.id, sessionId), eq(session.userId, userId)));

  return {
    workspaceId,
    role: membership.role,
  };
}

/**
 * Produces a portable, strictly non-secret JSON export of workspace storefront config, products, and DM drafts.
 */
export async function exportWorkspaceJson(db: TapFlowDb, userId: string, workspaceId: string) {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      avatarUrl: workspaces.avatarUrl,
      themeConfigJson: workspaces.themeConfigJson,
      storeSettingsJson: workspaces.storeSettingsJson,
      currencyDefault: workspaces.currencyDefault,
      countryCode: workspaces.countryCode,
      planTier: workspaces.planTier,
      createdAt: workspaces.createdAt,
      updatedAt: workspaces.updatedAt,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  const workspaceProducts = await listWorkspaceProducts(db, workspaceId);
  const flows = await db
    .select({
      id: automationFlows.id,
      name: automationFlows.name,
      channelScope: automationFlows.channelScope,
      triggerType: automationFlows.triggerType,
      triggerRulesJson: automationFlows.triggerRulesJson,
      draftStepsJson: automationFlows.draftStepsJson,
      status: automationFlows.status,
      updatedAt: automationFlows.updatedAt,
    })
    .from(automationFlows)
    .where(eq(automationFlows.workspaceId, workspaceId));

  return {
    schemaVersion: "1.0" as const,
    exportedAt: new Date().toISOString(),
    workspace: ws,
    products: workspaceProducts,
    automationFlows: flows,
  };
}

/**
 * Resolves the user's accessible workspaces, active workspace, member role, and product list for SSR dashboards.
 */
export async function getDashboardStudioState(
  db: TapFlowDb,
  userId: string,
  sessionActiveWorkspaceId?: string | null
): Promise<{
  workspaces: AccessibleWorkspaceSummary[];
  activeWorkspace: DashboardWorkspace | null;
  activeRole: WorkspaceRole | null;
  products: DashboardProduct[];
}> {
  const userWorkspaces = await listWorkspacesForUser(db, userId);
  if (userWorkspaces.length === 0) {
    return {
      workspaces: [],
      activeWorkspace: null,
      activeRole: null,
      products: [],
    };
  }

  const matched =
    (sessionActiveWorkspaceId
      ? userWorkspaces.find((ws) => ws.id === sessionActiveWorkspaceId)
      : undefined) ?? userWorkspaces[0];

  const [activeWorkspace] = await db
    .select(NON_SECRET_WORKSPACE_COLUMNS)
    .from(workspaces)
    .where(eq(workspaces.id, matched.id))
    .limit(1);

  if (!activeWorkspace) {
    return {
      workspaces: userWorkspaces,
      activeWorkspace: null,
      activeRole: null,
      products: [],
    };
  }

  const workspaceProducts = await listWorkspaceProducts(db, activeWorkspace.id);

  return {
    workspaces: userWorkspaces,
    activeWorkspace,
    activeRole: matched.role as WorkspaceRole,
    products: workspaceProducts,
  };
}
