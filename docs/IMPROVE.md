# Improve the harness

Run this at Deploy, after the review fixes and before the merge.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Also search the added lines of `git diff main` for breaks of `docs/STANDARDS.md` that no check catches. Compare each finding with the earlier reviews in `docs/STATUS.md` by its kind, not its wording: an oversized number and a NUL character were the same mistake.
2. For a mistake that has happened twice, add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead.
3. Remove anything out of date. Check what `docs/STATUS.md` says about the live services with read-only queries that return only counts and settings, never people's details. Put the date beside each result, and say what you couldn't check.
4. List each mistake seen only once under "Seen once" below, with the change it happened on, so that a later round can tell when it happens again. Remove it from the list once it has its correction.
5. Improve this file, so that the next round makes a better change. Keep this as the last step.

## Seen once

- `copilot`: new code passed on an argument combination that an existing function handles wrongly (`order` without `sort` in `list_cars`), and the tests covered only the combination that works.
- `copilot`: an uncaught database error wrote what a person searched for to the logs.
- `copilot`: the plan said a request is cancelled, but only the browser's side was.
- `copilot`: the secret scan ran at the same time as the end-to-end tests and reported the made-up tokens in their temporary traces. Run it before or after them, as `npm run check` does.
