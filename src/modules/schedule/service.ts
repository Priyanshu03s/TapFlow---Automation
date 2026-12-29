import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { automationFlows, leadMagnets, scheduledPosts } from "@/db/schema";
import { UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export const SCHEDULE_PLATFORMS = ["instagram", "facebook", "linkedin"] as const;
export type SchedulePlatform = (typeof SCHEDULE_PLATFORMS)[number];

export const POST_FORMATS = ["post", "reel", "carousel", "story"] as const;
export type SchedulePostFormat = (typeof POST_FORMATS)[number];

export const SCHEDULE_STATUSES = ["draft", "scheduled", "published", "failed"] as const;
export type SchedulePostStatus = (typeof SCHEDULE_STATUSES)[number];

const SAFE_MEDIA_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export interface ScheduledPostDto {
  id: string;
  workspaceId: string;
  platform: SchedulePlatform;
  postFormat: SchedulePostFormat;
  caption: string;
  mediaUrl: string | null;
  firstComment: string | null;
  hashtags: string | null;
  linkedFlowId: string | null;
  linkedLeadMagnetId: string | null;
  scheduledFor: Date | null;
  timezone: string;
  status: SchedulePostStatus;
  publishedAt: Date | null;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export const UpsertScheduledPostSchema = z.object({
  id: z.string().trim().min(1).optional(),
  platform: z.enum(SCHEDULE_PLATFORMS).default("instagram"),
  postFormat: z.enum(POST_FORMATS).default("post"),
  caption: z.string().trim().min(1, "Post caption is required").max(2200),
  mediaUrl: z.string().trim().max(320_000).nullable().optional(),
  firstComment: z.string().trim().max(600).nullable().optional(),
  hashtags: z.string().trim().max(400).nullable().optional(),
  linkedFlowId: z.string().trim().max(80).nullable().optional(),
  linkedLeadMagnetId: z.string().trim().max(80).nullable().optional(),
  scheduledFor: z.string().trim().nullable().optional(),
  timezone: z.string().trim().max(64).default("Asia/Kolkata"),
  status: z.enum(SCHEDULE_STATUSES).default("scheduled"),
});

export type UpsertScheduledPostInput = z.input<typeof UpsertScheduledPostSchema>;

export function sanitizePostMediaUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:")) {
    if (trimmed.length > 320_000 || !SAFE_MEDIA_DATA_URI_RE.test(trimmed)) {
      throw new UserFacingError("Media image must be PNG, JPG, GIF, or WebP under 230 KB.");
    }
    return trimmed;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UserFacingError("Media URL must start with https://");
  }
  if (parsed.protocol !== "https:") {
    throw new UserFacingError("Media URL must start with https://");
  }
  return parsed.toString();
}

function mapPostRow(row: typeof scheduledPosts.$inferSelect): ScheduledPostDto {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    platform:
      row.platform === "facebook" || row.platform === "linkedin" ? row.platform : "instagram",
    postFormat:
      row.postFormat === "reel" || row.postFormat === "carousel" || row.postFormat === "story"
        ? row.postFormat
        : "post",
    caption: row.caption,
    mediaUrl: row.mediaUrl,
    firstComment: row.firstComment,
    hashtags: row.hashtags,
    linkedFlowId: row.linkedFlowId,
    linkedLeadMagnetId: row.linkedLeadMagnetId,
    scheduledFor: row.scheduledFor,
    timezone: row.timezone,
    status:
      row.status === "scheduled" || row.status === "published" || row.status === "failed"
        ? row.status
        : "draft",
    publishedAt: row.publishedAt,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listWorkspaceScheduledPosts(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<ScheduledPostDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");
  const rows = await db
    .select()
    .from(scheduledPosts)
    .where(eq(scheduledPosts.workspaceId, workspaceId))
    .orderBy(desc(scheduledPosts.scheduledFor), desc(scheduledPosts.createdAt));

  return rows.map(mapPostRow);
}

export async function upsertScheduledPost(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpsertScheduledPostInput
): Promise<ScheduledPostDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpsertScheduledPostSchema.parse(rawInput);

  const mediaUrl = sanitizePostMediaUrl(input.mediaUrl);
  const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : null;
  if (scheduledFor && Number.isNaN(scheduledFor.getTime())) {
    throw new UserFacingError("Invalid schedule date & time.");
  }
  if (input.status === "scheduled" && !scheduledFor) {
    throw new UserFacingError("Pick a date and time to schedule this post, or save as Draft.");
  }

  let linkedFlowId = input.linkedFlowId?.trim() || null;
  if (linkedFlowId) {
    const [flow] = await db
      .select({ id: automationFlows.id })
      .from(automationFlows)
      .where(
        and(eq(automationFlows.id, linkedFlowId), eq(automationFlows.workspaceId, workspaceId))
      )
      .limit(1);
    if (!flow) linkedFlowId = null;
  }

  let linkedLeadMagnetId = input.linkedLeadMagnetId?.trim() || null;
  if (linkedLeadMagnetId) {
    const [lm] = await db
      .select({ id: leadMagnets.id })
      .from(leadMagnets)
      .where(and(eq(leadMagnets.id, linkedLeadMagnetId), eq(leadMagnets.workspaceId, workspaceId)))
      .limit(1);
    if (!lm) linkedLeadMagnetId = null;
  }

  const now = new Date();
  const publishedAt = input.status === "published" ? now : null;

  if (input.id) {
    const [existing] = await db
      .select({ id: scheduledPosts.id })
      .from(scheduledPosts)
      .where(and(eq(scheduledPosts.id, input.id), eq(scheduledPosts.workspaceId, workspaceId)))
      .limit(1);
    if (!existing) {
      throw new UserFacingError("Scheduled post not found");
    }

    const [updated] = await db
      .update(scheduledPosts)
      .set({
        platform: input.platform,
        postFormat: input.postFormat,
        caption: input.caption,
        mediaUrl,
        firstComment: input.firstComment?.trim() || null,
        hashtags: input.hashtags?.trim() || null,
        linkedFlowId,
        linkedLeadMagnetId,
        scheduledFor,
        timezone: input.timezone,
        status: input.status,
        publishedAt,
        updatedAt: now,
      })
      .where(and(eq(scheduledPosts.id, input.id), eq(scheduledPosts.workspaceId, workspaceId)))
      .returning();

    if (!updated) throw new UserFacingError("Unable to update scheduled post");
    return mapPostRow(updated);
  }

  const id = `sp_${nanoid(12)}`;
  const [inserted] = await db
    .insert(scheduledPosts)
    .values({
      id,
      workspaceId,
      platform: input.platform,
      postFormat: input.postFormat,
      caption: input.caption,
      mediaUrl,
      firstComment: input.firstComment?.trim() || null,
      hashtags: input.hashtags?.trim() || null,
      linkedFlowId,
      linkedLeadMagnetId,
      scheduledFor,
      timezone: input.timezone,
      status: input.status,
      publishedAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!inserted) throw new UserFacingError("Unable to create scheduled post");
  return mapPostRow(inserted);
}

/**
 * Reschedules a post onto a new `YYYY-MM-DD` calendar day while preserving its time of day.
 */
export async function moveScheduledPostDate(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  postId: string,
  targetYmd: string
): Promise<ScheduledPostDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetYmd)) {
    throw new UserFacingError("Invalid target date format (expected YYYY-MM-DD).");
  }

  const [existing] = await db
    .select()
    .from(scheduledPosts)
    .where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.workspaceId, workspaceId)))
    .limit(1);
  if (!existing) {
    throw new UserFacingError("Scheduled post not found");
  }

  const prev = existing.scheduledFor ? new Date(existing.scheduledFor) : null;
  const hh = prev ? String(prev.getUTCHours()).padStart(2, "0") : "09";
  const mm = prev ? String(prev.getUTCMinutes()).padStart(2, "0") : "00";
  const nextDate = new Date(`${targetYmd}T${hh}:${mm}:00.000Z`);
  if (Number.isNaN(nextDate.getTime())) {
    throw new UserFacingError("Invalid target calendar date.");
  }

  const nextStatus = existing.status === "draft" ? "scheduled" : existing.status;

  const [updated] = await db
    .update(scheduledPosts)
    .set({
      scheduledFor: nextDate,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.workspaceId, workspaceId)))
    .returning();

  if (!updated) throw new UserFacingError("Unable to reschedule post");
  return mapPostRow(updated);
}

export async function publishScheduledPostNow(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  postId: string
): Promise<ScheduledPostDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");

  const now = new Date();
  const [updated] = await db
    .update(scheduledPosts)
    .set({
      status: "published",
      publishedAt: now,
      updatedAt: now,
    })
    .where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.workspaceId, workspaceId)))
    .returning();

  if (!updated) throw new UserFacingError("Scheduled post not found");
  return mapPostRow(updated);
}

export async function deleteScheduledPost(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  postId: string
): Promise<{ deletedId: string }> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const [deleted] = await db
    .delete(scheduledPosts)
    .where(and(eq(scheduledPosts.id, postId), eq(scheduledPosts.workspaceId, workspaceId)))
    .returning();
  if (!deleted) {
    throw new UserFacingError("Scheduled post not found");
  }
  return { deletedId: deleted.id };
}
