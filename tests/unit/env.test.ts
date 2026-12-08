import { describe, it, expect } from "vitest";
import { loadEnvConfig } from "@/lib/env";

describe("loadEnvConfig", () => {
  it("defaults safely to offline pglite in development when DATABASE_URL is absent", () => {
    const cfg = loadEnvConfig({ NODE_ENV: "development" });
    expect(cfg.dbDriver).toBe("pglite");
    expect(cfg.useSecureCookies).toBe(false);
    expect(cfg.pgliteDataDir).toBe(".pglite/tapflow");
  });

  it("enables secure cookies and requires non-empty DATABASE_URL + DIRECT_URL when dbDriver is neon in production", () => {
    expect(() =>
      loadEnvConfig({ NODE_ENV: "production", DB_DRIVER: "neon" })
    ).toThrow(/DATABASE_URL/);

    const prod = loadEnvConfig({
      NODE_ENV: "production",
      DB_DRIVER: "neon",
      DATABASE_URL: "postgresql://user:pass@ep-cool-pooler.neon.tech/tapflow",
      DIRECT_URL: "postgresql://user:pass@ep-cool.neon.tech/tapflow",
      BETTER_AUTH_SECRET: "a".repeat(32),
      APP_ENCRYPTION_KEY: "b".repeat(32),
      NEXT_PUBLIC_APP_URL: "https://tapflow.bio",
    });
    expect(prod.dbDriver).toBe("neon");
    expect(prod.useSecureCookies).toBe(true);
  });
});
