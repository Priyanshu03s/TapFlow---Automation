import { describe, it, expect, beforeEach, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, applyCoreSqlConstraints } from "@/db";
import { user, session, rateLimit } from "@/db/auth-schema";
import { workspaceMembers } from "@/db/schema";
import { loadEnvConfig } from "@/lib/env";
import { isReservedHandle, normalizeHandle } from "@/modules/workspaces/reserved-handles";
import {
  createWorkspaceForUser,
  requireWorkspaceRole,
  listWorkspacesForUser,
  type WorkspaceRole,
} from "@/modules/workspaces/rbac";
import { createAuth, getAuth } from "@/lib/auth";
import { authClient } from "@/lib/auth-client";
import { GET as authGetHandler, POST as authPostHandler } from "@/app/api/auth/[...all]/route";

describe("Workspace & Agency RBAC", () => {
  let db: Awaited<ReturnType<typeof createDb>>;

  beforeEach(async () => {
    db = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(db);
    await db.insert(user).values([
      { id: "u_owner", name: "Owner", email: "owner@example.com", emailVerified: true },
      { id: "u_agency", name: "Agency", email: "agency@example.com", emailVerified: true },
      { id: "u_editor", name: "Editor", email: "editor@example.com", emailVerified: true },
      { id: "u_analyst", name: "Analyst", email: "analyst@example.com", emailVerified: true },
      { id: "u_stranger", name: "Stranger", email: "stranger@example.com", emailVerified: true },
    ]);
  }, 30_000);

  it("blocks reserved and malformed handles cleanly", async () => {
    expect(normalizeHandle("  @Pricing ")).toBe("pricing");
    expect(isReservedHandle("@Pricing")).toBe(true);
    expect(isReservedHandle("llms.txt")).toBe(true);
    expect(isReservedHandle("a")).toBe(true);
    expect(isReservedHandle("-bad")).toBe(true);
    expect(isReservedHandle("studio-k")).toBe(false);

    await expect(
      createWorkspaceForUser(db, { userId: "u_owner", handle: "pricing", displayName: "Nope" })
    ).rejects.toThrow(/reserved/i);

    await expect(
      createWorkspaceForUser(db, { userId: "u_owner", handle: "   ", displayName: "Empty Handle" })
    ).rejects.toThrow(/invalid|reserved/i);
  });

  it("grants owner full control, enforces role hierarchy, and denies non-members", async () => {
    const ws = await createWorkspaceForUser(db, {
      userId: "u_owner",
      handle: "@Studio-K",
      displayName: "  Studio K  ",
    });

    expect(ws.id).toMatch(/^ws_[A-Za-z0-9_-]{16}$/);
    expect(ws.handle).toBe("studio-k");
    expect(ws.displayName).toBe("Studio K");

    await db.insert(workspaceMembers).values([
      {
        id: "wm_agency",
        workspaceId: ws.id,
        userId: "u_agency",
        role: "agency_admin",
        invitedBy: "u_owner",
      },
      {
        id: "wm_editor",
        workspaceId: ws.id,
        userId: "u_editor",
        role: "editor",
        invitedBy: "u_owner",
      },
      {
        id: "wm_analyst",
        workspaceId: ws.id,
        userId: "u_analyst",
        role: "analyst",
        invitedBy: "u_owner",
      },
    ]);

    const ownerCheck = await requireWorkspaceRole(db, "u_owner", ws.id, "owner");
    expect(ownerCheck.role).toBe("owner");

    const agencyCheck = await requireWorkspaceRole(db, "u_agency", ws.id, "editor");
    expect(agencyCheck.role).toBe("agency_admin");

    const editorCheck = await requireWorkspaceRole(db, "u_editor", ws.id, "analyst");
    expect(editorCheck.role).toBe("editor");

    await expect(requireWorkspaceRole(db, "u_analyst", ws.id, "editor")).rejects.toThrow(/forbidden/i);
    await expect(requireWorkspaceRole(db, "u_agency", ws.id, "owner")).rejects.toThrow(/forbidden/i);
    await expect(requireWorkspaceRole(db, "u_stranger", ws.id, "analyst")).rejects.toThrow(/forbidden/i);
    await expect(
      requireWorkspaceRole(db, "u_owner", ws.id, "superadmin" as WorkspaceRole)
    ).rejects.toThrow(/invalid/i);

    const clientList = await listWorkspacesForUser(db, "u_agency");
    expect(clientList).toEqual([
      {
        id: ws.id,
        handle: "studio-k",
        displayName: "Studio K",
        planTier: "free",
        role: "agency_admin",
      },
    ]);
  });
});

describe("Better Auth HttpOnly Cookies & DB Rate Limits", () => {
  const prevDataDir = process.env.PGLITE_DATA_DIR;

  beforeAll(() => {
    process.env.PGLITE_DATA_DIR = "memory://tapflow-auth-rbac-test";
  });

  afterAll(() => {
    if (prevDataDir === undefined) {
      delete process.env.PGLITE_DATA_DIR;
    } else {
      process.env.PGLITE_DATA_DIR = prevDataDir;
    }
  });

  it("exposes authClient hooks and responds ok from /api/auth/ok route handler", async () => {
    expect(typeof authClient.signIn.email).toBe("function");
    expect(typeof authClient.signUp.email).toBe("function");
    expect(typeof authClient.useSession).toBe("function");

    const auth = await getAuth();
    expect(auth).toBeDefined();

    const res = await authGetHandler(new Request("http://localhost:3000/api/auth/ok"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });
  }, 20_000);

  it("issues HttpOnly session cookies, persists activeWorkspaceId, and enforces DB-backed rate limits", async () => {
    const signUpRes = await authPostHandler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-forwarded-for": "198.51.100.10",
        },
        body: JSON.stringify({
          name: "Creator One",
          email: "creator1@example.com",
          password: "StrongPassword123!",
        }),
      })
    );
    expect(signUpRes.status).toBe(200);

    const setCookieHeader = signUpRes.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("SameSite=Lax");
    expect(setCookieHeader).not.toContain("Secure");

    const cookiePair = setCookieHeader
      .split(",")
      .map((part) => part.split(";")[0]?.trim())
      .filter(Boolean)
      .join("; ");

    const db = await createDb();
    const [createdSession] = await db
      .select({ id: session.id, activeWorkspaceId: session.activeWorkspaceId })
      .from(session)
      .limit(1);
    expect(createdSession).toBeDefined();

    await db
      .update(session)
      .set({ activeWorkspaceId: "ws_test123" })
      .where(eq(session.id, createdSession.id));

    const sessionRes = await authGetHandler(
      new Request("http://localhost:3000/api/auth/get-session?disableCookieCache=true", {
        headers: {
          cookie: cookiePair,
          "x-forwarded-for": "198.51.100.10",
        },
      })
    );
    expect(sessionRes.status).toBe(200);
    const sessionBody = await sessionRes.json();
    expect(sessionBody.user.email).toBe("creator1@example.com");
    expect(sessionBody.session.activeWorkspaceId).toBe("ws_test123");

    // Client must never be able to overwrite activeWorkspaceId via /api/auth/update-session.
    const updateSessionRes = await authPostHandler(
      new Request("http://localhost:3000/api/auth/update-session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          cookie: cookiePair,
          "x-forwarded-for": "198.51.100.10",
        },
        body: JSON.stringify({ activeWorkspaceId: "ws_foreign" }),
      })
    );
    expect(updateSessionRes.status).toBe(400);

    const [afterUpdateRow] = await db
      .select({ activeWorkspaceId: session.activeWorkspaceId })
      .from(session)
      .where(eq(session.id, createdSession.id));
    expect(afterUpdateRow?.activeWorkspaceId).toBe("ws_test123");

    const rlRows = await db
      .select({ key: rateLimit.key, count: rateLimit.count, lastRequest: rateLimit.lastRequest })
      .from(rateLimit);
    expect(rlRows.length).toBeGreaterThan(0);
    expect(typeof rlRows[0]?.lastRequest).toBe("number");

    // Better Auth special rule for /sign-in/* allows 3 attempts per 10s window; 4th triggers 429 from DB storage.
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const attempt = await authPostHandler(
        new Request("http://localhost:3000/api/auth/sign-in/email", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
            "x-forwarded-for": "198.51.100.99",
          },
          body: JSON.stringify({
            email: "creator1@example.com",
            password: "WrongPassword!",
          }),
        })
      );
      statuses.push(attempt.status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
  }, 20_000);

  it("gates Secure cookie prefix/attribute behind env.useSecureCookies", async () => {
    const prodMemDb = await createDb({ driver: "pglite", memory: true });
    await applyCoreSqlConstraints(prodMemDb);
    const prodEnv = loadEnvConfig({
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://tapflow.in",
      DB_DRIVER: "pglite",
      BETTER_AUTH_SECRET: "prod_secret_key_that_is_at_least_32_characters_long",
      APP_ENCRYPTION_KEY: "prod_encrypt_key_that_is_at_least_32_characters_long",
    });
    expect(prodEnv.useSecureCookies).toBe(true);

    const prodAuth = createAuth(prodMemDb, prodEnv);
    const res = await prodAuth.handler(
      new Request("https://tapflow.in/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://tapflow.in",
          "x-forwarded-for": "203.0.113.5",
        },
        body: JSON.stringify({
          name: "Prod User",
          email: "prod@example.com",
          password: "StrongPassword123!",
        }),
      })
    );
    expect(res.status).toBe(200);
    const cookieHeader = res.headers.get("set-cookie") ?? "";
    expect(cookieHeader).toContain("__Secure-");
    expect(cookieHeader).toContain("Secure");
    expect(cookieHeader).toContain("HttpOnly");
  }, 20_000);
});
