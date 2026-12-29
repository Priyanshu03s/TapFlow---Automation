import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { leadMagnetEntries, leadMagnets, leads, workspaces } from "@/db/schema";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import type { WorkspaceThemeConfig } from "@/modules/storefront/settings";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";
import {
  AUTOMATION_HOOK_CHANNELS,
  CUSTOM_FIELD_TYPES,
  LEAD_MAGNET_COVER_PRESETS,
  LEAD_MAGNET_THEME_STYLES,
  type AutomationHookChannel,
  type LeadMagnetCustomField,
  type LeadMagnetThemeStyle,
} from "./presets";

export const CAMPAIGN_TYPES = ["lead_magnet", "giveaway"] as const;
export type LeadMagnetCampaignType = (typeof CAMPAIGN_TYPES)[number];

export const CAMPAIGN_STATUSES = ["draft", "active", "paused", "ended"] as const;
export type LeadMagnetStatus = (typeof CAMPAIGN_STATUSES)[number];

const SLUG_RE = /^[a-z0-9][a-z0-9-_]{1,46}[a-z0-9]$/;
const RESERVED_SLUGS = new Set(["api", "new", "edit", "admin", "dashboard", "health"]);
const SAFE_COVER_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const PRESET_IDS = new Set(LEAD_MAGNET_COVER_PRESETS.map((p) => p.id));
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export interface DashboardLeadMagnetDto {
  id: string;
  workspaceId: string;
  slug: string;
  campaignType: LeadMagnetCampaignType;
  title: string;
  description: string;
  rewardLabel: string;
  deliveryUrl: string | null;
  coverImageUrl: string | null;
  customThankYouMessage: string | null;
  successTitle: string | null;
  successButtonText: string | null;
  buttonText: string | null;
  buttonColorHex: string | null;
  buttonTextColorHex: string | null;
  themeStyle: LeadMagnetThemeStyle;
  customFieldsJson: LeadMagnetCustomField[];
  showOnStorefront: boolean;
  templateEnabled: boolean;
  templateCode: string | null;
  templateUsageCount: number;
  automationHookChannel: AutomationHookChannel | null;
  requirePhone: boolean;
  endsAt: Date | null;
  winnerEntryId: string | null;
  winnerSummary: { name: string; socialHandle: string | null } | null;
  status: LeadMagnetStatus;
  entriesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface LeadMagnetEntryDto {
  id: string;
  campaignId: string;
  name: string;
  email: string;
  phone: string | null;
  socialHandle: string | null;
  responsesJson: Record<string, string>;
  referralCode: string | null;
  bonusEntries: number;
  createdAt: Date;
}

export interface PublicLeadMagnetViewDto {
  workspace: {
    id: string;
    handle: string;
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    themeConfigJson: WorkspaceThemeConfig;
    planTier: string;
  };
  campaign: {
    id: string;
    slug: string;
    campaignType: LeadMagnetCampaignType;
    title: string;
    description: string;
    rewardLabel: string;
    coverImageUrl: string | null;
    customThankYouMessage: string | null;
    successTitle: string | null;
    successButtonText: string | null;
    buttonText: string | null;
    buttonColorHex: string | null;
    buttonTextColorHex: string | null;
    themeStyle: LeadMagnetThemeStyle;
    customFieldsJson: LeadMagnetCustomField[];
    requirePhone: boolean;
    endsAt: Date | null;
    status: LeadMagnetStatus;
    entriesCount: number;
    winnerSummary: { name: string; socialHandle: string | null } | null;
  };
}

const CustomFieldSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1, "Question label is required").max(120),
  type: z.enum(CUSTOM_FIELD_TYPES),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
});

export const UpsertLeadMagnetSchema = z.object({
  id: z.string().trim().min(1).optional(),
  slug: z.string().trim().min(3, "Slug must be at least 3 characters").max(48),
  campaignType: z.enum(CAMPAIGN_TYPES).default("lead_magnet"),
  title: z.string().trim().min(2, "Campaign title is required").max(120),
  description: z.string().trim().max(500).default(""),
  rewardLabel: z.string().trim().min(2, "Reward / freebie title is required").max(140),
  deliveryUrl: z.string().trim().max(1000).nullable().optional(),
  coverImageUrl: z.string().trim().max(320_000).nullable().optional(),
  customThankYouMessage: z.string().trim().max(400).nullable().optional(),
  successTitle: z.string().trim().max(80).nullable().optional(),
  successButtonText: z.string().trim().max(40).nullable().optional(),
  buttonText: z.string().trim().max(40).nullable().optional(),
  buttonColorHex: z
    .string()
    .trim()
    .regex(HEX_COLOR_RE, "Button color must be a #RRGGBB hex code")
    .nullable()
    .optional(),
  buttonTextColorHex: z
    .string()
    .trim()
    .regex(HEX_COLOR_RE, "Button text color must be a #RRGGBB hex code")
    .nullable()
    .optional(),
  themeStyle: z.enum(LEAD_MAGNET_THEME_STYLES).default("light_cobalt"),
  customFieldsJson: z.array(CustomFieldSchema).max(12).default([]),
  showOnStorefront: z.boolean().default(false),
  templateEnabled: z.boolean().default(false),
  automationHookChannel: z.enum(AUTOMATION_HOOK_CHANNELS).nullable().optional(),
  requirePhone: z.boolean().default(false),
  endsAt: z.string().trim().nullable().optional(),
  status: z.enum(CAMPAIGN_STATUSES).default("active"),
});

export type UpsertLeadMagnetInput = z.input<typeof UpsertLeadMagnetSchema>;

export const SubmitLeadMagnetEntrySchema = z.object({
  campaignId: z.string().trim().min(1),
  name: z.string().trim().min(1, "Please enter your name").max(100),
  email: z.string().trim().email("Please enter a valid email address").max(160),
  phone: z.string().trim().max(32).optional(),
  socialHandle: z.string().trim().max(64).optional(),
  responses: z.record(z.string(), z.string().max(400)).optional(),
  refCode: z.string().trim().max(40).optional(),
});

export type SubmitLeadMagnetEntryInput = z.input<typeof SubmitLeadMagnetEntrySchema>;

export function normalizeCampaignSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 48);
  if (!SLUG_RE.test(cleaned) || RESERVED_SLUGS.has(cleaned)) {
    throw new UserFacingError(
      "Campaign slug must be 3–48 letters, numbers, hyphens, or underscores."
    );
  }
  return cleaned;
}

export function sanitizeDeliveryUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new UserFacingError("Enter a valid reward/download URL starting with https://");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UserFacingError("Reward URL must start with https:// or http://");
  }
  return parsed.toString();
}

export function sanitizeCoverImageUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "preset:cobalt_wave";
  if (PRESET_IDS.has(trimmed)) return trimmed;
  if (trimmed.startsWith("data:")) {
    if (trimmed.length > 320_000 || !SAFE_COVER_DATA_URI_RE.test(trimmed)) {
      throw new UserFacingError("Cover image must be a PNG, JPG, GIF, or WebP under 230 KB.");
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UserFacingError("Cover image URL must start with https://");
  }
  if (parsed.protocol !== "https:") {
    throw new UserFacingError("Cover image URL must start with https://");
  }
  return parsed.toString();
}

function normalizeSocialHandle(raw: string | undefined): string | null {
  const clean = (raw ?? "").trim().replace(/^@+/, "");
  if (!clean) return null;
  return `@${clean.slice(0, 60)}`;
}

function normalizeThemeStyle(raw: string | null | undefined): LeadMagnetThemeStyle {
  return raw === "minimal_paper" || raw === "midnight_dark" ? raw : "light_cobalt";
}

function normalizeStatus(raw: string | null | undefined): LeadMagnetStatus {
  if (raw === "draft" || raw === "paused" || raw === "ended") return raw;
  return "active";
}

function normalizeAutomationChannel(
  raw: string | null | undefined
): AutomationHookChannel | null {
  if (raw === "whatsapp" || raw === "instagram" || raw === "telegram" || raw === "email") {
    return raw;
  }
  return null;
}

function mapCampaignRow(
  row: typeof leadMagnets.$inferSelect,
  winnerSummary: { name: string; socialHandle: string | null } | null
): DashboardLeadMagnetDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    slug: row.slug,
    campaignType: row.campaignType === "giveaway" ? "giveaway" : "lead_magnet",
    title: row.title,
    description: row.description,
    rewardLabel: row.rewardLabel,
    deliveryUrl: row.deliveryUrl,
    coverImageUrl: row.coverImageUrl,
    customThankYouMessage: row.customThankYouMessage,
    successTitle: row.successTitle,
    successButtonText: row.successButtonText,
    buttonText: row.buttonText,
    buttonColorHex: row.buttonColorHex,
    buttonTextColorHex: row.buttonTextColorHex,
    themeStyle: normalizeThemeStyle(row.themeStyle),
    customFieldsJson: Array.isArray(row.customFieldsJson) ? row.customFieldsJson : [],
    showOnStorefront: Boolean(row.showOnStorefront),
    templateEnabled: Boolean(row.templateEnabled),
    templateCode: row.templateCode,
    templateUsageCount: row.templateUsageCount ?? 0,
    automationHookChannel: normalizeAutomationChannel(row.automationHookChannel),
    requirePhone: row.requirePhone,
    endsAt: row.endsAt,
    winnerEntryId: row.winnerEntryId,
    winnerSummary,
    status: normalizeStatus(row.status),
    entriesCount: row.entriesCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listWorkspaceLeadMagnets(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardLeadMagnetDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const rows = await db
    .select()
    .from(leadMagnets)
    .where(eq(leadMagnets.workspaceId, workspaceId))
    .orderBy(desc(leadMagnets.createdAt));

  const winnerIds = rows
    .map((r) => r.winnerEntryId)
    .filter((id): id is string => Boolean(id));

  const winnerMap = new Map<string, { name: string; socialHandle: string | null }>();
  if (winnerIds.length > 0) {
    const entries = await db
      .select({
        id: leadMagnetEntries.id,
        name: leadMagnetEntries.name,
        socialHandle: leadMagnetEntries.socialHandle,
      })
      .from(leadMagnetEntries)
      .where(eq(leadMagnetEntries.workspaceId, workspaceId));
    for (const entry of entries) {
      winnerMap.set(entry.id, { name: entry.name, socialHandle: entry.socialHandle });
    }
  }

  return rows.map((row) =>
    mapCampaignRow(row, row.winnerEntryId ? (winnerMap.get(row.winnerEntryId) ?? null) : null)
  );
}

export async function listCampaignEntries(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  campaignId: string
): Promise<LeadMagnetEntryDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  return db
    .select({
      id: leadMagnetEntries.id,
      campaignId: leadMagnetEntries.campaignId,
      name: leadMagnetEntries.name,
      email: leadMagnetEntries.email,
      phone: leadMagnetEntries.phone,
      socialHandle: leadMagnetEntries.socialHandle,
      responsesJson: leadMagnetEntries.responsesJson,
      referralCode: leadMagnetEntries.referralCode,
      bonusEntries: leadMagnetEntries.bonusEntries,
      createdAt: leadMagnetEntries.createdAt,
    })
    .from(leadMagnetEntries)
    .where(
      and(
        eq(leadMagnetEntries.workspaceId, workspaceId),
        eq(leadMagnetEntries.campaignId, campaignId)
      )
    )
    .orderBy(desc(leadMagnetEntries.createdAt));
}

function generateTemplateCode(): string {
  return `TF-${nanoid(6).toUpperCase().replace(/[^A-Z0-9]/g, "X")}`;
}

export async function upsertLeadMagnet(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpsertLeadMagnetInput
): Promise<DashboardLeadMagnetDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpsertLeadMagnetSchema.parse(rawInput);

  const slug = normalizeCampaignSlug(input.slug);
  const deliveryUrl = sanitizeDeliveryUrl(input.deliveryUrl);
  const coverImageUrl = sanitizeCoverImageUrl(input.coverImageUrl);
  const customThankYouMessage = input.customThankYouMessage?.trim() || null;
  const successTitle = input.successTitle?.trim() || null;
  const successButtonText = input.successButtonText?.trim() || null;
  const buttonText = input.buttonText?.trim() || null;
  const buttonColorHex = input.buttonColorHex ? input.buttonColorHex.toUpperCase() : null;
  const buttonTextColorHex = input.buttonTextColorHex
    ? input.buttonTextColorHex.toUpperCase()
    : null;
  const endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (endsAt && Number.isNaN(endsAt.getTime())) {
    throw new UserFacingError("Invalid end date for campaign");
  }

  if (input.campaignType === "lead_magnet" && input.status === "active" && !deliveryUrl) {
    throw new UserFacingError(
      "Published lead magnets require a Reward / Download URL (https://...) to unlock for visitors."
    );
  }

  const now = new Date();
  try {
    if (input.id) {
      const [existing] = await db
        .select({ id: leadMagnets.id, templateCode: leadMagnets.templateCode })
        .from(leadMagnets)
        .where(and(eq(leadMagnets.id, input.id), eq(leadMagnets.workspaceId, workspaceId)))
        .limit(1);
      if (!existing) {
        throw new UserFacingError("Campaign not found in this workspace");
      }

      const nextTemplateCode =
        input.templateEnabled && !existing.templateCode
          ? generateTemplateCode()
          : existing.templateCode;

      await db
        .update(leadMagnets)
        .set({
          slug,
          campaignType: input.campaignType,
          title: input.title,
          description: input.description,
          rewardLabel: input.rewardLabel,
          deliveryUrl,
          coverImageUrl,
          customThankYouMessage,
          successTitle,
          successButtonText,
          buttonText,
          buttonColorHex,
          buttonTextColorHex,
          themeStyle: input.themeStyle,
          customFieldsJson: input.customFieldsJson,
          showOnStorefront: input.showOnStorefront,
          templateEnabled: input.templateEnabled,
          templateCode: nextTemplateCode,
          automationHookChannel: input.automationHookChannel ?? null,
          requirePhone: input.requirePhone,
          endsAt,
          status: input.status,
          updatedAt: now,
        })
        .where(and(eq(leadMagnets.id, input.id), eq(leadMagnets.workspaceId, workspaceId)));
    } else {
      const id = `lm_${nanoid(12)}`;
      const templateCode = input.templateEnabled ? generateTemplateCode() : null;
      await db.insert(leadMagnets).values({
        id,
        workspaceId,
        slug,
        campaignType: input.campaignType,
        title: input.title,
        description: input.description,
        rewardLabel: input.rewardLabel,
        deliveryUrl,
        coverImageUrl,
        customThankYouMessage,
        successTitle,
        successButtonText,
        buttonText,
        buttonColorHex,
        buttonTextColorHex,
        themeStyle: input.themeStyle,
        customFieldsJson: input.customFieldsJson,
        showOnStorefront: input.showOnStorefront,
        templateEnabled: input.templateEnabled,
        templateCode,
        automationHookChannel: input.automationHookChannel ?? null,
        requirePhone: input.requirePhone,
        endsAt,
        status: input.status,
        entriesCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new UserFacingError(`Slug "${slug}" is already used in this workspace.`);
    }
    throw error;
  }

  const all = await listWorkspaceLeadMagnets(db, userId, workspaceId);
  const saved = all.find((c) => c.slug === slug);
  if (!saved) {
    throw new UserFacingError("Unable to load saved campaign");
  }
  return saved;
}

export async function toggleLeadMagnetStatus(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  campaignId: string,
  status: LeadMagnetStatus
): Promise<DashboardLeadMagnetDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [existing] = await db
    .select({ id: leadMagnets.id })
    .from(leadMagnets)
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)))
    .limit(1);
  if (!existing) {
    throw new UserFacingError("Campaign not found");
  }

  await db
    .update(leadMagnets)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)));

  const all = await listWorkspaceLeadMagnets(db, userId, workspaceId);
  const updated = all.find((c) => c.id === campaignId);
  if (!updated) throw new UserFacingError("Campaign not found");
  return updated;
}

export async function toggleLeadMagnetStorefrontListing(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  campaignId: string,
  showOnStorefront: boolean
): Promise<DashboardLeadMagnetDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [existing] = await db
    .select({ id: leadMagnets.id })
    .from(leadMagnets)
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)))
    .limit(1);
  if (!existing) {
    throw new UserFacingError("Campaign not found");
  }

  await db
    .update(leadMagnets)
    .set({ showOnStorefront, updatedAt: new Date() })
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)));

  const all = await listWorkspaceLeadMagnets(db, userId, workspaceId);
  const updated = all.find((c) => c.id === campaignId);
  if (!updated) throw new UserFacingError("Campaign not found");
  return updated;
}

export async function cloneLeadMagnetTemplateByCode(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawTemplateCode: string
): Promise<DashboardLeadMagnetDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const code = rawTemplateCode.trim().toUpperCase();
  if (!code || code.length < 4) {
    throw new UserFacingError("Enter a valid template code.");
  }

  const [source] = await db
    .select()
    .from(leadMagnets)
    .where(
      and(
        sql`upper(${leadMagnets.templateCode}) = ${code}`,
        eq(leadMagnets.templateEnabled, true)
      )
    )
    .limit(1);

  if (!source) {
    throw new UserFacingError("Template code not found or sharing is disabled.");
  }

  const clonedSlug = `${source.slug.slice(0, 32)}-${nanoid(4).toLowerCase()}`;
  const now = new Date();
  const id = `lm_${nanoid(12)}`;

  await db.insert(leadMagnets).values({
    id,
    workspaceId,
    slug: clonedSlug,
    campaignType: source.campaignType,
    title: `${source.title} (Copy)`,
    description: source.description,
    rewardLabel: source.rewardLabel,
    deliveryUrl: source.deliveryUrl,
    coverImageUrl: source.coverImageUrl,
    customThankYouMessage: source.customThankYouMessage,
    successTitle: source.successTitle,
    successButtonText: source.successButtonText,
    buttonText: source.buttonText,
    buttonColorHex: source.buttonColorHex,
    buttonTextColorHex: source.buttonTextColorHex,
    themeStyle: source.themeStyle,
    customFieldsJson: source.customFieldsJson,
    showOnStorefront: false,
    templateEnabled: false,
    templateCode: null,
    automationHookChannel: source.automationHookChannel,
    requirePhone: source.requirePhone,
    status: "draft",
    entriesCount: 0,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(leadMagnets)
    .set({ templateUsageCount: sql`${leadMagnets.templateUsageCount} + 1` })
    .where(eq(leadMagnets.id, source.id));

  const all = await listWorkspaceLeadMagnets(db, userId, workspaceId);
  const created = all.find((c) => c.id === id);
  if (!created) throw new UserFacingError("Unable to load cloned template");
  return created;
}

export async function pickGiveawayWinner(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  campaignId: string
): Promise<{
  campaign: DashboardLeadMagnetDto;
  winner: LeadMagnetEntryDto;
}> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const [campaign] = await db
    .select()
    .from(leadMagnets)
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)))
    .limit(1);
  if (!campaign) {
    throw new UserFacingError("Giveaway campaign not found");
  }

  const entries = await listCampaignEntries(db, userId, workspaceId, campaignId);
  if (entries.length === 0) {
    throw new UserFacingError("At least one entrant is required before picking a winner.");
  }

  // Weighted draw: 1 base ticket + bonusEntries earned via referrals
  const totalTickets = entries.reduce(
    (sum, entry) => sum + 1 + Math.max(0, entry.bonusEntries),
    0
  );
  let targetTicket = crypto.randomInt(totalTickets);
  let winner = entries[0]!;
  for (const entry of entries) {
    const tickets = 1 + Math.max(0, entry.bonusEntries);
    if (targetTicket < tickets) {
      winner = entry;
      break;
    }
    targetTicket -= tickets;
  }

  await db
    .update(leadMagnets)
    .set({
      winnerEntryId: winner.id,
      status: "ended",
      updatedAt: new Date(),
    })
    .where(and(eq(leadMagnets.id, campaignId), eq(leadMagnets.workspaceId, workspaceId)));

  const all = await listWorkspaceLeadMagnets(db, userId, workspaceId);
  const updated = all.find((c) => c.id === campaignId);
  if (!updated) throw new UserFacingError("Campaign not found");

  return { campaign: updated, winner };
}

export async function getPublicLeadMagnetByHandleAndSlug(
  db: TapFlowDb,
  rawHandle: string,
  rawSlug: string
): Promise<PublicLeadMagnetViewDto | null> {
  const handle = rawHandle.trim().replace(/^@/, "").toLowerCase();
  const slug = rawSlug.trim().toLowerCase();
  if (!handle || !slug) return null;

  const [ws] = await db
    .select({
      id: workspaces.id,
      handle: workspaces.handle,
      displayName: workspaces.displayName,
      bio: workspaces.bio,
      avatarUrl: workspaces.avatarUrl,
      themeConfigJson: workspaces.themeConfigJson,
      planTier: workspaces.planTier,
    })
    .from(workspaces)
    .where(sql`lower(${workspaces.handle}) = ${handle}`)
    .limit(1);

  if (!ws) return null;

  const [campaign] = await db
    .select()
    .from(leadMagnets)
    .where(and(eq(leadMagnets.workspaceId, ws.id), sql`lower(${leadMagnets.slug}) = ${slug}`))
    .limit(1);

  if (!campaign) return null;

  let winnerSummary: { name: string; socialHandle: string | null } | null = null;
  if (campaign.winnerEntryId) {
    const [winnerRow] = await db
      .select({
        name: leadMagnetEntries.name,
        socialHandle: leadMagnetEntries.socialHandle,
      })
      .from(leadMagnetEntries)
      .where(eq(leadMagnetEntries.id, campaign.winnerEntryId))
      .limit(1);
    if (winnerRow) {
      winnerSummary = winnerRow;
    }
  }

  return {
    workspace: ws,
    campaign: {
      id: campaign.id,
      slug: campaign.slug,
      campaignType: campaign.campaignType === "giveaway" ? "giveaway" : "lead_magnet",
      title: campaign.title,
      description: campaign.description,
      rewardLabel: campaign.rewardLabel,
      coverImageUrl: campaign.coverImageUrl,
      customThankYouMessage: campaign.customThankYouMessage,
      successTitle: campaign.successTitle,
      successButtonText: campaign.successButtonText,
      buttonText: campaign.buttonText,
      buttonColorHex: campaign.buttonColorHex,
      buttonTextColorHex: campaign.buttonTextColorHex,
      themeStyle: normalizeThemeStyle(campaign.themeStyle),
      customFieldsJson: Array.isArray(campaign.customFieldsJson)
        ? campaign.customFieldsJson
        : [],
      requirePhone: campaign.requirePhone,
      endsAt: campaign.endsAt,
      status: normalizeStatus(campaign.status),
      entriesCount: campaign.entriesCount,
      winnerSummary,
    },
  };
}

export async function submitLeadMagnetEntry(
  db: TapFlowDb,
  rawInput: SubmitLeadMagnetEntryInput
): Promise<{
  entryId: string;
  campaignType: LeadMagnetCampaignType;
  rewardLabel: string;
  deliveryUrl: string | null;
  successTitle: string | null;
  customThankYouMessage: string | null;
  successButtonText: string | null;
  referralCode: string;
  entriesCount: number;
}> {
  const input = SubmitLeadMagnetEntrySchema.parse(rawInput);

  const [campaign] = await db
    .select()
    .from(leadMagnets)
    .where(eq(leadMagnets.id, input.campaignId))
    .limit(1);

  if (!campaign) {
    throw new UserFacingError("Campaign not found");
  }
  if (campaign.status !== "active") {
    throw new UserFacingError("This campaign is no longer accepting entries.");
  }
  if (campaign.endsAt && campaign.endsAt.getTime() < Date.now()) {
    throw new UserFacingError("This campaign has already ended.");
  }
  const cleanPhone = input.phone?.trim() || null;
  if (campaign.requirePhone && (!cleanPhone || cleanPhone.length < 7)) {
    throw new UserFacingError("Please enter a valid WhatsApp / phone number.");
  }

  const customFields = Array.isArray(campaign.customFieldsJson) ? campaign.customFieldsJson : [];
  const rawResponses = input.responses ?? {};
  const cleanedResponses: Record<string, string> = {};
  for (const field of customFields) {
    const val = (rawResponses[field.id] ?? "").trim();
    if (field.required && !val) {
      throw new UserFacingError(`Please fill in "${field.label}".`);
    }
    if (val) {
      cleanedResponses[field.id] = val.slice(0, 400);
    }
  }

  let referredByEntryId: string | null = null;
  const cleanRef = input.refCode?.trim();
  if (cleanRef) {
    const [refRow] = await db
      .select({ id: leadMagnetEntries.id })
      .from(leadMagnetEntries)
      .where(
        and(
          eq(leadMagnetEntries.campaignId, campaign.id),
          eq(leadMagnetEntries.referralCode, cleanRef)
        )
      )
      .limit(1);
    if (refRow) {
      referredByEntryId = refRow.id;
    }
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const socialHandle = normalizeSocialHandle(input.socialHandle);
  const entryId = `lme_${nanoid(12)}`;
  const referralCode = `LM-${nanoid(6).toUpperCase().replace(/[^A-Z0-9]/g, "R")}`;

  try {
    await db.insert(leadMagnetEntries).values({
      id: entryId,
      campaignId: campaign.id,
      workspaceId: campaign.workspaceId,
      name: input.name.trim(),
      email: normalizedEmail,
      phone: cleanPhone,
      socialHandle,
      responsesJson: cleanedResponses,
      referralCode,
      referredByEntryId,
      bonusEntries: 0,
    });
  } catch (error) {
    if (isUniqueConstraintViolation(error)) {
      throw new UserFacingError(
        "You have already registered for this campaign with that email address."
      );
    }
    throw error;
  }

  if (referredByEntryId) {
    await db
      .update(leadMagnetEntries)
      .set({ bonusEntries: sql`${leadMagnetEntries.bonusEntries} + 2` })
      .where(eq(leadMagnetEntries.id, referredByEntryId));
  }

  await db.insert(leads).values({
    id: `lead_${nanoid(12)}`,
    workspaceId: campaign.workspaceId,
    email: normalizedEmail,
    phone: cleanPhone,
    sourceChannel: campaign.campaignType === "giveaway" ? "giveaway" : "lead_magnet",
    attributionId: campaign.id,
  });

  const [updatedCampaign] = await db
    .update(leadMagnets)
    .set({
      entriesCount: sql`${leadMagnets.entriesCount} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(leadMagnets.id, campaign.id))
    .returning();

  return {
    entryId,
    campaignType: campaign.campaignType === "giveaway" ? "giveaway" : "lead_magnet",
    rewardLabel: campaign.rewardLabel,
    deliveryUrl: campaign.deliveryUrl,
    successTitle: campaign.successTitle,
    customThankYouMessage: campaign.customThankYouMessage,
    successButtonText: campaign.successButtonText,
    referralCode,
    entriesCount: updatedCampaign?.entriesCount ?? campaign.entriesCount + 1,
  };
}
