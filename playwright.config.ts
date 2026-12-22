import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// The tests start their own servers on a fresh, temporary data folder, so they never touch data/.
const API_PORT = 8765;
const WEB_PORT = 5765;
const dataDir = process.env.AUTOFLOW_E2E_DATA ?? mkdtempSync(join(tmpdir(), "autoflow-e2e-"));
process.env.AUTOFLOW_E2E_DATA = dataDir; // workers reuse the same folder

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  // CI also writes an HTML report, which the workflow uploads when the run fails.
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "uv run --directory backend python -m app.main",
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { AUTOFLOW_DATA_DIR: dataDir, AUTOFLOW_PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "npm run dev -w frontend -- --bypass-lock",
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: { AUTOFLOW_PORT: String(API_PORT), AUTOFLOW_WEB_PORT: String(WEB_PORT) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
