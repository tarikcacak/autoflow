import { spawnSync } from "node:child_process";

export function runSteps(title, steps) {
  const results = steps.map(([name, cmd]) => {
    console.log(`\n=== ${name} ===\n`);
    const { status, error } = spawnSync(cmd, { stdio: "inherit", shell: true });
    return { name, ok: !error && status === 0 };
  });
  console.log(`\n=== ${title} summary ===`);
  for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(
    failed
      ? `\n${failed} of ${results.length} steps failed.`
      : `\nAll ${results.length} steps passed.`,
  );
  return failed === 0;
}
