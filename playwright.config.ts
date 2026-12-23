import { defineConfig } from "@playwright/test";
import { E2E_AUTH_PORT, KEYS_PATH, standInUrl } from "./e2e/auth-stand-in";

const API_PORT = 8765;
const WEB_PORT = 5765;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
const START_TIMEOUT_MS = 60_000;
const STOP_TIMEOUT_MS = 5_000;

const ports = {
  AUTOFLOW_PORT: String(API_PORT),
  AUTOFLOW_WEB_PORT: String(WEB_PORT),
  AUTOFLOW_STAND_IN_PORT: String(E2E_AUTH_PORT),
};
const server = {
  env: ports,
  reuseExistingServer: false,
  timeout: START_TIMEOUT_MS,
  gracefulShutdown: { signal: "SIGTERM" as const, timeout: STOP_TIMEOUT_MS },
};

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
    baseURL: WEB_URL,
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      ...server,
      command: "npm run stand-in:auth",
      url: `${standInUrl(E2E_AUTH_PORT)}${KEYS_PATH}`,
    },
    { ...server, command: "npm run stand-in:api", url: `${API_URL}/config.json` },
    { ...server, command: "npm run stand-in:web", url: WEB_URL },
  ],
});
