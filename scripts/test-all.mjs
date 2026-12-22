import { pathToFileURL } from "node:url";
import { runSteps } from "./run-steps.mjs";

export const UNIT_TEST_STEPS = [
  ["Backend unit tests (pytest, coverage >= 80%)", "npm run test:api"],
  ["Frontend unit tests (Vitest, coverage >= 80%)", "npm run test:web"],
];

export const E2E_TEST_STEP = ["End-to-end tests (Playwright, Chrome)", "npm run test:e2e"];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(runSteps("Tests", [...UNIT_TEST_STEPS, E2E_TEST_STEP]) ? 0 : 1);
}
