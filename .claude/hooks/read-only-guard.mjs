// Claude Code PreToolUse hook for the read-only subagents (reviewer, ui-check).
// - Denies every file-writing tool.
// - Allows a Bash command only if every part of it is an allow-listed read command:
//   no redirects to files, no command substitution, no git subcommand that changes state.
// - With --local-curl, also allows GET-only curl to 127.0.0.1 / localhost (ui-check).
// - Keeps Playwright screenshots inside .playwright-mcp/.
// An allowlist, so anything it doesn't recognise is denied. Best effort, not a sandbox.
import { readFileSync } from "node:fs";

const allowLocalCurl = process.argv.includes("--local-curl");

const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const READ_COMMANDS = new Set([
  "cat", "head", "tail", "wc", "ls", "grep", "rg", "sort", "uniq", "cut", "tr", "diff",
  "file", "stat", "pwd", "echo", "test", "jq", "basename", "dirname", "realpath", "tree",
  "nl", "column", "cd", "true", "printf",
]);
const GIT_READ = new Set([
  "diff", "log", "show", "status", "rev-parse", "merge-base", "ls-files", "blame", "grep",
  "cat-file", "shortlog", "describe", "rev-list", "name-rev", "ls-tree",
]);
const GIT_BRANCH_FLAGS = new Set(["--show-current", "-a", "-r", "-v", "-vv", "--list", "--all"]);
const FIND_WRITES = new Set(["-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"]);
const CURL_SENDS = /^(-d|--data.*|-F|--form.*|-T|--upload-file|-O|--remote-name.*|-K|--config|-X|--request)$/;
const LOCAL_URL = /^(https?:\/\/)?(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/;

// Splits a command into segments of words, honouring quotes. Returns an error string for
// constructs it won't allow (substitution, file redirects, background jobs).
function tokenize(cmd) {
  const segments = [[]];
  let word = "";
  let quote = null;
  const pushWord = () => {
    if (word) segments.at(-1).push(word);
    word = "";
  };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && (c === "`" || (c === "$" && cmd[i + 1] === "("))) {
        return { error: "command substitution is not allowed" };
      } else word += c;
      continue;
    }
    const step = readUnquoted(cmd, i);
    if (step.error) return step;
    if (step.quote) quote = step.quote;
    else if (step.split) {
      pushWord();
      segments.push([]);
    } else if (step.space) pushWord();
    else if (!step.skip) word += c;
    i += step.advance ?? 0;
  }
  if (quote) return { error: "unbalanced quotes" };
  pushWord();
  return { segments: segments.filter((s) => s.length) };
}

function readUnquoted(cmd, i) {
  const c = cmd[i];
  const rest = cmd.slice(i);
  if (c === "'" || c === '"') return { quote: c };
  if (c === "`" || rest.startsWith("$(") || rest.startsWith("<(")) {
    return { error: "command substitution is not allowed" };
  }
  if (c === ">") return readRedirect(cmd, i);
  if (/^[0-9]>/.test(rest)) return { skip: true };
  if (c === "&" && cmd[i + 1] !== "&" && cmd[i - 1] !== "&" && cmd[i - 1] !== ">") {
    return { error: "background jobs are not allowed" };
  }
  if ("|;&\n".includes(c)) return { split: true };
  if (/\s/.test(c)) return { space: true };
  return {};
}

// Only redirects that write nothing are allowed: >/dev/null, 2>&1 and the like.
function readRedirect(cmd, i) {
  const match = /^>{1,2}\s*(&[12]|\/dev\/null)(?=$|[\s|;&])/.exec(cmd.slice(i));
  return match ? { skip: true, advance: match[0].length - 1 } : { error: "redirecting output to a file is not allowed" };
}

function checkGit(args) {
  const opts = args.filter((a) => a.startsWith("-"));
  if (opts.some((a) => a === "-c" || a === "-C" || a.startsWith("--output") || a.startsWith("--exec-path"))) {
    return `git option ${opts.join(" ")} is not allowed here`;
  }
  const sub = args.find((a) => !a.startsWith("-"));
  if (sub === "branch") {
    const rest = args.slice(args.indexOf(sub) + 1);
    return rest.every((a) => GIT_BRANCH_FLAGS.has(a)) ? null : "git branch may only list branches";
  }
  if (sub === "stash" && args.at(-1) === "list") return null;
  return GIT_READ.has(sub) ? null : `git ${sub ?? ""} changes state or isn't on the read-only list`;
}

function checkCurl(args) {
  if (!allowLocalCurl) return "curl is not allowed for this agent";
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (CURL_SENDS.test(a)) return `curl ${a} is not allowed: GET requests only, nothing saved`;
    if ((a === "-o" || a === "--output") && args[i + 1] !== "/dev/null") return "curl may only write to /dev/null";
  }
  const urls = args.filter((a, i) => !a.startsWith("-") && !["-o", "--output", "-w", "--write-out", "-H"].includes(args[i - 1]));
  return urls.length && urls.every((u) => LOCAL_URL.test(u)) ? null : "curl may only call 127.0.0.1 or localhost";
}

function checkSegment([name, ...args]) {
  if (/^\w+=/.test(name)) return "setting environment variables is not allowed";
  if (name === "git") return checkGit(args);
  if (name === "curl") return checkCurl(args);
  if (name === "find") {
    const bad = args.find((a) => FIND_WRITES.has(a));
    return bad ? `find ${bad} is not allowed` : null;
  }
  if (name === "sort" && args.some((a) => a === "-o" || a.startsWith("--output"))) return "sort -o writes a file";
  return READ_COMMANDS.has(name) ? null : `${name} isn't on the read-only command list`;
}

function checkBash(cmd) {
  const { segments, error } = tokenize(cmd);
  if (error) return error;
  for (const segment of segments) {
    const problem = checkSegment(segment);
    if (problem) return problem;
  }
  return null;
}

function checkScreenshot(filename) {
  if (filename === undefined) return null;
  const name = String(filename);
  const inside = !name.startsWith("/") && !name.split(/[\\/]/).includes("..");
  return inside ? null : "screenshots must be saved inside .playwright-mcp/";
}

function blockReason({ tool_name: tool, tool_input: args = {} }) {
  if (WRITE_TOOLS.has(tool)) return "this agent is read-only and may not change files";
  if (tool === "Bash") return checkBash(String(args.command ?? ""));
  if (tool === "mcp__playwright__browser_take_screenshot") return checkScreenshot(args.filename);
  return null;
}

const reason = blockReason(JSON.parse(readFileSync(0, "utf8") || "{}"));
if (reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `Read-only guard: ${reason}. Report it instead of working around it.`,
      },
    }),
  );
}
