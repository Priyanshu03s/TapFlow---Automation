import { and, desc, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import type { TapFlowDb } from "@/db";
import { analyticsEvents, shortLinks } from "@/db/schema";
import { isUniqueConstraintViolation, UserFacingError } from "@/lib/errors";
import { requireWorkspaceRole } from "@/modules/workspaces/rbac";

export const DEEP_LINK_APPS = [
  "auto",
  "youtube",
  "instagram",
  "whatsapp",
  "telegram",
  "none",
] as const;
export type DeepLinkAppKind = (typeof DEEP_LINK_APPS)[number];

export const SHORT_LINK_STATUSES = ["active", "paused"] as const;
export type ShortLinkStatus = (typeof SHORT_LINK_STATUSES)[number];

const SLUG_RE = /^[a-z0-9][a-z0-9-_]{1,38}[a-z0-9]$/;
const RESERVED_LINK_SLUGS = new Set(["api", "new", "edit", "admin", "dashboard", "health"]);

export interface DashboardShortLinkDto {
  id: string;
  workspaceId: string;
  slug: string;
  title: string;
  destinationUrl: string;
  deepLinkApp: DeepLinkAppKind;
  clicksCount: number;
  status: ShortLinkStatus;
  createdAt: Date;
  updatedAt: Date;
}

export const UpsertShortLinkSchema = z.object({
  id: z.string().trim().min(1).optional(),
  slug: z.string().trim().min(2, "Short slug must be at least 2 characters").max(40),
  title: z.string().trim().min(1, "Link title is required").max(120),
  destinationUrl: z.string().trim().min(1, "Destination URL is required").max(1000),
  deepLinkApp: z.enum(DEEP_LINK_APPS).default("auto"),
  status: z.enum(SHORT_LINK_STATUSES).default("active"),
});

export type UpsertShortLinkInput = z.input<typeof UpsertShortLinkSchema>;

export function sanitizeShortLinkDestination(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new UserFacingError("Destination URL is required");
  }
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new UserFacingError("Enter a valid destination URL starting with https://");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new UserFacingError("Only http:// and https:// destination URLs are allowed");
  }
  return parsed.toString();
}

export function normalizeShortLinkSlug(rawSlug: string): string {
  const cleaned = rawSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 40);
  if (!SLUG_RE.test(cleaned) || RESERVED_LINK_SLUGS.has(cleaned)) {
    throw new UserFacingError(
      "Short slug must be 3–40 letters, numbers, hyphens, or underscores (and not a reserved word)."
    );
  }
  return cleaned;
}

/**
 * Resolves a native mobile deep-link URI when opening YouTube, Instagram, WhatsApp, or Telegram
 * links from inside social in-app browsers, returning null when web redirect is best.
 */
export function resolveNativeDeepLinkUri(
  destinationUrl: string,
  appMode: DeepLinkAppKind
): { appLabel: string; nativeUri: string } | null {
  if (appMode === "none") return null;

  let parsed: URL;
  try {
    parsed = new URL(destinationUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const effectiveApp =
    appMode !== "auto"
      ? appMode
      : host.includes("youtube.com") || host.includes("youtu.be")
        ? "youtube"
        : host.includes("instagram.com")
          ? "instagram"
          : host.includes("wa.me") || host.includes("whatsapp.com")
            ? "whatsapp"
            : host.includes("t.me") || host.includes("telegram.me")
              ? "telegram"
              : "none";

  if (effectiveApp === "youtube") {
    const cleanTarget = destinationUrl.replace(/^https?:\/\//i, "");
    return { appLabel: "YouTube", nativeUri: `vnd.youtube://${cleanTarget}` };
  }
  if (effectiveApp === "instagram") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length === 1 && !["p", "reel", "stories", "explore"].includes(parts[0])) {
      return {
        appLabel: "Instagram",
        nativeUri: `instagram://user?username=${encodeURIComponent(parts[0])}`,
      };
    }
    return { appLabel: "Instagram", nativeUri: `instagram://` };
  }
  if (effectiveApp === "whatsapp") {
    const phone = parsed.pathname.replace(/\D/g, "");
    if (phone) {
      return { appLabel: "WhatsApp", nativeUri: `whatsapp://send?phone=${phone}` };
    }
    return { appLabel: "WhatsApp", nativeUri: `whatsapp://` };
  }
  if (effectiveApp === "telegram") {
    const domain = parsed.pathname.split("/").filter(Boolean)[0];
    if (domain && !domain.startsWith("+")) {
      return { appLabel: "Telegram", nativeUri: `tg://resolve?domain=${encodeURIComponent(domain)}` };
    }
    return null;
  }

  return null;
}

export async function listWorkspaceShortLinks(
  db: TapFlowDb,
  userId: string,
  workspaceId: string
): Promise<DashboardShortLinkDto[]> {
  await requireWorkspaceRole(db, userId, workspaceId, "analyst");

  const rows = await db
    .select({
      id: shortLinks.id,
      workspaceId: shortLinks.workspaceId,
      slug: shortLinks.slug,
      title: shortLinks.title,
      destinationUrl: shortLinks.destinationUrl,
      deepLinkApp: shortLinks.deepLinkApp,
      clicksCount: shortLinks.clicksCount,
      status: shortLinks.status,
      createdAt: shortLinks.createdAt,
      updatedAt: shortLinks.updatedAt,
    })
    .from(shortLinks)
    .where(eq(shortLinks.workspaceId, workspaceId))
    .orderBy(desc(shortLinks.createdAt));

  return rows.map((row) => ({
    ...row,
    deepLinkApp: (DEEP_LINK_APPS.includes(row.deepLinkApp as DeepLinkAppKind)
      ? row.deepLinkApp
      : "auto") as DeepLinkAppKind,
    status: (row.status === "paused" ? "paused" : "active") as ShortLinkStatus,
  }));
}

export async function upsertShortLink(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  rawInput: UpsertShortLinkInput
): Promise<DashboardShortLinkDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const input = UpsertShortLinkSchema.parse(rawInput);
  const slug = normalizeShortLinkSlug(input.slug);
  const destinationUrl = sanitizeShortLinkDestination(input.destinationUrl);

  try {
    if (input.id) {
      const [updated] = await db
        .update(shortLinks)
        .set({
          slug,
          title: input.title,
          destinationUrl,
          deepLinkApp: input.deepLinkApp,
          status: input.status,
          updatedAt: new Date(),
        })
        .where(and(eq(shortLinks.id, input.id), eq(shortLinks.workspaceId, workspaceId)))
        .returning();
      if (!updated) {
        throw new UserFacingError("Short link not found in workspace");
      }
      return {
        ...updated,
        deepLinkApp: updated.deepLinkApp as DeepLinkAppKind,
        status: updated.status as ShortLinkStatus,
      };
    }

    const [created] = await db
      .insert(shortLinks)
      .values({
        id: `sl_${nanoid(14)}`,
        workspaceId,
        slug,
        title: input.title,
        destinationUrl,
        deepLinkApp: input.deepLinkApp,
        status: input.status,
      })
      .returning();

    return {
      ...created,
      deepLinkApp: created.deepLinkApp as DeepLinkAppKind,
      status: created.status as ShortLinkStatus,
    };
  } catch (error) {
    if (isUniqueConstraintViolation(error, "short_links_slug_lower_idx")) {
      throw new UserFacingError(`Short link "/l/${slug}" is already taken — choose another slug.`);
    }
    throw error;
  }
}

export async function toggleShortLinkStatus(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  linkId: string,
  rawStatus: ShortLinkStatus
): Promise<DashboardShortLinkDto> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const status = z.enum(SHORT_LINK_STATUSES).parse(rawStatus);

  const [updated] = await db
    .update(shortLinks)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(shortLinks.id, linkId), eq(shortLinks.workspaceId, workspaceId)))
    .returning();

  if (!updated) {
    throw new UserFacingError("Short link not found");
  }
  return {
    ...updated,
    deepLinkApp: updated.deepLinkApp as DeepLinkAppKind,
    status: updated.status as ShortLinkStatus,
  };
}

export async function deleteShortLink(
  db: TapFlowDb,
  userId: string,
  workspaceId: string,
  linkId: string
): Promise<{ deletedId: string }> {
  await requireWorkspaceRole(db, userId, workspaceId, "editor");
  const [deleted] = await db
    .delete(shortLinks)
    .where(and(eq(shortLinks.id, linkId), eq(shortLinks.workspaceId, workspaceId)))
    .returning();
  if (!deleted) {
    throw new UserFacingError("Short link not found");
  }
  return { deletedId: deleted.id };
}

/**
 * Resolves an active short link by slug, atomically increments `clicksCount`,
 * and records a privacy-safe `short_link_click` event.
 */
export async function resolveAndTrackShortLink(
  db: TapFlowDb,
  rawSlug: string
): Promise<{
  id: string;
  slug: string;
  title: string;
  destinationUrl: string;
  deepLinkApp: DeepLinkAppKind;
} | null> {
  const cleanSlug = rawSlug.trim().toLowerCase();
  if (!cleanSlug) return null;

  const [updated] = await db
    .update(shortLinks)
    .set({
      clicksCount: sql`${shortLinks.clicksCount} + 1`,
      updatedAt: new Date(),
    })
    .where(and(sql`lower(${shortLinks.slug}) = ${cleanSlug}`, eq(shortLinks.status, "active")))
    .returning();

  if (!updated) return null;

  await db.insert(analyticsEvents).values({
    id: `evt_${nanoid(16)}`,
    workspaceId: updated.workspaceId,
    eventName: "short_link_click",
    metaJson: { shortLinkId: updated.id, slug: updated.slug },
  });

  return {
    id: updated.id,
    slug: updated.slug,
    title: updated.title,
    destinationUrl: updated.destinationUrl,
    deepLinkApp: (DEEP_LINK_APPS.includes(updated.deepLinkApp as DeepLinkAppKind)
      ? updated.deepLinkApp
      : "auto") as DeepLinkAppKind,
  };
}
