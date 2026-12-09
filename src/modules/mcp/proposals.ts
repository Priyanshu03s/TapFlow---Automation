import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import {
  automationFlows,
  changeProposals,
  mcpTokens,
  products,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import { assertMcpScope } from "./tokens";
import {
  PROPOSAL_ACTOR_TYPES,
  PROPOSAL_RISK_LEVELS,
  PROPOSAL_STATUSES,
  PROPOSAL_TARGET_ENTITIES,
  type ApproveProposalActor,
  type ChangeProposalDto,
  type ProposalActorType,
  type ProposalRiskLevel,
  type ProposalStatus,
  type ProposalTargetEntity,
} from "./types";

const MAX_LIST_LIMIT = 100;
const DEFAULT_LIST_LIMIT = 20;

const ProductCopyPatchSchema = z.strictObject({
  title: z.string().trim().min(1, "Offer title is required").max(120).optional(),
  description: z.string().trim().max(1000).optional(),
});

const ProductPricePatchSchema = z.strictObject({
  priceMinor: z.number().int().min(0).max(100_000_000).optional(),
  compareAtMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.enum(["INR", "USD"]).optional(),
  taxRateBps: z.number().int().min(0).max(10_000).optional(),
  pwywMinMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  geoPppUsdMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
});

const StorefrontThemePatchSchema = z.strictObject({
  preset: z
    .enum(["studio_paper", "minimal_mono", "sandstone_warm", "midnight_slate"])
    .optional(),
  layout: z.enum(["list", "bento_pro"]).optional(),
  hideBrandBadge: z.boolean().optional(),
  bio: z.string().trim().max(500).optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
});

const StrictAutoDmStepSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("send_reply"),
    text: z.string(),
  }),
  z.strictObject({
    type: z.literal("attach_product_offer"),
    productId: z.string().trim().min(1),
    secretDiscountBps: z.number().int().min(0).max(10_000).optional(),
    secretExpiryMinutes: z.number().int().min(1).max(10_080).optional(),
  }),
  z.strictObject({
    type: z.literal("capture_lead"),
  }),
  z.strictObject({
    type: z.literal("delay_followup"),
    delayMinutes: z.number().int().min(1).max(43_200),
    text: z.string(),
  }),
]);

const StrictTriggerRulesSchema = z.strictObject({
  keywords: z.array(z.string().trim().min(1).max(60)).max(25),
  fuzzyHinglish: z.boolean(),
  excludeKeywords: z.array(z.string().trim().min(1).max(60)).max(25).optional(),
});

const AutomationFlowPublishPatchSchema = z.strictObject({
  status: z.enum(["draft", "live", "paused"]).optional(),
  liveStepsJson: z.array(StrictAutoDmStepSchema).max(20).nullable().optional(),
  triggerRulesJson: StrictTriggerRulesSchema.optional(),
});

type ProductCopyPatch = z.infer<typeof ProductCopyPatchSchema>;
type ProductPricePatch = z.infer<typeof ProductPricePatchSchema>;
type StorefrontThemePatch = z.infer<typeof StorefrontThemePatchSchema>;
type AutomationFlowPublishPatch = z.infer<typeof AutomationFlowPublishPatchSchema>;

const ENTITY_PATCH_SCHEMAS: Record<ProposalTargetEntity, z.ZodType<Record<string, unknown>>> = {
  product_copy: ProductCopyPatchSchema,
  product_price: ProductPricePatchSchema,
  storefront_theme: StorefrontThemePatchSchema,
  automation_flow_publish: AutomationFlowPublishPatchSchema,
};

const ALLOWED_RISK_LEVELS_BY_ENTITY: Record<ProposalTargetEntity, readonly ProposalRiskLevel[]> = {
  product_copy: ["low_risk_copy", "live_catalog"],
  storefront_theme: ["low_risk_copy", "live_catalog", "billing_sensitive"],
  product_price: ["live_catalog", "billing_sensitive"],
  automation_flow_publish: ["live_flow_publish", "billing_sensitive"],
};

const StageProposalEnvelopeSchema = z.strictObject({
  workspaceId: z.string().trim().min(1, "Workspace ID is required"),
  actorType: z.enum(PROPOSAL_ACTOR_TYPES),
  targetEntity: z.enum(PROPOSAL_TARGET_ENTITIES),
  targetId: z.string().trim().min(1, "Target ID is required"),
  beforeJson: z.record(z.string(), z.unknown()),
  afterJson: z.record(z.string(), z.unknown()),
  riskLevel: z.enum(PROPOSAL_RISK_LEVELS),
});

export type StageChangeProposalInput = z.input<typeof StageProposalEnvelopeSchema>;

const PROPOSAL_COLUMNS = {
  id: changeProposals.id,
  workspaceId: changeProposals.workspaceId,
  actorType: changeProposals.actorType,
  targetEntity: changeProposals.targetEntity,
  targetId: changeProposals.targetId,
  beforeJson: changeProposals.beforeJson,
  afterJson: changeProposals.afterJson,
  riskLevel: changeProposals.riskLevel,
  status: changeProposals.status,
  reviewedByUserId: changeProposals.reviewedByUserId,
  createdAt: changeProposals.createdAt,
};

function mapProposalRowToDto(row: {
  id: string;
  workspaceId: string;
  actorType: string;
  targetEntity: string;
  targetId: string;
  beforeJson: Record<string, unknown>;
  afterJson: Record<string, unknown>;
  riskLevel: string;
  status: string;
  reviewedByUserId: string | null;
  createdAt: Date;
}): ChangeProposalDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    actorType: row.actorType as ProposalActorType,
    targetEntity: row.targetEntity as ProposalTargetEntity,
    targetId: row.targetId,
    beforeJson: row.beforeJson,
    afterJson: row.afterJson,
    riskLevel: row.riskLevel as ProposalRiskLevel,
    status: row.status as ProposalStatus,
    reviewedByUserId: row.reviewedByUserId ?? null,
    createdAt: row.createdAt,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function areJsonValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== typeof b) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!areJsonValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keysA = Object.keys(a).filter((k) => a[k] !== undefined);
    const keysB = Object.keys(b).filter((k) => b[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const key of keysA) {
      if (!Object.hasOwn(b, key) || !areJsonValuesEqual(a[key], b[key])) {
        return false;
      }
    }
    return true;
  }

  return false;
}

function validateProposalEntityPayload(
  targetEntity: ProposalTargetEntity,
  riskLevel: ProposalRiskLevel,
  rawBefore: Record<string, unknown>,
  rawAfter: Record<string, unknown>
): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const allowedRiskLevels = ALLOWED_RISK_LEVELS_BY_ENTITY[targetEntity];
  if (!allowedRiskLevels.includes(riskLevel)) {
    throw new UserFacingError(
      `Invalid riskLevel '${riskLevel}' for targetEntity '${targetEntity}'`
    );
  }

  const schema = ENTITY_PATCH_SCHEMAS[targetEntity];

  const parsedBefore = schema.safeParse(rawBefore);
  if (!parsedBefore.success) {
    throw new UserFacingError(
      `Invalid ${targetEntity} beforeJson: ${parsedBefore.error.issues[0]?.message ?? "validation failed"}`
    );
  }

  const parsedAfter = schema.safeParse(rawAfter);
  if (!parsedAfter.success) {
    throw new UserFacingError(
      `Invalid ${targetEntity} afterJson: ${parsedAfter.error.issues[0]?.message ?? "validation failed"}`
    );
  }

  const before = parsedBefore.data;
  const after = parsedAfter.data;

  const afterKeys = Object.keys(after).filter((k) => after[k] !== undefined);
  if (afterKeys.length === 0) {
    throw new UserFacingError("Proposal afterJson must include at least one allowed field");
  }

  for (const key of afterKeys) {
    if (!Object.hasOwn(before, key) || before[key] === undefined) {
      throw new UserFacingError(
        `Proposal beforeJson must include baseline value for '${key}'`
      );
    }
  }

  if (
    targetEntity === "storefront_theme" &&
    Object.hasOwn(after, "hideBrandBadge") &&
    riskLevel === "low_risk_copy"
  ) {
    throw new UserFacingError(
      "Invalid riskLevel 'low_risk_copy' for storefront_theme hideBrandBadge changes"
    );
  }

  return { before, after };
}

async function assertProposalTargetExists(
  db: TapFlowDb,
  workspaceId: string,
  targetEntity: ProposalTargetEntity,
  targetId: string
): Promise<void> {
  if (targetEntity === "storefront_theme") {
    if (targetId !== workspaceId) {
      throw new UserFacingError("Storefront theme proposal targetId must match workspaceId");
    }
    const [ws] = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) {
      throw new UserFacingError("Workspace not found");
    }
    return;
  }

  if (targetEntity === "product_copy" || targetEntity === "product_price") {
    const [product] = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, targetId), eq(products.workspaceId, workspaceId)))
      .limit(1);
    if (!product) {
      throw new UserFacingError("Target product not found in workspace");
    }
    return;
  }

  const [flow] = await db
    .select({ id: automationFlows.id })
    .from(automationFlows)
    .where(and(eq(automationFlows.id, targetId), eq(automationFlows.workspaceId, workspaceId)))
    .limit(1);
  if (!flow) {
    throw new UserFacingError("Target automation flow not found in workspace");
  }
}

/**
 * Stages a validated `change_proposals` record (`status = "pending_approval"`).
 * Validates `beforeJson` and `afterJson` strictly against per-entity Zod allowlists
 * and enforces riskLevel/entity consistency and workspace-scoped target ownership.
 */
export async function stageChangeProposal(
  db: TapFlowDb,
  rawInput: StageChangeProposalInput
): Promise<ChangeProposalDto> {
  const parsedEnvelope = StageProposalEnvelopeSchema.safeParse(rawInput);
  if (!parsedEnvelope.success) {
    throw new UserFacingError(
      `Invalid proposal input: ${parsedEnvelope.error.issues[0]?.message ?? "validation failed"}`
    );
  }

  const input = parsedEnvelope.data;
  const { before, after } = validateProposalEntityPayload(
    input.targetEntity,
    input.riskLevel,
    input.beforeJson,
    input.afterJson
  );

  await assertProposalTargetExists(db, input.workspaceId, input.targetEntity, input.targetId);

  const proposalId = `prop_${nanoid(16)}`;
  const [inserted] = await db
    .insert(changeProposals)
    .values({
      id: proposalId,
      workspaceId: input.workspaceId,
      actorType: input.actorType,
      targetEntity: input.targetEntity,
      targetId: input.targetId,
      beforeJson: before,
      afterJson: after,
      riskLevel: input.riskLevel,
      status: "pending_approval",
      reviewedByUserId: null,
    })
    .returning();

  if (!inserted) {
    throw new Error("Failed to stage change proposal");
  }

  return mapProposalRowToDto(inserted);
}

/**
 * Lists workspace change proposals with optional status filter and deterministic pagination.
 */
export async function listWorkspaceProposals(
  db: TapFlowDb,
  workspaceId: string,
  options?: { status?: string; limit?: number; offset?: number }
): Promise<{ items: ChangeProposalDto[]; total: number; nextOffset?: number }> {
  const cleanWorkspaceId = typeof workspaceId === "string" ? workspaceId.trim() : "";
  if (!cleanWorkspaceId) {
    throw new UserFacingError("Workspace ID is required");
  }

  const rawStatus = options?.status?.trim();
  let statusFilter: ProposalStatus | undefined;
  if (rawStatus && rawStatus !== "all") {
    if (!(PROPOSAL_STATUSES as readonly string[]).includes(rawStatus)) {
      throw new UserFacingError(`Invalid proposal status filter: '${rawStatus}'`);
    }
    statusFilter = rawStatus as ProposalStatus;
  }

  const rawLimit = options?.limit;
  const limit =
    typeof rawLimit === "number" && Number.isFinite(rawLimit)
      ? Math.min(Math.max(1, Math.trunc(rawLimit)), MAX_LIST_LIMIT)
      : DEFAULT_LIST_LIMIT;

  const rawOffset = options?.offset;
  const offset =
    typeof rawOffset === "number" && Number.isFinite(rawOffset)
      ? Math.max(0, Math.trunc(rawOffset))
      : 0;

  const whereClause = statusFilter
    ? and(eq(changeProposals.workspaceId, cleanWorkspaceId), eq(changeProposals.status, statusFilter))
    : eq(changeProposals.workspaceId, cleanWorkspaceId);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(changeProposals)
    .where(whereClause);

  const total = Number(countRow?.count ?? 0);

  const rows = await db
    .select(PROPOSAL_COLUMNS)
    .from(changeProposals)
    .where(whereClause)
    .orderBy(desc(changeProposals.createdAt), desc(changeProposals.id))
    .limit(limit)
    .offset(offset);

  const items = rows.map(mapProposalRowToDto);
  const nextOffset = offset + items.length < total ? offset + items.length : undefined;

  return {
    items,
    total,
    ...(nextOffset !== undefined ? { nextOffset } : {}),
  };
}

async function assertApproveActorAuthorized(
  db: TapFlowDb,
  workspaceId: string,
  riskLevel: ProposalRiskLevel,
  actor: ApproveProposalActor
): Promise<string> {
  if (actor.kind === "human_dashboard") {
    const cleanUserId = typeof actor.userId === "string" ? actor.userId.trim() : "";
    if (!cleanUserId) {
      throw new UserFacingError("Unauthorized: dashboard userId is required");
    }
    await requireWorkspaceRole(db, cleanUserId, workspaceId, "editor");
    return cleanUserId;
  }

  if (actor.kind === "telegram_ops") {
    if (
      typeof actor.operatorUserId !== "number" ||
      !Number.isSafeInteger(actor.operatorUserId) ||
      actor.operatorUserId <= 0
    ) {
      throw new UserFacingError("Forbidden: valid Telegram operatorUserId is required");
    }
    return `tg_op:${actor.operatorUserId}`;
  }

  // actor.kind === "remote_mcp": Enforce Dual Safe Gate + live RBAC re-check
  const auth = actor.auth;
  if (!auth || auth.workspaceId !== workspaceId) {
    throw new UserFacingError("Forbidden: MCP token is not scoped to this workspace");
  }

  assertMcpScope(auth, "agency:approvals:write");

  if (riskLevel !== "low_risk_copy") {
    throw new UserFacingError(
      "Forbidden: remote MCP cannot approve high-risk proposals; human approval required"
    );
  }

  if (!auth.allowLowRiskApprove) {
    throw new UserFacingError(
      "Forbidden: token does not have allowLowRiskApprove enabled"
    );
  }

  if (auth.mintedByRole !== "owner" || !auth.mintedByUserId) {
    throw new UserFacingError(
      "Forbidden: remote low-risk approvals require an active workspace owner token"
    );
  }

  const [liveToken] = await db
    .select({
      id: mcpTokens.id,
      mintedByUserId: mcpTokens.mintedByUserId,
      allowLowRiskApprove: mcpTokens.allowLowRiskApprove,
      revokedAt: mcpTokens.revokedAt,
    })
    .from(mcpTokens)
    .where(and(eq(mcpTokens.id, auth.tokenId), eq(mcpTokens.workspaceId, workspaceId)))
    .limit(1);

  if (
    !liveToken ||
    liveToken.revokedAt !== null ||
    !liveToken.allowLowRiskApprove ||
    liveToken.mintedByUserId !== auth.mintedByUserId
  ) {
    throw new UserFacingError(
      "Forbidden: MCP token is revoked or lacks active allowLowRiskApprove opt-in"
    );
  }

  const [liveMembership] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, liveToken.mintedByUserId)
      )
    )
    .limit(1);

  if (!liveMembership || liveMembership.role !== "owner") {
    throw new UserFacingError(
      "Forbidden: remote low-risk approvals require token creator to hold owner role"
    );
  }

  return liveToken.mintedByUserId;
}

function nullableEqCondition<T>(
  column: Parameters<typeof eq>[0],
  expected: T | null
): SQL {
  return expected === null ? isNull(column) : eq(column, expected);
}

async function applyProductCopyProposal(
  db: TapFlowDb,
  workspaceId: string,
  targetId: string,
  before: ProductCopyPatch,
  after: ProductCopyPatch
): Promise<void> {
  const [current] = await db
    .select({
      id: products.id,
      title: products.title,
      description: products.description,
    })
    .from(products)
    .where(and(eq(products.id, targetId), eq(products.workspaceId, workspaceId)))
    .limit(1);

  if (!current) {
    throw new UserFacingError("Target product not found in workspace");
  }

  const conditions: SQL[] = [eq(products.id, targetId), eq(products.workspaceId, workspaceId)];

  if (before.title !== undefined) {
    if (current.title !== before.title) {
      throw new UserFacingError("Proposal is stale because product title was modified");
    }
    conditions.push(eq(products.title, before.title));
  }
  if (before.description !== undefined) {
    if (current.description !== before.description) {
      throw new UserFacingError("Proposal is stale because product description was modified");
    }
    conditions.push(eq(products.description, before.description));
  }

  const patch: Partial<typeof products.$inferInsert> = {
    ...(after.title !== undefined ? { title: after.title } : {}),
    ...(after.description !== undefined ? { description: after.description } : {}),
  };

  const [updated] = await db
    .update(products)
    .set(patch)
    .where(and(...conditions))
    .returning();

  if (!updated) {
    throw new UserFacingError("Proposal is stale because the target product was concurrently edited");
  }
}

async function applyProductPriceProposal(
  db: TapFlowDb,
  workspaceId: string,
  targetId: string,
  before: ProductPricePatch,
  after: ProductPricePatch
): Promise<void> {
  const [current] = await db
    .select({
      id: products.id,
      priceMinor: products.priceMinor,
      compareAtMinor: products.compareAtMinor,
      currency: products.currency,
      taxRateBps: products.taxRateBps,
      pwywMinMinor: products.pwywMinMinor,
      geoPppUsdMinor: products.geoPppUsdMinor,
      status: products.status,
    })
    .from(products)
    .where(and(eq(products.id, targetId), eq(products.workspaceId, workspaceId)))
    .limit(1);

  if (!current) {
    throw new UserFacingError("Target product not found in workspace");
  }

  const conditions: SQL[] = [eq(products.id, targetId), eq(products.workspaceId, workspaceId)];

  const scalarFieldChecks: Array<[keyof ProductPricePatch, Parameters<typeof eq>[0]]> = [
    ["priceMinor", products.priceMinor],
    ["compareAtMinor", products.compareAtMinor],
    ["currency", products.currency],
    ["taxRateBps", products.taxRateBps],
    ["pwywMinMinor", products.pwywMinMinor],
    ["geoPppUsdMinor", products.geoPppUsdMinor],
    ["status", products.status],
  ];

  for (const [key, column] of scalarFieldChecks) {
    const beforeVal = before[key];
    if (beforeVal !== undefined) {
      if (current[key] !== beforeVal) {
        throw new UserFacingError(`Proposal is stale because product '${key}' was modified`);
      }
      conditions.push(nullableEqCondition(column, beforeVal));
    }
  }

  const patch: Partial<typeof products.$inferInsert> = {
    ...(after.priceMinor !== undefined ? { priceMinor: after.priceMinor } : {}),
    ...(after.compareAtMinor !== undefined ? { compareAtMinor: after.compareAtMinor } : {}),
    ...(after.currency !== undefined ? { currency: after.currency } : {}),
    ...(after.taxRateBps !== undefined ? { taxRateBps: after.taxRateBps } : {}),
    ...(after.pwywMinMinor !== undefined ? { pwywMinMinor: after.pwywMinMinor } : {}),
    ...(after.geoPppUsdMinor !== undefined ? { geoPppUsdMinor: after.geoPppUsdMinor } : {}),
    ...(after.status !== undefined ? { status: after.status } : {}),
  };

  const [updated] = await db
    .update(products)
    .set(patch)
    .where(and(...conditions))
    .returning();

  if (!updated) {
    throw new UserFacingError("Proposal is stale because the target product was concurrently edited");
  }
}

async function applyStorefrontThemeProposal(
  db: TapFlowDb,
  workspaceId: string,
  targetId: string,
  before: StorefrontThemePatch,
  after: StorefrontThemePatch
): Promise<void> {
  if (targetId !== workspaceId) {
    throw new UserFacingError("Storefront theme proposal targetId must match workspaceId");
  }

  const [ws] = await db
    .select({
      id: workspaces.id,
      planTier: workspaces.planTier,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      themeConfigJson: workspaces.themeConfigJson,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new UserFacingError("Workspace not found");
  }

  if (after.hideBrandBadge === true) {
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

  const conditions: SQL[] = [eq(workspaces.id, workspaceId)];

  if (before.bio !== undefined) {
    if (ws.bio !== before.bio) {
      throw new UserFacingError("Proposal is stale because storefront bio was modified");
    }
    conditions.push(eq(workspaces.bio, before.bio));
  }
  if (before.displayName !== undefined) {
    if (ws.displayName !== before.displayName) {
      throw new UserFacingError("Proposal is stale because displayName was modified");
    }
    conditions.push(eq(workspaces.displayName, before.displayName));
  }

  const checksTheme =
    before.preset !== undefined ||
    before.layout !== undefined ||
    before.hideBrandBadge !== undefined;

  if (before.preset !== undefined && ws.themeConfigJson.preset !== before.preset) {
    throw new UserFacingError("Proposal is stale because theme preset was modified");
  }
  if (before.layout !== undefined && ws.themeConfigJson.layout !== before.layout) {
    throw new UserFacingError("Proposal is stale because theme layout was modified");
  }
  if (
    before.hideBrandBadge !== undefined &&
    Boolean(ws.themeConfigJson.hideBrandBadge) !== before.hideBrandBadge
  ) {
    throw new UserFacingError("Proposal is stale because hideBrandBadge setting was modified");
  }
  if (checksTheme) {
    conditions.push(
      sql`${workspaces.themeConfigJson} = ${JSON.stringify(ws.themeConfigJson)}::jsonb`
    );
  }

  const nextHideBadge =
    after.hideBrandBadge !== undefined
      ? after.hideBrandBadge
      : ws.themeConfigJson.hideBrandBadge;

  const nextThemeConfig = {
    ...ws.themeConfigJson,
    preset: after.preset ?? ws.themeConfigJson.preset,
    layout: after.layout ?? ws.themeConfigJson.layout,
    ...(typeof nextHideBadge === "boolean" ? { hideBrandBadge: nextHideBadge } : {}),
  };

  const [updated] = await db
    .update(workspaces)
    .set({
      ...(checksTheme ||
      after.preset !== undefined ||
      after.layout !== undefined ||
      after.hideBrandBadge !== undefined
        ? { themeConfigJson: nextThemeConfig }
        : {}),
      ...(after.bio !== undefined ? { bio: after.bio } : {}),
      ...(after.displayName !== undefined ? { displayName: after.displayName } : {}),
      updatedAt: new Date(),
    })
    .where(and(...conditions))
    .returning();

  if (!updated) {
    throw new UserFacingError("Proposal is stale because the storefront was concurrently edited");
  }
}

async function applyAutomationFlowPublishProposal(
  db: TapFlowDb,
  workspaceId: string,
  targetId: string,
  before: AutomationFlowPublishPatch,
  after: AutomationFlowPublishPatch
): Promise<void> {
  const [flow] = await db
    .select({
      id: automationFlows.id,
      status: automationFlows.status,
      draftStepsJson: automationFlows.draftStepsJson,
      liveStepsJson: automationFlows.liveStepsJson,
      triggerRulesJson: automationFlows.triggerRulesJson,
    })
    .from(automationFlows)
    .where(and(eq(automationFlows.id, targetId), eq(automationFlows.workspaceId, workspaceId)))
    .limit(1);

  if (!flow) {
    throw new UserFacingError("Target automation flow not found in workspace");
  }

  const conditions: SQL[] = [
    eq(automationFlows.id, targetId),
    eq(automationFlows.workspaceId, workspaceId),
  ];

  if (before.status !== undefined) {
    if (flow.status !== before.status) {
      throw new UserFacingError("Proposal is stale because automation flow status was modified");
    }
    conditions.push(eq(automationFlows.status, before.status));
  }
  if (before.liveStepsJson !== undefined) {
    if (!areJsonValuesEqual(flow.liveStepsJson ?? null, before.liveStepsJson)) {
      throw new UserFacingError("Proposal is stale because liveStepsJson was modified");
    }
    if (before.liveStepsJson === null) {
      conditions.push(isNull(automationFlows.liveStepsJson));
    } else {
      conditions.push(
        sql`${automationFlows.liveStepsJson} = ${JSON.stringify(before.liveStepsJson)}::jsonb`
      );
    }
  }
  if (before.triggerRulesJson !== undefined) {
    if (!areJsonValuesEqual(flow.triggerRulesJson, before.triggerRulesJson)) {
      throw new UserFacingError("Proposal is stale because triggerRulesJson was modified");
    }
    conditions.push(
      sql`${automationFlows.triggerRulesJson} = ${JSON.stringify(before.triggerRulesJson)}::jsonb`
    );
  }

  const nextStatus = after.status ?? flow.status;
  const nextLiveSteps =
    after.liveStepsJson !== undefined
      ? after.liveStepsJson
      : after.status === "live"
        ? flow.draftStepsJson
        : flow.liveStepsJson;

  if (nextStatus === "live" && (!Array.isArray(nextLiveSteps) || nextLiveSteps.length === 0)) {
    throw new UserFacingError("Add at least one step before publishing live");
  }

  const [updated] = await db
    .update(automationFlows)
    .set({
      ...(after.status !== undefined ? { status: after.status } : {}),
      ...(after.liveStepsJson !== undefined || after.status === "live"
        ? { liveStepsJson: nextLiveSteps }
        : {}),
      ...(after.triggerRulesJson !== undefined ? { triggerRulesJson: after.triggerRulesJson } : {}),
      updatedAt: new Date(),
    })
    .where(and(...conditions))
    .returning();

  if (!updated) {
    throw new UserFacingError(
      "Proposal is stale because the automation flow was concurrently edited"
    );
  }
}

async function applyEntityProposalWithToctou(
  db: TapFlowDb,
  workspaceId: string,
  targetEntity: ProposalTargetEntity,
  targetId: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>
): Promise<void> {
  switch (targetEntity) {
    case "product_copy":
      await applyProductCopyProposal(
        db,
        workspaceId,
        targetId,
        before as ProductCopyPatch,
        after as ProductCopyPatch
      );
      return;
    case "product_price":
      await applyProductPriceProposal(
        db,
        workspaceId,
        targetId,
        before as ProductPricePatch,
        after as ProductPricePatch
      );
      return;
    case "storefront_theme":
      await applyStorefrontThemeProposal(
        db,
        workspaceId,
        targetId,
        before as StorefrontThemePatch,
        after as StorefrontThemePatch
      );
      return;
    case "automation_flow_publish":
      await applyAutomationFlowPublishProposal(
        db,
        workspaceId,
        targetId,
        before as AutomationFlowPublishPatch,
        after as AutomationFlowPublishPatch
      );
      return;
  }
}

/**
 * Atomically approves and applies a staged `pending_approval` proposal after enforcing:
 * - Dual Safe Gate (`remote_mcp` allowed ONLY for `low_risk_copy` with live `owner` role,
 *   `allowLowRiskApprove === true`, and `agency:approvals:write` scope)
 * - Strict per-entity Zod schema validation (no mass assignment)
 * - Optimistic TOCTOU concurrency verification against `beforeJson`
 */
export async function approveAndApplyProposal(
  db: TapFlowDb,
  input: {
    workspaceId: string;
    proposalId: string;
    actor: ApproveProposalActor;
  }
): Promise<ChangeProposalDto> {
  const cleanWorkspaceId = typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
  const cleanProposalId = typeof input.proposalId === "string" ? input.proposalId.trim() : "";
  if (!cleanWorkspaceId || !cleanProposalId) {
    throw new UserFacingError("Workspace ID and proposal ID are required");
  }

  const [proposal] = await db
    .select(PROPOSAL_COLUMNS)
    .from(changeProposals)
    .where(
      and(
        eq(changeProposals.id, cleanProposalId),
        eq(changeProposals.workspaceId, cleanWorkspaceId)
      )
    )
    .limit(1);

  if (!proposal) {
    throw new UserFacingError("Change proposal not found in workspace");
  }
  if (proposal.status !== "pending_approval") {
    throw new UserFacingError(`Proposal cannot be approved from status '${proposal.status}'`);
  }

  if (
    !(PROPOSAL_TARGET_ENTITIES as readonly string[]).includes(proposal.targetEntity) ||
    !(PROPOSAL_RISK_LEVELS as readonly string[]).includes(proposal.riskLevel)
  ) {
    throw new UserFacingError("Unsupported proposal entity or riskLevel");
  }

  const targetEntity = proposal.targetEntity as ProposalTargetEntity;
  const riskLevel = proposal.riskLevel as ProposalRiskLevel;
  const { before, after } = validateProposalEntityPayload(
    targetEntity,
    riskLevel,
    proposal.beforeJson,
    proposal.afterJson
  );

  const reviewerIdentity = await assertApproveActorAuthorized(
    db,
    cleanWorkspaceId,
    riskLevel,
    input.actor
  );

  // Atomically claim pending_approval -> approved (works cleanly on both PGlite and neon-http)
  const [claimed] = await db
    .update(changeProposals)
    .set({
      status: "approved",
      reviewedByUserId: reviewerIdentity,
    })
    .where(
      and(
        eq(changeProposals.id, cleanProposalId),
        eq(changeProposals.workspaceId, cleanWorkspaceId),
        eq(changeProposals.status, "pending_approval")
      )
    )
    .returning();

  if (!claimed) {
    throw new UserFacingError("Proposal has already been processed");
  }

  try {
    await applyEntityProposalWithToctou(
      db,
      cleanWorkspaceId,
      targetEntity,
      proposal.targetId,
      before,
      after
    );
  } catch (error) {
    await db
      .update(changeProposals)
      .set({
        status: "pending_approval",
        reviewedByUserId: null,
      })
      .where(
        and(
          eq(changeProposals.id, cleanProposalId),
          eq(changeProposals.workspaceId, cleanWorkspaceId),
          eq(changeProposals.status, "approved")
        )
      )
      .catch(() => undefined);
    throw error;
  }

  const [applied] = await db
    .update(changeProposals)
    .set({
      status: "applied",
      reviewedByUserId: reviewerIdentity,
    })
    .where(
      and(
        eq(changeProposals.id, cleanProposalId),
        eq(changeProposals.workspaceId, cleanWorkspaceId),
        eq(changeProposals.status, "approved")
      )
    )
    .returning();

  if (!applied) {
    throw new Error("Failed to finalize proposal application");
  }

  return mapProposalRowToDto(applied);
}

/**
 * Rejects a `pending_approval` proposal without applying mutations, recording reviewer identity.
 */
export async function rejectProposal(
  db: TapFlowDb,
  input: {
    workspaceId: string;
    proposalId: string;
    actorUserId?: string;
    actorOperatorId?: number;
  }
): Promise<ChangeProposalDto> {
  const cleanWorkspaceId = typeof input.workspaceId === "string" ? input.workspaceId.trim() : "";
  const cleanProposalId = typeof input.proposalId === "string" ? input.proposalId.trim() : "";
  if (!cleanWorkspaceId || !cleanProposalId) {
    throw new UserFacingError("Workspace ID and proposal ID are required");
  }

  let reviewerIdentity: string;
  if (typeof input.actorUserId === "string" && input.actorUserId.trim()) {
    const cleanUserId = input.actorUserId.trim();
    await requireWorkspaceRole(db, cleanUserId, cleanWorkspaceId, "editor");
    reviewerIdentity = cleanUserId;
  } else if (
    typeof input.actorOperatorId === "number" &&
    Number.isSafeInteger(input.actorOperatorId) &&
    input.actorOperatorId > 0
  ) {
    reviewerIdentity = `tg_op:${input.actorOperatorId}`;
  } else {
    throw new UserFacingError("Unauthorized: reviewer identity is required to reject a proposal");
  }

  const [rejected] = await db
    .update(changeProposals)
    .set({
      status: "rejected",
      reviewedByUserId: reviewerIdentity,
    })
    .where(
      and(
        eq(changeProposals.id, cleanProposalId),
        eq(changeProposals.workspaceId, cleanWorkspaceId),
        eq(changeProposals.status, "pending_approval")
      )
    )
    .returning();

  if (rejected) {
    return mapProposalRowToDto(rejected);
  }

  const [existing] = await db
    .select({ id: changeProposals.id, status: changeProposals.status })
    .from(changeProposals)
    .where(
      and(
        eq(changeProposals.id, cleanProposalId),
        eq(changeProposals.workspaceId, cleanWorkspaceId)
      )
    )
    .limit(1);

  if (!existing) {
    throw new UserFacingError("Change proposal not found in workspace");
  }
  throw new UserFacingError(`Proposal cannot be rejected from status '${existing.status}'`);
}
