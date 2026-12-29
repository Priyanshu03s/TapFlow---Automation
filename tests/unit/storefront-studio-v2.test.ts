import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { applyCoreSqlConstraints, createDb } from "@/db";
import { user } from "@/db/auth-schema";
import { analyticsEvents, products, workspaceMembers } from "@/db/schema";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { createStarterWorkspace, updateStorefrontTheme } from "@/modules/storefront/service";
import {
  buildSanitizedStoreSettings,
  normalizeStoreSettings,
  renderStorefrontQrSvg,
  resolveContrastForegroundHex,
  resolveStorefrontSeoMetadata,
  resolveSurfaceContrastPalette,
  resolveThemeAppearance,
  sanitizeAvatarUrl,
  sanitizeBackgroundImageUrl,
  sanitizeGaMeasurementId,
  sanitizeMetaPixelId,
  sanitizeOptionalHexColor,
  sanitizeSocialUrl,
} from "@/modules/storefront/settings";
import { updateStorefrontSettings } from "@/modules/storefront/settings-service";
import {
  getStorefrontStudioAnalytics,
  recordStorefrontEvent,
} from "@/modules/storefront/studio-analytics";

async function setupMemoryDb() {
  const db = await createDb({ driver: "pglite", memory: true });
  await applyCoreSqlConstraints(db);
  return db;
}

describe("Storefront Studio v2 validation & SVG helpers", () => {
  it("sanitizes HTTPS social URLs, expands @handles cleanly, and blocks XSS schemes", () => {
    expect(sanitizeSocialUrl("@tapflow_creator", "instagram")).toBe(
      "https://instagram.com/tapflow_creator"
    );
    expect(sanitizeSocialUrl("@devbuilder", "x")).toBe("https://x.com/devbuilder");
    expect(sanitizeSocialUrl("youtube.com/@studio", "youtube")).toBe(
      "https://youtube.com/@studio"
    );
    expect(sanitizeSocialUrl("", "website")).toBe("");

    expect(() => sanitizeSocialUrl("javascript:alert(1)", "website")).toThrow();
    expect(() => sanitizeSocialUrl("data:text/html,<script>", "instagram")).toThrow();
    expect(() => sanitizeSocialUrl("vbscript:msgbox(1)", "linkedin")).toThrow();
    expect(() => sanitizeSocialUrl("https://evil.com/\nnewline", "website")).toThrow();
  });

  it("validates GA4 Measurement IDs and Meta Pixel IDs strictly", () => {
    expect(sanitizeGaMeasurementId("g-abc12345")).toBe("G-ABC12345");
    expect(sanitizeGaMeasurementId("")).toBe("");
    expect(() => sanitizeGaMeasurementId("javascript:alert(1)")).toThrow();
    expect(() => sanitizeGaMeasurementId("<script>")).toThrow();
    expect(() => sanitizeGaMeasurementId("UA-123456")).toThrow();

    expect(sanitizeMetaPixelId("123456789012345")).toBe("123456789012345");
    expect(sanitizeMetaPixelId("")).toBe("");
    expect(() => sanitizeMetaPixelId("12345")).toThrow();
    expect(() => sanitizeMetaPixelId("12345abcde67890")).toThrow();
  });

  it("builds safe appearance defaults, WCAG accent contrast, HTTPS backdrop URL, and SEO metadata", () => {
    const appearance = resolveThemeAppearance({ preset: "studio_paper", layout: "list" });
    expect(appearance).toEqual({
      bgMode: "solid",
      patternId: "dots",
      buttonShape: "rounded",
      buttonFill: "outline",
      cardStyle: "filled",
      fontPair: "jakarta",
      headerStyle: "classic",
      socialStyle: "themed",
      gradientStartHex: "#3D444B",
      gradientEndHex: "#000000",
      gradientAngle: 180,
      animatedStyle: "stripes",
      bgScrimPct: 35,
    });

    expect(resolveContrastForegroundHex("#001389")).toBe("#FFFFFF");
    expect(resolveContrastForegroundHex("#FFB703")).toBe("#111827");
    expect(resolveSurfaceContrastPalette(true).ink).toBe("#F8FAFC");
    expect(resolveSurfaceContrastPalette(false).ink).toBe("#141418");
    expect(sanitizeOptionalHexColor(" #2f45ff ")).toBe("#2F45FF");
    expect(sanitizeOptionalHexColor("not-a-hex")).toBeUndefined();

    expect(sanitizeBackgroundImageUrl("https://images.unsplash.com/photo-1")).toBe(
      "https://images.unsplash.com/photo-1"
    );
    expect(() => sanitizeBackgroundImageUrl("http://insecure.com/a.jpg")).toThrow();
    expect(() => sanitizeBackgroundImageUrl("javascript:alert(1)")).toThrow();

    const fallbackSeo = resolveStorefrontSeoMetadata({
      handle: "rahul",
      displayName: "Rahul Dev",
      bio: "",
      settings: {},
    });
    expect(fallbackSeo.title).toBe("Rahul Dev (@rahul)");
    expect(fallbackSeo.description).toContain("@rahul");

    const customSeo = resolveStorefrontSeoMetadata({
      handle: "rahul",
      displayName: "Rahul Dev",
      bio: "Old bio",
      settings: { metaTitle: "Custom Coaching Store", metaDescription: "Direct 1:1 sessions" },
    });
    expect(customSeo.title).toBe("Custom Coaching Store");
    expect(customSeo.description).toBe("Direct 1:1 sessions");
  });

  it("renders XML-safe scannable storefront QR SVG and rejects non-HTTP schemes", () => {
    const svg = renderStorefrontQrSvg("https://tapflow.bio/@creator", {
      accentHex: "#001389",
      label: `QR <Creator> & Co`,
    });
    expect(svg).toContain("<svg");
    expect(svg).toContain("#001389");
    expect(svg).toContain("QR &lt;Creator&gt; &amp; Co");

    expect(() => renderStorefrontQrSvg("javascript:alert(1)")).toThrow();
  });

  it("merges and normalizes store settings updates cleanly", () => {
    const merged = buildSanitizedStoreSettings(
      { metaTitle: "Initial", sensitiveWarning: false },
      {
        footerPosition: "pinned",
        sensitiveWarning: true,
        gaMeasurementId: "g-99887766",
        socialLinks: { instagram: "@creator", website: "example.com" },
      }
    );
    const normalized = normalizeStoreSettings(merged);
    expect(normalized.metaTitle).toBe("Initial");
    expect(normalized.footerPosition).toBe("pinned");
    expect(normalized.sensitiveWarning).toBe(true);
    expect(normalized.gaMeasurementId).toBe("G-99887766");
    expect(normalized.socialLinks.instagram).toBe("https://instagram.com/creator");
    expect(normalized.socialLinks.website).toBe("https://example.com/");
  });
});

describe("Storefront Studio v2 DB integration (PGlite)", () => {
  it("persists extended appearance, settings SEO/pixels/social links, enforces RBAC, and tracks funnel analytics", async () => {
    const db = await setupMemoryDb();

    await db.insert(user).values([
      { id: "u_owner", name: "Owner Creator", email: "owner@example.com", emailVerified: true },
      { id: "u_analyst", name: "Analyst Viewer", email: "analyst@example.com", emailVerified: true },
    ]);

    const created = await createStarterWorkspace(db, "u_owner", {
      handle: "v2studio",
      displayName: "V2 Studio",
      currencyDefault: "INR",
    });

    await db.insert(workspaceMembers).values({
      id: "wm_analyst",
      workspaceId: created.workspace.id,
      userId: "u_analyst",
      role: "analyst",
    });

    // Analyst cannot mutate theme or settings
    await expect(
      updateStorefrontTheme(db, "u_analyst", created.workspace.id, { bgMode: "gradient" })
    ).rejects.toThrow();
    await expect(
      updateStorefrontSettings(db, "u_analyst", created.workspace.id, {
        sensitiveWarning: true,
      })
    ).rejects.toThrow();

    // Owner updates extended appearance & preserves existing preset/layout
    const themed = await updateStorefrontTheme(db, "u_owner", created.workspace.id, {
      preset: "sandstone_warm",
      layout: "bento_pro",
      bgMode: "pattern",
      patternId: "sunset_mountains",
      buttonShape: "pill",
      buttonFill: "filled",
      cardStyle: "glass",
      fontPair: "serif",
      headerStyle: "banner",
      socialStyle: "original",
      accentHex: "#001389",
      bannerColorHex: "#1E293B",
      gradientStartHex: "#3D444B",
      gradientEndHex: "#000000",
      gradientAngle: 135,
      animatedStyle: "diamonds",
      animatedColorHex: "#001389",
    });
    expect(themed.workspace.themeConfigJson).toMatchObject({
      preset: "sandstone_warm",
      layout: "bento_pro",
      bgMode: "pattern",
      patternId: "sunset_mountains",
      buttonShape: "pill",
      buttonFill: "filled",
      cardStyle: "glass",
      fontPair: "serif",
      headerStyle: "banner",
      socialStyle: "original",
      accentHex: "#001389",
      bannerColorHex: "#1E293B",
      gradientAngle: 135,
      animatedStyle: "diamonds",
    });

    // Owner saves custom SEO, social links, 18+ warning & tracking IDs
    const savedSettings = await updateStorefrontSettings(db, "u_owner", created.workspace.id, {
      metaTitle: "Learn with V2 Studio",
      metaDescription: "Direct guides and coaching calls.",
      sensitiveWarning: true,
      footerPosition: "pinned",
      gaMeasurementId: "G-STUDIOV2",
      metaPixelId: "123456789012",
      socialLinks: { instagram: "@v2studio", whatsapp: "https://wa.me/919999999999" },
    });
    expect(savedSettings.storeSettingsJson.metaTitle).toBe("Learn with V2 Studio");

    // Seed published offer and verify public storefront projection returns safe settings
    await db.insert(products).values({
      id: "p_v2_test",
      workspaceId: created.workspace.id,
      slug: "starter-kit",
      kind: "digital",
      title: "Creator Starter Kit",
      description: "Actionable launch pack.",
      priceMinor: 49900,
      currency: "INR",
      status: "published",
      sortOrder: 0,
    });

    const publicStore = await getPublicStorefrontByHandle(db, "v2studio");
    expect(publicStore).not.toBeNull();
    expect(publicStore!.workspace.themeConfigJson.buttonShape).toBe("pill");
    expect(publicStore!.workspace.storeSettingsJson?.metaTitle).toBe("Learn with V2 Studio");
    expect(publicStore!.workspace.storeSettingsJson?.socialLinks?.instagram).toBe(
      "https://instagram.com/v2studio"
    );

    // Record first-party storefront telemetry and verify funnel analytics for analyst & owner
    await recordStorefrontEvent(db, {
      workspaceId: created.workspace.id,
      eventName: "storefront_view",
      sourceChannel: "instagram",
    });
    await recordStorefrontEvent(db, {
      workspaceId: created.workspace.id,
      eventName: "storefront_view",
      sourceChannel: "direct",
    });
    await recordStorefrontEvent(db, {
      workspaceId: created.workspace.id,
      eventName: "offer_click",
      productId: "p_v2_test",
    });

    // Cross-workspace productId rejected
    await expect(
      recordStorefrontEvent(db, {
        workspaceId: created.workspace.id,
        eventName: "offer_click",
        productId: "p_nonexistent",
      })
    ).rejects.toThrow();

    const rows = await db
      .select()
      .from(analyticsEvents)
      .where(eq(analyticsEvents.workspaceId, created.workspace.id));
    expect(rows.length).toBe(3);

    const analytics = await getStorefrontStudioAnalytics(db, "u_analyst", created.workspace.id, 30);
    expect(analytics.storefrontViews).toBe(2);
    expect(analytics.offerClicks).toBe(1);
    expect(analytics.ctrBps).toBe(5000);
    expect(analytics.topOffers[0]?.title).toBe("Creator Starter Kit");
    expect(analytics.topOffers[0]?.clicksCount).toBe(1);
    expect(analytics.topChannels.map((c) => c.channel)).toContain("instagram");
  });

  it("sanitizes profile picture URLs / raster uploads and persists avatarUrl on workspace", async () => {
    expect(sanitizeAvatarUrl("")).toBeNull();
    expect(sanitizeAvatarUrl("https://cdn.example.com/avatar.webp")).toBe(
      "https://cdn.example.com/avatar.webp"
    );
    expect(sanitizeAvatarUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(
      "data:image/png;base64,iVBORw0KGgo="
    );
    expect(() => sanitizeAvatarUrl("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => sanitizeAvatarUrl("javascript:alert(1)")).toThrow();
    expect(() => sanitizeAvatarUrl("http://insecure.example.com/pic.jpg")).toThrow();

    const db = await setupMemoryDb();
    await db.insert(user).values({
      id: "u_avatar",
      name: "Avatar Creator",
      email: "avatar@example.com",
      emailVerified: true,
    });

    const created = await createStarterWorkspace(db, "u_avatar", {
      handle: "avatarstudio",
      displayName: "Avatar Creator",
    });

    const updated = await updateStorefrontTheme(db, "u_avatar", created.workspace.id, {
      avatarUrl: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4",
    });
    expect(updated.workspace.avatarUrl).toBe("data:image/webp;base64,UklGRh4AAABXRUJQVlA4");

    const cleared = await updateStorefrontTheme(db, "u_avatar", created.workspace.id, {
      avatarUrl: null,
    });
    expect(cleared.workspace.avatarUrl).toBeNull();
  });
});
