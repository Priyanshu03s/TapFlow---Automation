import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DB_DRIVER: z.enum(["pglite", "neon"]).default("pglite"),
  PGLITE_DATA_DIR: z.string().default(".pglite/tapflow"),
  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),
  BETTER_AUTH_SECRET: z.string().optional(),
  BETTER_AUTH_URL: z.string().optional(),
  APP_ENCRYPTION_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  RESEND_FROM_EMAIL: z.string().default("TapFlow <onboarding@resend.dev>"),
  UPLOAD_DIR: z.string().default(".uploads/tapflow"),
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  INSTAGRAM_APP_ID: z.string().optional(),
  INSTAGRAM_APP_SECRET: z.string().optional(),
});

export interface TapFlowEnv {
  nodeEnv: "development" | "test" | "production";
  appUrl: string;
  dbDriver: "pglite" | "neon";
  pgliteDataDir: string;
  databaseUrl?: string;
  directUrl?: string;
  authSecret: string;
  encryptionKey: string;
  useSecureCookies: boolean;
  resendApiKey?: string;
  resendFromEmail: string;
  uploadDir: string;
  metaAppId?: string;
  metaAppSecret?: string;
  instagramAppId?: string;
  instagramAppSecret?: string;
}

/**
 * Loads and validates TapFlow runtime configuration from environment variables.
 * Defaults to local PGlite in development/test and enforces Neon + secret invariants in production.
 */
export function loadEnvConfig(raw: Record<string, string | undefined> = process.env): TapFlowEnv {
  const parsed = EnvSchema.parse(raw);
  if (parsed.DB_DRIVER === "neon") {
    if (!parsed.DATABASE_URL?.trim()) {
      throw new Error("DATABASE_URL is required when DB_DRIVER=neon");
    }
    if (!parsed.DIRECT_URL?.trim()) {
      throw new Error("DIRECT_URL is required when DB_DRIVER=neon for migrations");
    }
  }
  const authSecret =
    parsed.BETTER_AUTH_SECRET?.trim() ||
    (parsed.NODE_ENV !== "production" ? "tapflow_dev_only_secret_at_least_32_bytes_long" : "");
  const encryptionKey =
    parsed.APP_ENCRYPTION_KEY?.trim() ||
    (parsed.NODE_ENV !== "production" ? "tapflow_dev_encryption_key_32bytes" : "");

  if (parsed.NODE_ENV === "production" && authSecret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET (>=32 chars) is required in production");
  }
  if (parsed.NODE_ENV === "production" && encryptionKey.length < 32) {
    throw new Error("APP_ENCRYPTION_KEY (>=32 chars) is required in production");
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    appUrl: parsed.NEXT_PUBLIC_APP_URL,
    dbDriver: parsed.DB_DRIVER,
    pgliteDataDir: parsed.PGLITE_DATA_DIR,
    databaseUrl: parsed.DATABASE_URL?.trim() || undefined,
    directUrl: parsed.DIRECT_URL?.trim() || undefined,
    authSecret,
    encryptionKey,
    useSecureCookies: parsed.NODE_ENV === "production" && parsed.NEXT_PUBLIC_APP_URL.startsWith("https://"),
    resendApiKey: parsed.RESEND_API_KEY?.trim() || undefined,
    resendFromEmail: parsed.RESEND_FROM_EMAIL.trim() || "TapFlow <onboarding@resend.dev>",
    uploadDir: parsed.UPLOAD_DIR.trim() || ".uploads/tapflow",
    metaAppId: parsed.META_APP_ID?.trim() || undefined,
    metaAppSecret: parsed.META_APP_SECRET?.trim() || undefined,
    instagramAppId: parsed.INSTAGRAM_APP_ID?.trim() || undefined,
    instagramAppSecret: parsed.INSTAGRAM_APP_SECRET?.trim() || undefined,
  };
}
