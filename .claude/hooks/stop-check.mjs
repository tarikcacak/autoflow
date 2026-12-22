// Claude Code Stop hook: runs `npm run check:quick` when the agent finishes a turn.
// On failure it blocks the stop once and sends the output back to the agent to fix.
// When the agent is already continuing because of this hook (stop_hook_active), it lets
// the agent stop, so it can never loop forever.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const MAX_OUTPUT_CHARS = 12000;

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
if (input.stop_hook_active) process.exit(0);

const { status, stdout, stderr, error } = spawnSync("npm run check:quick", {
  cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd(),
  shell: true,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
if (!error && status === 0) process.exit(0);

const output = `${stdout ?? ""}${stderr ?? ""}${error ? String(error) : ""}`;
const tail =
  output.length > MAX_OUTPUT_CHARS ? `…\n${output.slice(-MAX_OUTPUT_CHARS)}` : output;
console.log(
  JSON.stringify({
    decision: "block",
    reason: `npm run check:quick failed. Fix every failure, then finish.\n\n${tail}`,
  }),
);
