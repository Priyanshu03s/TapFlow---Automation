import { describe, it, expect, beforeEach } from "vitest";
import { eq, sql } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createDb, applyCoreSqlConstraints, getInitializedDb } from "@/db";
import { user, session, account, verification, rateLimit } from "@/db/auth-schema";
import {
  workspaces,
  products,
  bookings,
  orders,
  verifiedReviews,
  analyticsEvents,
  automationFlows,
  automationRuns,
} from "@/db/schema";

describe("Database constraints (Section 1 invariants)", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values({
      id: "user_1",
      name: "Priyanshu",
      email: "creator@example.com",
      emailVerified: true,
    });
  }, 15_000);

  it("enforces case-insensitive unique LOWER(handle) on workspaces", async () => {
    await db.insert(workspaces).values({
      id: "ws_1",
      ownerUserId: "user_1",
      handle: "Priyanshu",
      displayName: "Priyanshu Studio",
    });

    await expect(
      db.insert(workspaces).values({
        id: "ws_2",
        ownerUserId: "user_1",
        handle: "priyanshu",
        displayName: "Duplicate Handle",
      })
    ).rejects.toThrow();
  });

  it("prevents concurrent double-booking for the same workspace slot while active", async () => {
    await db.insert(workspaces).values({
      id: "ws_1",
      ownerUserId: "user_1",
      handle: "coach",
      displayName: "Coach",
    });
    await db.insert(products).values({
      id: "prod_1",
      workspaceId: "ws_1",
      slug: "call-1on1",
      kind: "booking_1on1",
      title: "30m Audit",
      priceMinor: 149900,
      currency: "INR",
      status: "published",
    });

    const startsAt = new Date("2026-12-15T10:00:00Z");
    const endsAt = new Date("2026-12-15T10:30:00Z");

    await db.insert(bookings).values({
      id: "bk_1",
      workspaceId: "ws_1",
      productId: "prod_1",
      buyerEmail: "buyer1@example.com",
      startsAt,
      endsAt,
      status: "confirmed",
    });

    await expect(
      db.insert(bookings).values({
        id: "bk_2",
        workspaceId: "ws_1",
        productId: "prod_1",
        buyerEmail: "buyer2@example.com",
        startsAt,
        endsAt,
        status: "confirmed",
      })
    ).rejects.toThrow();
  });

  it("allows re-booking a slot after prior booking is cancelled (partial active lock)", async () => {
    await db.insert(workspaces).values({
      id: "ws_1",
      ownerUserId: "user_1",
      handle: "mentor",
      displayName: "Mentor",
    });
    await db.insert(products).values({
      id: "prod_1",
      workspaceId: "ws_1",
      slug: "call-1on1",
      kind: "booking_1on1",
      title: "30m Audit",
      priceMinor: 149900,
      currency: "INR",
      status: "published",
    });

    const startsAt = new Date("2026-12-16T10:00:00Z");
    const endsAt = new Date("2026-12-16T10:30:00Z");

    await db.insert(bookings).values({
      id: "bk_cancelled",
      workspaceId: "ws_1",
      productId: "prod_1",
      buyerEmail: "buyer1@example.com",
      startsAt,
      endsAt,
      status: "cancelled",
    });

    await expect(
      db.insert(bookings).values({
        id: "bk_new",
        workspaceId: "ws_1",
        productId: "prod_1",
        buyerEmail: "buyer2@example.com",
        startsAt,
        endsAt,
        status: "pending_payment",
      })
    ).resolves.toBeDefined();

    await db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, "bk_new"));
    const [updated] = await db
      .select({ id: bookings.id, status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, "bk_new"));
    expect(updated).toEqual({ id: "bk_new", status: "cancelled" });

    await expect(
      db.insert(bookings).values({
        id: "bk_rebooked",
        workspaceId: "ws_1",
        productId: "prod_1",
        buyerEmail: "buyer3@example.com",
        startsAt,
        endsAt,
        status: "confirmed",
      })
    ).resolves.toBeDefined();
  });

  it("enforces automation_runs deduplication and workspace product slug uniqueness", async () => {
    await db.insert(workspaces).values([
      { id: "ws_1", ownerUserId: "user_1", handle: "studio1", displayName: "Studio 1" },
      { id: "ws_2", ownerUserId: "user_1", handle: "studio2", displayName: "Studio 2" },
    ]);

    await db.insert(products).values([
      { id: "p_1", workspaceId: "ws_1", slug: "starter-kit", kind: "digital", title: "Kit 1", priceMinor: 9900 },
      { id: "p_2", workspaceId: "ws_2", slug: "starter-kit", kind: "digital", title: "Kit 2", priceMinor: 9900 },
    ]);

    await expect(
      db.insert(products).values({
        id: "p_dup",
        workspaceId: "ws_1",
        slug: "starter-kit",
        kind: "digital",
        title: "Dup Kit",
        priceMinor: 9900,
      })
    ).rejects.toThrow();

    await db.insert(automationFlows).values({
      id: "flow_1",
      workspaceId: "ws_1",
      name: "Price DM",
      channelScope: "instagram",
      triggerType: "comment_keyword",
    });

    await db.insert(automationRuns).values({
      id: "run_1",
      flowId: "flow_1",
      workspaceId: "ws_1",
      channel: "instagram",
      externalMessageId: "msg_123",
      contactRef: "ig_user_9",
      status: "completed",
    });

    await expect(
      db.insert(automationRuns).values({
        id: "run_2",
        flowId: "flow_1",
        workspaceId: "ws_1",
        channel: "instagram",
        externalMessageId: "msg_123",
        contactRef: "ig_user_9",
        status: "completed",
      })
    ).rejects.toThrow();
  });

  it("applies constraints idempotently and supports Better Auth 1.7 Drizzle adapter + 64-bit rateLimit timestamps", async () => {
    await expect(applyCoreSqlConstraints(db)).resolves.toBeUndefined();

    await db.insert(rateLimit).values({
      id: "rl_1",
      key: "ip:127.0.0.1",
      count: 1,
      lastRequest: Date.now(),
    });

    const auth = betterAuth({
      secret: "tapflow_test_secret_at_least_32_bytes_long",
      baseURL: "http://localhost:3000",
      database: drizzleAdapter(db, {
        provider: "pg",
        schema: { user, session, account, verification, rateLimit },
      }),
      session: {
        additionalFields: {
          activeWorkspaceId: { type: "string", required: false },
        },
      },
      rateLimit: { storage: "database" },
    });

    const ctx = await auth.$context;
    const foundUser = await ctx.adapter.findOne<{ id: string; email: string }>({
      model: "user",
      where: [{ field: "id", value: "user_1" }],
    });
    expect(foundUser?.email).toBe("creator@example.com");
  });

  it("throws when neon driver is requested without a connection string", async () => {
    await expect(createDb({ driver: "neon" })).rejects.toThrow(/DATABASE_URL/);
  });

  it("creates secondary indexes on workspace_members(user_id) and automation_flows(workspace_id, status)", async () => {
    const result = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE tablename IN ('workspace_members', 'automation_flows')`
    );
    const indexNames = result.rows.map((r) => r.indexname);
    expect(indexNames).toContain("workspace_members_user_idx");
    expect(indexNames).toContain("automation_flows_ws_status_idx");
  });

  it("deduplicates concurrent cold-start getInitializedDb() calls per dataDir", async () => {
    const prevDir = process.env.PGLITE_DATA_DIR;
    process.env.PGLITE_DATA_DIR = `memory://tapflow-cold-start-${Date.now()}`;
    try {
      const [db1, db2, db3] = await Promise.all([
        getInitializedDb(),
        getInitializedDb(),
        getInitializedDb(),
      ]);
      expect(db1).toBeDefined();
      expect(db2).toBeDefined();
      expect(db3).toBeDefined();

      const globalState = globalThis as typeof globalThis & {
        __tapflowInitPromises?: Map<string, Promise<void>>;
      };
      expect(globalState.__tapflowInitPromises?.has(process.env.PGLITE_DATA_DIR)).toBe(true);
    } finally {
      if (prevDir === undefined) {
        delete process.env.PGLITE_DATA_DIR;
      } else {
        process.env.PGLITE_DATA_DIR = prevDir;
      }
    }
  }, 20_000);

  it("upgrades legacy Milestone 1 tables additively without losing existing data and creates Milestone 2 tables/indexes", async () => {
    const legacyDb = await createDb({ driver: "pglite", memory: true });

    // Simulate a Milestone 1 PGlite database prior to Milestone 2 columns/tables
    await legacyDb.execute(sql`CREATE TABLE ba_user (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false, image text, created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`);
    await legacyDb.execute(sql`CREATE TABLE workspaces (id text PRIMARY KEY, owner_user_id text NOT NULL REFERENCES ba_user(id) ON DELETE CASCADE, handle text NOT NULL, display_name text NOT NULL, bio text NOT NULL DEFAULT '', avatar_url text, theme_config_json jsonb NOT NULL DEFAULT '{"preset":"studio_paper","layout":"list"}'::jsonb, currency_default text NOT NULL DEFAULT 'INR', country_code text NOT NULL DEFAULT 'IN', tax_profile_json jsonb, plan_tier text NOT NULL DEFAULT 'free', created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now())`);
    await legacyDb.execute(sql`CREATE TABLE products (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug text NOT NULL, kind text NOT NULL, title text NOT NULL, description text NOT NULL DEFAULT '', price_minor integer NOT NULL DEFAULT 0, compare_at_minor integer, currency text NOT NULL DEFAULT 'INR', geo_ppp_usd_minor integer, pwyw_min_minor integer, tax_rate_bps integer NOT NULL DEFAULT 0, fulfillment_json jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'draft', sort_order integer NOT NULL DEFAULT 0, created_at timestamp NOT NULL DEFAULT now())`);
    await legacyDb.execute(sql`CREATE TABLE orders (id text PRIMARY KEY, workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, product_id text NOT NULL REFERENCES products(id), buyer_email text NOT NULL, buyer_phone text, buyer_user_id text, rail_type text NOT NULL, gross_minor integer NOT NULL, tax_minor integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'INR', status text NOT NULL DEFAULT 'pending', gateway_ref text, invoice_number text, attribution_id text, created_at timestamp NOT NULL DEFAULT now())`);

    await legacyDb.execute(sql`INSERT INTO ba_user (id, name, email) VALUES ('u_legacy', 'Legacy', 'legacy@example.com')`);
    await legacyDb.execute(sql`INSERT INTO workspaces (id, owner_user_id, handle, display_name) VALUES ('ws_legacy', 'u_legacy', 'legacy', 'Legacy Studio')`);
    await legacyDb.execute(sql`INSERT INTO products (id, workspace_id, slug, kind, title, price_minor, status) VALUES ('prod_legacy', 'ws_legacy', 'guide', 'digital', 'Legacy Guide', 49900, 'published')`);
    await legacyDb.execute(sql`INSERT INTO orders (id, workspace_id, product_id, buyer_email, rail_type, gross_minor, status) VALUES ('ord_legacy', 'ws_legacy', 'prod_legacy', 'buyer@example.com', 'upi_direct', 49900, 'paid')`);

    await applyCoreSqlConstraints(legacyDb);

    // Existing row survived and now accepts Milestone 2 columns
    const [upgradedProduct] = await legacyDb
      .select({
        id: products.id,
        title: products.title,
        bumpDiscountBps: products.bumpDiscountBps,
        splitRulesJson: products.splitRulesJson,
      })
      .from(products)
      .where(eq(products.id, "prod_legacy"));
    expect(upgradedProduct).toEqual({
      id: "prod_legacy",
      title: "Legacy Guide",
      bumpDiscountBps: 0,
      splitRulesJson: [],
    });

    await legacyDb
      .update(orders)
      .set({
        bumpMinor: 10000,
        utrReference: "431987654321",
        buyerStateCode: "MH",
        taxBreakdownJson: {
          taxableMinor: 42288,
          cgstMinor: 3806,
          sgstMinor: 3806,
          igstMinor: 0,
          taxRateBps: 1800,
        },
        shareCode: "share_legacy_1",
        shareCount: 2,
      })
      .where(eq(orders.id, "ord_legacy"));

    await expect(
      legacyDb.insert(orders).values({
        id: "ord_dup_share",
        workspaceId: "ws_legacy",
        productId: "prod_legacy",
        buyerEmail: "buyer2@example.com",
        railType: "sandbox_test",
        grossMinor: 49900,
        shareCode: "share_legacy_1",
      })
    ).rejects.toThrow();

    await legacyDb.insert(verifiedReviews).values({
      id: "rev_1",
      workspaceId: "ws_legacy",
      productId: "prod_legacy",
      orderId: "ord_legacy",
      buyerEmail: "buyer@example.com",
      rating: 5,
      quote: "Super clear guide!",
    });

    await expect(
      legacyDb.insert(verifiedReviews).values({
        id: "rev_dup",
        workspaceId: "ws_legacy",
        productId: "prod_legacy",
        orderId: "ord_legacy",
        buyerEmail: "buyer@example.com",
        rating: 4,
        quote: "Duplicate review",
      })
    ).rejects.toThrow();

    await legacyDb.insert(analyticsEvents).values({
      id: "evt_1",
      workspaceId: "ws_legacy",
      eventName: "checkout_payment_completed",
      productId: "prod_legacy",
      orderId: "ord_legacy",
      metaJson: { grossMinor: 49900 },
    });

    const idxRes = await legacyDb.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE tablename IN ('orders', 'verified_reviews', 'analytics_events')`
    );
    const idxNames = idxRes.rows.map((r) => r.indexname);
    expect(idxNames).toContain("orders_share_code_idx");
    expect(idxNames).toContain("verified_reviews_ws_status_idx");
    expect(idxNames).toContain("analytics_events_ws_name_created_idx");
  }, 20_000);
});
