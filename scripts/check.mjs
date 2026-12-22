import { runSteps } from "./run-steps.mjs";
import { E2E_TEST_STEP, UNIT_TEST_STEPS } from "./test-all.mjs";

const quick = process.argv.includes("--quick");

const STATIC_STEPS = [
  ["Prettier (frontend)", "npm run lint:format"],
  ["ESLint (frontend)", "npm run lint:web"],
  ["TypeScript (tsc, frontend)", "npm run typecheck:web"],
  ["ruff format (backend)", "uv run ruff format --check"],
  ["ruff check (backend)", "uv run ruff check"],
  ["ty (backend)", "uv run ty check"],
  ["gitleaks (repo and history)", "npm run secrets"],
];

const testSteps = quick ? UNIT_TEST_STEPS : [...UNIT_TEST_STEPS, E2E_TEST_STEP];

process.exit(runSteps(quick ? "Quick check" : "Check", [...STATIC_STEPS, ...testSteps]) ? 0 : 1);
