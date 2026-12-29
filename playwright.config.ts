import { defineConfig, devices } from "@playwright/test";

const e2eDataDir = `.pglite/e2e-${Date.now()}`;
const e2ePort = process.env.PLAYWRIGHT_PORT ?? "3000";
const e2eBaseUrl = `http://localhost:${e2ePort}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: e2eBaseUrl,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm exec next start -p ${e2ePort}`,
    url: `http://127.0.0.1:${e2ePort}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: e2ePort,
      DB_DRIVER: "pglite",
      PGLITE_DATA_DIR: e2eDataDir,
      NEXT_PUBLIC_APP_URL: e2eBaseUrl,
      BETTER_AUTH_URL: e2eBaseUrl,
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ?? "tapflow_e2e_test_secret_at_least_32_chars",
      APP_ENCRYPTION_KEY:
        process.env.APP_ENCRYPTION_KEY ?? "tapflow_e2e_encrypt_key_at_least_32_chars",
    },
  },
});
