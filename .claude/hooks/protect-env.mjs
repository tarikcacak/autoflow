// Claude Code PreToolUse hook: blocks any edit to .env (and .env.*, except .env.example).
// File tools are checked by path. Bash commands are checked for writes that name a .env
// file (redirects, tee, sed -i, cp, mv, rm, …); this is a best-effort guard, not a sandbox.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const ENV_FILE = /^\.env(\..+)?$/;
const ENV_IN_TEXT = /(^|[\s"'=/<>|;&(])\.env(\.(?!example\b)[\w.-]+)?(?=$|[\s"'|;&)])/;
const BASH_WRITE =
  /(>|\btee\b|\bsed\b[^|;&]*\s-i|\bperl\b[^|;&]*\s-[a-z]*i|\b(cp|mv|rm|truncate|touch|ln|install|dd)\b)/;

function isEnvPath(path) {
  const name = basename(String(path ?? ""));
  return ENV_FILE.test(name) && name !== ".env.example";
}

function blockReason({ tool_name: tool, tool_input: args = {} }) {
  if (tool === "Bash") {
    const cmd = String(args.command ?? "");
    return ENV_IN_TEXT.test(cmd) && BASH_WRITE.test(cmd)
      ? "This command looks like it writes to .env. .env holds secrets and is edited only by the user."
      : null;
  }
  const path = args.file_path ?? args.notebook_path ?? args.path;
  return isEnvPath(path)
    ? `${basename(path)} holds secrets and is edited only by the user. Ask the user to change it.`
    : null;
}

const reason = blockReason(JSON.parse(readFileSync(0, "utf8") || "{}"));
if (reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
}
