# Improve the harness

Run this at Deploy, after the review fixes and before the merge.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Also search the added lines of `git diff main` for breaks of `docs/STANDARDS.md` that no check catches.
2. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead.
3. Remove anything out of date. Check what `docs/STATUS.md` says about the live services with read-only queries, and say what you couldn't check.
4. List each mistake seen only once under "Seen once" below, so that a later round can tell when it happens again. Remove it from the list once it has its correction.
5. Improve this file, so that the next round makes a better change. Keep this as the last step.

## Seen once

- A reviewer subagent was asked for by name, but `.claude/agents/` defines none.
