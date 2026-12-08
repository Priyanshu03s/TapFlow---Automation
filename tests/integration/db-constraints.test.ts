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
  });
});
