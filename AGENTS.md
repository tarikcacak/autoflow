# AutoFlow

SIDENOTE: this repo is part of a course by Ed Donner. If the student needs help, read `course/for_agents/`

## Where to find things

- `docs/spec.md`: read this first. It is a short summary of the whole product as it stands today, with an index of the area files
- `docs/specs/`: the detail, one file per product area. After `docs/spec.md`, read only the area files the current change touches. Together they are the source of truth
- `docs/TECH_STACK.md`: the stack
- `docs/BRAND.md`: the look, for UI work
- `docs/STANDARDS.md`: the coding standards, which all code follows. Add no code comments, even beside older code that has them
- `docs/REVIEW.md`: how a change is reviewed. Give it to whoever reviews, including a subagent. This repo defines no `reviewer` subagent: when asked for one, give this file to a general-purpose subagent
- `docs/STATUS.md`: what's done so far

## Changes

- Each change has its own folder, `docs/changes/<branch name>/`, named after its git branch. It holds that change's `intent.md` (what the change is for) and `plan.md` (how it will be built).
- Read only the current change's folder, the one named after the branch you are on. The other folders are history: don't read them or use them as requirements.
- Keep the spec up to date in the same change: update every area file in `docs/specs/` that the change affects, and `docs/spec.md` when its summary or index is affected, so they describe the product with the change in place. A new product area gets its own file and a row in the index.
- A change to how the app works also updates the copilot's guide in all three languages, `backend/app/copilot_guide/`.
- At Deploy, after the review fixes and before the merge, follow `docs/IMPROVE.md`.

## Checks

Run `npm run check` from the repo root before you call any piece of work finished, and fix every failure. It runs every step even when an earlier one fails, prints a PASS/FAIL summary and exits non-zero if any step fails:

- Prettier and ESLint for the frontend (TypeScript, React Hooks and accessibility rules) and tsc
- ruff format, ruff check and ty for the backend
- A maximum cyclomatic complexity of 15 per function (ESLint `complexity`, ruff `C901`)
- gitleaks over the working tree and the git history (the git-ignored `.env` is allowed)
- `npm test`, with at least 80% unit test coverage for the backend and the frontend

`npm run check:quick` runs the same without the end-to-end tests. `npm run format` fixes the formatting. Fix what the checks find; don't weaken a rule, add a suppression comment or lower a threshold. If a rule doesn't suit this project, ask first.

## Testing

`npm run check` runs `npm test` for you.

- It runs all three suites, even when an earlier one fails: backend unit tests (pytest, `backend/tests/`), frontend unit tests (Vitest, `frontend/src/**/*.test.ts(x)`) and end-to-end tests (Playwright with Google Chrome, `e2e/`).
- It prints a PASS/FAIL summary per suite and exits non-zero if any test fails.
- It needs nothing else running. The end-to-end tests start their own servers on a temporary data folder, and no test touches `data/`.
- To run one suite: `npm run test:api`, `npm run test:web` or `npm run test:e2e`.
- New behaviour gets a test in the matching suite. Don't skip, delete or weaken a test to make it pass.

Update `docs/STATUS.md` when you finish a piece of work
