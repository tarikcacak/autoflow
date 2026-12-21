// npm test: run every suite, even after one fails, then exit non-zero if any failed.
import { spawnSync } from "node:child_process";

const suites = [
  ["Backend unit tests (pytest)", "npm run test:api"],
  ["Frontend unit tests (Vitest)", "npm run test:web"],
  ["End-to-end tests (Playwright, Chrome)", "npm run test:e2e"],
];

const results = suites.map(([name, cmd]) => {
  console.log(`\n=== ${name} ===\n`);
  const { status, error } = spawnSync(cmd, { stdio: "inherit", shell: true });
  return { name, ok: !error && status === 0 };
});

console.log("\n=== Summary ===");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${results.length} suites failed.` : `\nAll ${results.length} suites passed.`);
process.exit(failed ? 1 : 0);
