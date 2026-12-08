import { describe, it, expect, beforeEach } from "vitest";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user } from "@/db/auth-schema";
import { paymentRails, products } from "@/db/schema";
import { createWorkspaceForUser } from "@/modules/workspaces/rbac";
import { getPublicStorefrontByHandle } from "@/modules/storefront/queries";
import { resolveThemeVariables, THEME_PRESETS } from "@/modules/storefront/themes";

describe("Public Storefront Query & Theme Isolation", () => {
  describe("Public Storefront Handle Query", () => {
    let db: Awaited<ReturnType<typeof createDb>>;

    beforeEach(async () => {
      db = await createDb({ driver: "pglite", memory: true });
      await applyCoreSqlConstraints(db);
      await db.insert(user).values({ id: "u_1", name: "Creator", email: "c@example.com", emailVerified: true });
      const ws = await createWorkspaceForUser(db, { userId: "u_1", handle: "Ananya", displayName: "Ananya" });

      await db.insert(paymentRails).values({
        id: "pr_1",
        workspaceId: ws.id,
        railType: "razorpay_byo",
        label: "Primary Razorpay",
        publicConfigJson: { keyId: "rzp_test_public" },
        encryptedSecrets: "SECRET_SHOULD_NEVER_SERIALIZE",
        isDefault: true,
      });

      await db.insert(products).values([
        { id: "p_pub_2", workspaceId: ws.id, slug: "cohort-pass", kind: "course", title: "Cohort Pass", priceMinor: 199900, currency: "INR", status: "published", sortOrder: 2 },
        { id: "p_pub", workspaceId: ws.id, slug: "notion-kit", kind: "digital", title: "Notion Kit", priceMinor: 49900, currency: "INR", status: "published", sortOrder: 1 },
        { id: "p_draft", workspaceId: ws.id, slug: "secret-draft", kind: "digital", title: "Unpublished", priceMinor: 99900, currency: "INR", status: "draft", sortOrder: 3 },
        { id: "p_arch", workspaceId: ws.id, slug: "old-archived", kind: "digital", title: "Archived", priceMinor: 29900, currency: "INR", status: "archived", sortOrder: 4 },
      ]);
    }, 30_000);

    it("resolves handle case-insensitively, excludes non-published products, and never leaks payment secrets", async () => {
      const store = await getPublicStorefrontByHandle(db, "@ANANYA");
      expect(store).not.toBeNull();
      expect(store!.workspace.handle).toBe("ananya");
      expect(store!.products.map((p) => p.slug)).toEqual(["notion-kit", "cohort-pass"]);
      expect(JSON.stringify(store)).not.toContain("SECRET_SHOULD_NEVER_SERIALIZE");
      expect("ownerUserId" in store!.workspace).toBe(false);
      expect("taxProfileJson" in store!.workspace).toBe(false);
      expect("countryCode" in store!.workspace).toBe(false);

      expect(await getPublicStorefrontByHandle(db, "pricing")).toBeNull();
      expect(await getPublicStorefrontByHandle(db, "missing-handle")).toBeNull();
    });

    it("orders products deterministically by sortOrder, createdAt, then id on ties", async () => {
      const tieWs = await createWorkspaceForUser(db, {
        userId: "u_1",
        handle: "tiebreak",
        displayName: "Tiebreak",
      });

      const tEarly = new Date("2026-01-01T09:00:00.000Z");
      const tMid = new Date("2026-01-01T10:00:00.000Z");
      const tLate = new Date("2026-01-01T11:00:00.000Z");

      // Insert out of sorted order so physical row order differs from (sortOrder, createdAt, id)
      await db.insert(products).values([
        {
          id: "p_d",
          workspaceId: tieWs.id,
          slug: "offer-d",
          kind: "digital",
          title: "Offer D",
          priceMinor: 1000,
          currency: "INR",
          status: "published",
          sortOrder: 0,
          createdAt: tLate,
        },
        {
          id: "p_b",
          workspaceId: tieWs.id,
          slug: "offer-b",
          kind: "digital",
          title: "Offer B",
          priceMinor: 1000,
          currency: "INR",
          status: "published",
          sortOrder: 0,
          createdAt: tEarly,
        },
        {
          id: "p_c",
          workspaceId: tieWs.id,
          slug: "offer-c",
          kind: "digital",
          title: "Offer C",
          priceMinor: 1000,
          currency: "INR",
          status: "published",
          sortOrder: 0,
          createdAt: tMid,
        },
        {
          id: "p_a",
          workspaceId: tieWs.id,
          slug: "offer-a",
          kind: "digital",
          title: "Offer A",
          priceMinor: 1000,
          currency: "INR",
          status: "published",
          sortOrder: 0,
          createdAt: tEarly,
        },
      ]);

      const store = await getPublicStorefrontByHandle(db, "@tiebreak");
      expect(store?.products.map((p) => p.id)).toEqual(["p_a", "p_b", "p_c", "p_d"]);
    });
  });

  it("maps only whitelisted theme keys to safe OKLCH CSS variables", () => {
    const vars = resolveThemeVariables({ preset: "midnight_slate", layout: "bento_pro" });
    expect(vars["--store-bg"]).toContain("oklch");
    expect((vars as Record<string, string>)["background-image"]).toBeUndefined();

    const fallback = resolveThemeVariables({
      preset: "toString",
      layout: "list",
      ...({ "background-image": "url(https://evil.example)" } as Record<string, string>),
    });
    expect(fallback).toEqual(THEME_PRESETS.studio_paper);
    expect((fallback as Record<string, string>)["background-image"]).toBeUndefined();

    for (const preset of Object.values(THEME_PRESETS)) {
      for (const value of Object.values(preset)) {
        expect(value).toMatch(/^oklch\(/);
      }
    }
  });
});
