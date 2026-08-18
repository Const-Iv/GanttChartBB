import { defineConfig, devices } from "@playwright/test";

const qaMode = process.env.QA_E2E_MODE ?? null;
const qaBaseUrl = process.env.QA_BASE_URL?.trim();
const resolvedBaseUrl = qaBaseUrl && qaBaseUrl.length > 0 ? qaBaseUrl : "http://127.0.0.1:3000";
const skipWebServer = process.env.QA_SKIP_WEBSERVER === "1";
const isolatedLocalQaRun = Boolean(qaMode) && qaMode !== "prod";
const webServerUrl = new URL("/gant/", resolvedBaseUrl).toString();
const webServerStartupTimeout = process.env.QA_E2E_FRONTEND_MODE === "production"
  ? 360_000
  : 180_000;
const webServerEnv = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
);
if (process.env.QA_E2E_DB_PATH) {
  webServerEnv.DB_PATH = process.env.QA_E2E_DB_PATH;
}

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["line"], ["html", { open: "never" }]] : [["line"]],
  use: {
    baseURL: resolvedBaseUrl,
    trace: "on-first-retry",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  outputDir: "tmp/playwright-results",
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: skipWebServer
    ? undefined
    : {
        command: "node scripts/qa-dev-server.mjs",
        env: webServerEnv,
        url: webServerUrl,
        timeout: webServerStartupTimeout,
        reuseExistingServer: isolatedLocalQaRun ? false : !process.env.CI,
        stdout: "pipe",
        stderr: "pipe",
      },
});
