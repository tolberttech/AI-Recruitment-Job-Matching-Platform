import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Runs against a production build (`npm run build` first) with its own database.
const DB = process.env.E2E_DATABASE_URL || "postgresql://app:app@localhost:5432/ata_e2e";
if (!/e2e/.test(new URL(DB).pathname)) throw new Error("Refusing to run: the e2e database name must contain 'e2e' because it is wiped");
export const ADMIN = { email: "admin@e2e.test", password: "Admin-e2e-pass-1" };
const executablePath = process.env.CHROMIUM_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
const port = 3100;

export default defineConfig({
  testDir: "tests/e2e", workers: 3, fullyParallel: false, retries: 0, timeout: 60_000, expect: { timeout: 10_000 }, reporter: "list",
  use: { baseURL: `http://localhost:${port}`, launchOptions: { executablePath }, screenshot: "only-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: `npx tsx tests/e2e/prepare.mts && npx next start -p ${port}`, url: `http://localhost:${port}/api/health`, timeout: 90_000, reuseExistingServer: false,
    env: { DATABASE_URL: DB, DIRECT_DATABASE_URL: "", APP_URL: `http://localhost:${port}`, BETTER_AUTH_SECRET: "e2e-only-secret-e2e-only-secret-1234", CRON_SECRET: "e2e-cron", ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, AUTH_IP_LIMIT: "1000", AI_PROVIDER: "none", EMBEDDING_PROVIDER: "local", STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: "./test-results/storage", SMTP_URL: "", MOBILE_MONEY_INSTRUCTIONS: "Send the exact amount to 0000 (test only)." },
  },
});
