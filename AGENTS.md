# AutoFlow

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/intent.md`: what we're building
- `docs/TECH_STACK.md`: the stack
- `docs/BRAND.md`: the look, for UI work
- `docs/STATUS.md`: what's done so far

## Testing

Run `npm test` from the repo root before you call any piece of work finished, and fix every failure.

- It runs all three suites, even when an earlier one fails: backend unit tests (pytest, `backend/tests/`), frontend unit tests (Vitest, `frontend/src/**/*.test.ts(x)`) and end-to-end tests (Playwright with Google Chrome, `e2e/`).
- It prints a PASS/FAIL summary per suite and exits non-zero if any test fails.
- It needs nothing else running. The end-to-end tests start their own servers on a temporary data folder, and no test touches `data/`.
- To run one suite: `npm run test:api`, `npm run test:web` or `npm run test:e2e`.
- New behaviour gets a test in the matching suite. Don't skip, delete or weaken a test to make it pass.

Update `docs/STATUS.md` when you finish a piece of work
