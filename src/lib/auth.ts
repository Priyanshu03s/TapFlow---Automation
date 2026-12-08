import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getInitializedDb, type TapFlowDb } from "@/db";
import * as authSchema from "@/db/auth-schema";
import { loadEnvConfig, type TapFlowEnv } from "@/lib/env";

/**
 * Builds a Better Auth instance bound to the given Drizzle database and runtime environment.
 */
export function createAuth(db: TapFlowDb, env: TapFlowEnv = loadEnvConfig()) {
  return betterAuth({
    appName: "TapFlow",
    baseURL: env.appUrl,
    secret: env.authSecret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authSchema.user,
        session: authSchema.session,
        account: authSchema.account,
        verification: authSchema.verification,
        rateLimit: authSchema.rateLimit,
      },
    }),
    emailAndPassword: { enabled: true },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      cookieCache: { enabled: true, strategy: "jwe", maxAge: 60 * 5 },
      additionalFields: {
        activeWorkspaceId: { type: "string", required: false, input: false },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-up/email": {
          window: 60,
          max: 10,
        },
      },
    },
    advanced: {
      useSecureCookies: env.useSecureCookies,
    },
    plugins: [nextCookies()],
  });
}

export type TapFlowAuth = ReturnType<typeof createAuth>;

let cachedAuthPromise: Promise<TapFlowAuth> | null = null;

/**
 * Returns the lazily initialized Better Auth singleton for Next.js handlers and server components.
 */
export async function getAuth(): Promise<TapFlowAuth> {
  if (!cachedAuthPromise) {
    cachedAuthPromise = (async () => {
      const env = loadEnvConfig();
      const db = await getInitializedDb();
      return createAuth(db, env);
    })().catch((error) => {
      cachedAuthPromise = null;
      throw error;
    });
  }
  return cachedAuthPromise;
}
