import { defineConfig, devices } from "@playwright/test";

const e2eDataDir = `.pglite/e2e-${Date.now()}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm start",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DB_DRIVER: "pglite",
      PGLITE_DATA_DIR: e2eDataDir,
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ?? "tapflow_e2e_test_secret_at_least_32_chars",
      APP_ENCRYPTION_KEY:
        process.env.APP_ENCRYPTION_KEY ?? "tapflow_e2e_encrypt_key_at_least_32_chars",
    },
  },
});
