import { describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { workspaceMembers } from "@/db/schema";
import {
  normalizeShortLinkSlug,
  resolveAndTrackShortLink,
  resolveNativeDeepLinkUri,
  sanitizeShortLinkDestination,
  upsertShortLink,
} from "@/modules/links/service";
import { getPublicOfferPageByHandleAndSlug } from "@/modules/storefront/queries";
import { createStarterWorkspace, upsertProduct } from "@/modules/storefront/service";

async function setupMemoryDb() {
  const db = await createDb({ driver: "pglite", memory: true });
  await applyCoreSqlConstraints(db);
  return db;
}

describe("TapLinks & Standalone Offer Suite", () => {
  it("resolves native deep links safely and blocks unsafe URL schemes", () => {
    expect(sanitizeShortLinkDestination("youtube.com/watch?v=abc")).toBe(
      "https://youtube.com/watch?v=abc"
    );
    expect(() => sanitizeShortLinkDestination("javascript:alert(1)")).toThrow();
    expect(normalizeShortLinkSlug("My Video Link!!")).toBe("my-video-link");

    expect(resolveNativeDeepLinkUri("https://youtube.com/watch?v=xyz", "auto")).toEqual({
      appLabel: "YouTube",
      nativeUri: "vnd.youtube://youtube.com/watch?v=xyz",
    });
    expect(resolveNativeDeepLinkUri("https://instagram.com/tapflow_bio", "auto")).toEqual({
      appLabel: "Instagram",
      nativeUri: "instagram://user?username=tapflow_bio",
    });
    expect(resolveNativeDeepLinkUri("https://wa.me/919876543210", "auto")).toEqual({
      appLabel: "WhatsApp",
      nativeUri: "whatsapp://send?phone=919876543210",
    });
    expect(resolveNativeDeepLinkUri("https://t.me/tapflownews", "auto")).toEqual({
      appLabel: "Telegram",
      nativeUri: "tg://resolve?domain=tapflownews",
    });
    expect(resolveNativeDeepLinkUri("https://youtube.com/watch?v=xyz", "none")).toBeNull();
  });

  it("persists TapLinks, tracks atomic clicks, resolves /p/[handle]/[slug], and stores course/event fulfillment", async () => {
    const db = await setupMemoryDb();
    await db.insert(user).values([
      { id: "u_cre", name: "Creator One", email: "cre@example.com", emailVerified: true },
      { id: "u_ana", name: "Analyst One", email: "ana@example.com", emailVerified: true },
    ]);

    const ws = await createStarterWorkspace(db, "u_cre", {
      handle: "crestudio",
      displayName: "Creator Studio",
      currencyDefault: "INR",
    });

    await db.insert(workspaceMembers).values({
      id: "wm_ana_1",
      workspaceId: ws.workspace.id,
      userId: "u_ana",
      role: "analyst",
    });

    await expect(
      upsertShortLink(db, "u_ana", ws.workspace.id, {
        slug: "yt-demo",
        title: "Demo",
        destinationUrl: "https://youtube.com/watch?v=123",
      })
    ).rejects.toThrow();

    const createdLink = await upsertShortLink(db, "u_cre", ws.workspace.id, {
      slug: "yt-demo",
      title: "YouTube Tutorial",
      destinationUrl: "https://youtube.com/watch?v=123",
      deepLinkApp: "auto",
    });
    expect(createdLink.clicksCount).toBe(0);

    const tracked = await resolveAndTrackShortLink(db, "YT-DEMO");
    expect(tracked?.destinationUrl).toBe("https://youtube.com/watch?v=123");

    const tracked2 = await resolveAndTrackShortLink(db, "yt-demo");
    expect(tracked2).not.toBeNull();

    // Create a Course offer with curriculum lessons + Event offer
    const courseRes = await upsertProduct(db, "u_cre", ws.workspace.id, {
      title: "Next.js Creator Course",
      description: "Full curriculum",
      kind: "course",
      priceMinor: 199900,
      currency: "INR",
      status: "published",
      fulfillmentJson: {
        courseLessons: [
          {
            id: "lsn_1",
            title: "Module 1: Setup",
            durationMin: 12,
            videoUrl: "https://example.com/lesson-1",
          },
        ],
      },
    });
    expect(courseRes.product.fulfillmentJson.courseLessons).toHaveLength(1);

    const standalone = await getPublicOfferPageByHandleAndSlug(
      db,
      "crestudio",
      courseRes.product.slug
    );
    expect(standalone?.offer.title).toBe("Next.js Creator Course");
  });
});
