import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { communities, communityMemberships, products, workspaces } from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export const COMMUNITY_PLATFORMS = ["telegram", "discord"] as const;
export type CommunityPlatform = (typeof COMMUNITY_PLATFORMS)[number];

export const PLAN_INTERVAL_UNITS = ["days", "months", "lifetime"] as const;
export type PlanIntervalUnit = (typeof PLAN_INTERVAL_UNITS)[number];

export const MEMBERSHIP_STATUSES = ["active", "expired", "revoked"] as const;
export type CommunityMembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export interface CommunityPlanSpec {
  id: string;
  label: string;
  intervalUnit: PlanIntervalUnit;
  intervalCount: number;
  priceMinor: number;
  compareAtMinor?: number | null;
  currency: "INR" | "USD";
  roleName?: string;
  active: boolean;
}

export interface DashboardCommunityDto {
  id: string;
  workspaceId: string;
  productId: string | null;
  platform: CommunityPlatform;
  name: string;
  description: string;
  handleOrGuildId: string;
  inviteUrl: string;
  plansJson: CommunityPlanSpec[];
  status: "active" | "paused";
  membersCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommunityMembershipDto {
  id: string;
  communityId: string;
  workspaceId: string;
  orderId: string | null;
  planId: string;
  planLabel: string;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  platformHandle: string | null;
  inviteToken: string;
  status: CommunityMembershipStatus;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface OrderCommunityPassDto {
  membershipId: string;
  platform: CommunityPlatform;
  communityName: string;
  handleOrGuildId: string;
  inviteUrl: string;
  inviteToken: string;
  planLabel: string;
  roleName: string | null;
  status: CommunityMembershipStatus;
  expiresAt: Date | null;
}

const CommunityPlanSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1, "Plan name is required").max(80),
  intervalUnit: z.enum(PLAN_INTERVAL_UNITS).default("months"),
  intervalCount: z.number().int().min(1).max(365).default(1),
  priceMinor: z.number().int().min(0).max(100_000_000),
  compareAtMinor: z.number().int().min(0).max(100_000_000).nullable().optional(),
  currency: z.enum(["INR", "USD"]).default("INR"),
  roleName: z.string().trim().max(60).optional(),
  active: z.boolean().default(true),
});

export const UpsertCommunitySchema = z.object({
  id: z.string().trim().min(1).optional(),
  platform: z.enum(COMMUNITY_PLATFORMS).default("telegram"),
  name: z.string().trim().min(2, "Community name is required").max(100),
  description: z.string().trim().max(800).default(""),
  handleOrGuildId: z.string().trim().min(2, "Channel handle or Guild ID is required").max(120),
  inviteUrl: z.string().trim().min(1, "Community invite link is required").max(600),
  plansJson: z.array(CommunityPlanSchema).min(1, "Add at least one pricing plan").max(6),
  status: z.enum(["active", "paused"]).default("active"),
});

export type UpsertCommunityInput = z.input<typeof UpsertCommunitySchema>;

export const GrantMembershipSchema = z.object({
  communityId: z.string().trim().min(1),
  planId: z.string().trim().min(1).optional(),
  memberName: z.string().trim().min(1, "Member name is required").max(100),
  memberEmail: z.string().trim().email("Enter a valid email address").max(160),
  memberPhone: z.string().trim().max(32).optional(),
  platformHandle: z.string().trim().max(80).optional(),
});

export type GrantMembershipInput = z.input<typeof GrantMembershipSchema>;

export function sanitizeCommunityInviteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new UserFacingError("Community invite link is required.");
  }
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new UserFacingError("Enter a valid https:// invite link (t.me/... or discord.gg/...).");
  }
  if (parsed.protocol !== "https:") {
    throw new UserFacingError("Community invite link must start with https://.");
  }
  return parsed.toString();
}

export function computePlanExpiry(
  unit: PlanIntervalUnit,
  count: number,
  fromDate = new Date()
): Date | null {
  if (unit === "lifetime") return null;
  const expiry = new Date(fromDate.getTime());
  if (unit === "days") {
    expiry.setUTCDate(expiry.getUTCDate() + Math.max(1, count));
    return expiry;
  }
  expiry.setUTCMonth(expiry.getUTCMonth() + Math.max(1, count));
  return expiry;
}

function mapCommunityRow(row: typeof communities.$inferSelect): DashboardCommunityDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    productId: row.productId,
    platform: row.platform === "discord" ? "discord" : "telegram",
    name: row.name,
    description: row.description,
    handleOrGuildId: row.handleOrGuildId,
    inviteUrl: row.inviteUrl,
    plansJson: Array.isArray(row.plansJson) ? row.plansJson : [],
    status: row.status === "paused" ? "paused" : "active",
    membersCount: row.membersCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listWorkspaceCommunities(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardCommunityDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");
  const rows = await db
    .select()
    .from(communities)
    .where(eq(communities.workspaceId, workspaceId))
    .orderBy(desc(communities.createdAt));

  return rows.map(mapCommunityRow);
}

export async function listCommunityMembers(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  communityId?: string
): Promise<CommunityMembershipDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const rows = await db
    .select()
    .from(communityMemberships)
    .where(
      communityId
        ? and(
            eq(communityMemberships.workspaceId, workspaceId),
            eq(communityMemberships.communityId, communityId)
          )
        : eq(communityMemberships.workspaceId, workspaceId)
    )
    .orderBy(desc(communityMemberships.createdAt));

  return rows.map((r) => ({
    id: r.id,
    communityId: r.communityId,
    workspaceId: r.workspaceId,
    orderId: r.orderId,
    planId: r.planId,
    planLabel: r.planLabel,
    memberName: r.memberName,
    memberEmail: r.memberEmail,
    memberPhone: r.memberPhone,
    platformHandle: r.platformHandle,
    inviteToken: r.inviteToken,
    status: r.status === "expired" || r.status === "revoked" ? r.status : "active",
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

export async function upsertCommunity(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpsertCommunityInput
): Promise<DashboardCommunityDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpsertCommunitySchema.parse(rawInput);

  const inviteUrl = sanitizeCommunityInviteUrl(input.inviteUrl);
  const activePlans = input.plansJson.filter((p) => p.active);
  const lowestPlan =
    activePlans.sort((a, b) => a.priceMinor - b.priceMinor)[0] ?? input.plansJson[0]!;
  const now = new Date();
  const productStatus = input.status === "active" ? "published" : "draft";

  if (input.id) {
    const [existing] = await db
      .select()
      .from(communities)
      .where(and(eq(communities.id, input.id), eq(communities.workspaceId, workspaceId)))
      .limit(1);
    if (!existing) {
      throw new UserFacingError("Community not found");
    }

    if (existing.productId) {
      await db
        .update(products)
        .set({
          title: input.name,
          description:
            input.description ||
            `Private ${input.platform === "discord" ? "Discord" : "Telegram"} membership pass (${lowestPlan.label}).`,
          priceMinor: lowestPlan.priceMinor,
          compareAtMinor: lowestPlan.compareAtMinor ?? null,
          currency: lowestPlan.currency,
          status: productStatus,
        })
        .where(and(eq(products.id, existing.productId), eq(products.workspaceId, workspaceId)));
    }

    const [updated] = await db
      .update(communities)
      .set({
        platform: input.platform,
        name: input.name,
        description: input.description,
        handleOrGuildId: input.handleOrGuildId,
        inviteUrl,
        plansJson: input.plansJson,
        status: input.status,
        updatedAt: now,
      })
      .where(and(eq(communities.id, input.id), eq(communities.workspaceId, workspaceId)))
      .returning();

    if (!updated) throw new UserFacingError("Unable to update community");
    return mapCommunityRow(updated);
  }

  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new UserFacingError("Workspace not found");

  const productId = `prod_${nanoid(12)}`;
  const slugBase = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const slug = `${slugBase || "community"}-${nanoid(4).toLowerCase()}`;

  await db.insert(products).values({
    id: productId,
    workspaceId,
    slug,
    kind: "community",
    title: input.name,
    description:
      input.description ||
      `Private ${input.platform === "discord" ? "Discord" : "Telegram"} membership pass (${lowestPlan.label}).`,
    priceMinor: lowestPlan.priceMinor,
    compareAtMinor: lowestPlan.compareAtMinor ?? null,
    currency: lowestPlan.currency,
    status: productStatus,
    sortOrder: 0,
    fulfillmentJson: {},
  });

  const communityId = `com_${nanoid(12)}`;
  const [inserted] = await db
    .insert(communities)
    .values({
      id: communityId,
      workspaceId,
      productId,
      platform: input.platform,
      name: input.name,
      description: input.description,
      handleOrGuildId: input.handleOrGuildId,
      inviteUrl,
      plansJson: input.plansJson,
      status: input.status,
      membersCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!inserted) throw new UserFacingError("Unable to create community");
  return mapCommunityRow(inserted);
}

export async function grantCommunityMembership(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: GrantMembershipInput
): Promise<CommunityMembershipDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = GrantMembershipSchema.parse(rawInput);

  const [community] = await db
    .select()
    .from(communities)
    .where(
      and(eq(communities.id, input.communityId), eq(communities.workspaceId, workspaceId))
    )
    .limit(1);
  if (!community) {
    throw new UserFacingError("Community not found");
  }

  const plans = Array.isArray(community.plansJson) ? community.plansJson : [];
  const chosenPlan =
    plans.find((p) => p.id === input.planId) ?? plans.find((p) => p.active) ?? plans[0];
  const planId = chosenPlan?.id ?? "manual";
  const planLabel = chosenPlan?.label ?? "VIP Access";
  const expiresAt = chosenPlan
    ? computePlanExpiry(chosenPlan.intervalUnit, chosenPlan.intervalCount)
    : null;

  const id = `mem_${nanoid(12)}`;
  const inviteToken = `PASS-${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;
  const now = new Date();

  const [created] = await db
    .insert(communityMemberships)
    .values({
      id,
      communityId: community.id,
      workspaceId,
      orderId: null,
      planId,
      planLabel,
      memberName: input.memberName,
      memberEmail: input.memberEmail.toLowerCase(),
      memberPhone: input.memberPhone?.trim() || null,
      platformHandle: input.platformHandle?.trim() || null,
      inviteToken,
      status: "active",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  await db
    .update(communities)
    .set({
      membersCount: sql`${communities.membersCount} + 1`,
      updatedAt: now,
    })
    .where(eq(communities.id, community.id));

  if (!created) throw new UserFacingError("Failed to issue membership pass");

  return {
    id: created.id,
    communityId: created.communityId,
    workspaceId: created.workspaceId,
    orderId: created.orderId,
    planId: created.planId,
    planLabel: created.planLabel,
    memberName: created.memberName,
    memberEmail: created.memberEmail,
    memberPhone: created.memberPhone,
    platformHandle: created.platformHandle,
    inviteToken: created.inviteToken,
    status: "active",
    expiresAt: created.expiresAt,
    createdAt: created.createdAt,
  };
}

export async function updateCommunityMembershipStatus(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  memberId: string,
  status: CommunityMembershipStatus
): Promise<{ id: string; status: CommunityMembershipStatus }> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [updated] = await db
    .update(communityMemberships)
    .set({ status, updatedAt: new Date() })
    .where(
      and(
        eq(communityMemberships.id, memberId),
        eq(communityMemberships.workspaceId, workspaceId)
      )
    )
    .returning();

  if (!updated) {
    throw new UserFacingError("Membership record not found");
  }
  return { id: updated.id, status };
}

/**
 * Idempotently provisions a VIP Telegram / Discord membership pass when a paid order
 * matches a workspace `community` offer.
 */
export async function provisionCommunityAccessForOrder(
  db: TapFlowDb,
  params: {
    orderId: string;
    workspaceId: string;
    productId: string;
    buyerEmail: string;
    buyerPhone: string | null;
  }
): Promise<void> {
  const [existingPass] = await db
    .select({ id: communityMemberships.id })
    .from(communityMemberships)
    .where(eq(communityMemberships.orderId, params.orderId))
    .limit(1);
  if (existingPass) return;

  const [community] = await db
    .select()
    .from(communities)
    .where(
      and(
        eq(communities.workspaceId, params.workspaceId),
        eq(communities.productId, params.productId)
      )
    )
    .limit(1);
  if (!community) return;

  const plans = Array.isArray(community.plansJson) ? community.plansJson : [];
  const defaultPlan = plans.find((p) => p.active) ?? plans[0];
  const expiresAt = defaultPlan
    ? computePlanExpiry(defaultPlan.intervalUnit, defaultPlan.intervalCount)
    : null;

  const now = new Date();
  await db.insert(communityMemberships).values({
    id: `mem_${nanoid(12)}`,
    communityId: community.id,
    workspaceId: params.workspaceId,
    orderId: params.orderId,
    planId: defaultPlan?.id ?? "default",
    planLabel: defaultPlan?.label ?? "VIP Community Access",
    memberName: params.buyerEmail.split("@")[0] || "Member",
    memberEmail: params.buyerEmail.toLowerCase(),
    memberPhone: params.buyerPhone,
    inviteToken: `PASS-${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`,
    status: "active",
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(communities)
    .set({
      membersCount: sql`${communities.membersCount} + 1`,
      updatedAt: now,
    })
    .where(eq(communities.id, community.id));
}

export async function getCommunityPassForOrder(
  db: TapFlowDb,
  orderId: string
): Promise<OrderCommunityPassDto | null> {
  const [membership] = await db
    .select()
    .from(communityMemberships)
    .where(eq(communityMemberships.orderId, orderId))
    .limit(1);
  if (!membership) return null;

  const [community] = await db
    .select()
    .from(communities)
    .where(eq(communities.id, membership.communityId))
    .limit(1);
  if (!community) return null;

  const matchedPlan = (community.plansJson ?? []).find((p) => p.id === membership.planId);

  return {
    membershipId: membership.id,
    platform: community.platform === "discord" ? "discord" : "telegram",
    communityName: community.name,
    handleOrGuildId: community.handleOrGuildId,
    inviteUrl: community.inviteUrl,
    inviteToken: membership.inviteToken,
    planLabel: membership.planLabel,
    roleName: matchedPlan?.roleName ?? null,
    status:
      membership.status === "expired" || membership.status === "revoked"
        ? membership.status
        : "active",
    expiresAt: membership.expiresAt,
  };
}
