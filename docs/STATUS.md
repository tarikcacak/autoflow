# Status

The AutoFlow MVP from `docs/changes/mvp/plan.md` is built (phases 0–8), and `npm test` passes.

The `multi-user` change (sign-in, search across every record and the user menu) is built too. Its tables and sample data are in Supabase, but **the manual checks aren't finished**: on 2026-12-25 the project still had no storage bucket, so uploads can't work yet, and it had one account. Nothing records a run on Render. What is left to check is under "Multi-user: manual checks still to do".

## How to run it

You need Node.js 24 or later, [uv](https://docs.astral.sh/uv/) and Google Chrome (Chrome is only used by the end-to-end tests). uv installs Python 3.12 by itself. `npm run check` also needs [gitleaks](https://github.com/gitleaks/gitleaks) (`brew install gitleaks`).

```bash
npm install          # once
uv sync              # once
npm run dev          # API on http://127.0.0.1:8000, app on http://127.0.0.1:5173
```

Before the first start, copy `.env.example` to `.env` and fill in the four Supabase settings. If one is missing, the backend doesn't start and names it. The two OpenRouter settings are optional: without them only the copilot doesn't work.

Open http://127.0.0.1:5173 and sign in with an account from the Supabase project. **The database is the team's shared one.** The first start against a new database creates the tables and fills them with sample data (about 34 cars, 8 suppliers, 15 customers, 12 leads, 3 shipments).

To try the app without Supabase, run `npm run dev:stand-in` instead. It uses the same two addresses and a temporary database that is deleted when it stops. Sign in as one of the made-up people in `e2e/auth-stand-in.ts`.

| Command | What it does |
|---------|--------------|
| `npm run dev` | Starts the backend and the frontend together, on the Supabase project in `.env` |
| `npm run dev:stand-in` | Starts them on a temporary database, with made-up people and a stand-in for Supabase Auth. Needs no settings and never contacts Supabase |
| `npm test` | Runs all three suites (pytest, Vitest, Playwright with Chrome) even if one fails, prints a PASS/FAIL summary and exits non-zero if any test failed. Needs nothing else running, and never contacts Supabase |
| `npm run check` | Runs every check even if one fails and prints a PASS/FAIL summary: Prettier, ESLint and tsc for the frontend, ruff format, ruff check and ty for the backend, complexity at most 15 per function, gitleaks, and `npm test` with at least 80% unit test coverage |
| `npm run check:quick` | The same without the end-to-end tests |
| `npm run format` | Fixes the formatting (Prettier for the frontend, ruff format for the backend) |
| `npm run seed` | Resets the team's shared database to the sample data, and names the database host first. **Refuses** if the database holds any real (non-sample) record |
| `npm run seed -- --force` | Resets even when real data exists. The whole team's records and files are replaced |
| `npm run seed -- --empty` | A clean, empty database for real use (add `--force` if real data exists) |
| `npm run backup` | Writes `backups/autoflow-YYYYMMDD-HHMMSS.zip` with every table (as a SQLite file) and every uploaded file, copied from Supabase |
| `npm run build` | Builds the frontend into `frontend/dist`. The backend then also serves the app on http://127.0.0.1:8000 |

### Going live with real data

1. `npm run backup`, then `npm run seed -- --empty`, or keep the sample data while learning and later use **Settings → Remove sample data** (your own records are kept).
2. Run `npm run backup` at least weekly and copy the zip to another disk. Settings shows when the last backup was made.
3. No command restores a backup into Supabase. The zip holds the records in `data/autoflow.db` (SQLite) and the files in `data/uploads/`.

### Where things live

- The records are in Postgres on Supabase, in a schema of their own named `autoflow`. Never add that schema to "Exposed schemas" in Supabase's dashboard, because its data API would then reach the records.
- The uploaded files are in the private bucket `autoflow-files`, and the accounts are in Supabase Auth. People are added in Supabase's dashboard.
- Schema changes go through Alembic (`backend/migrations/`). The app runs migrations at start, so never drop and reseed real data.

### Who can reach the app

Every route under `/api` needs a signed-in person. On a computer the backend listens on `127.0.0.1` only. On Render it listens where Render tells it to.

The app answers only requests addressed to `127.0.0.1`, `localhost`, `::1` or its own Render address, and accepts changes only from pages on those hosts. `AUTOFLOW_ALLOWED_HOSTS` adds other names.

## Done

- 2026-12-20: Clarified `docs/intent.md` (now `docs/changes/mvp/intent.md`) through an interview: real small company, runs locally/offline, English only, EUR reporting currency, profit net of VAT, per-stage stuck limits with a settings page, cancelled-deal and dropped-car rules, cars in a shipment move only with it, and expanded success criteria.
- 2026-12-21: Wrote `docs/spec.md` (MVP requirements, domain rules, data model, API, screens, design from `docs/BRAND.md`, testing, acceptance criteria). Open concerns were listed at the top of the spec (now its "Product decisions").
- 2026-12-21: Three dashboard + pipeline mockups in `docs/mockups/` (A classic, B phases/dark, C ops desk), each with a Playwright screenshot. Shared tokens in `brand.css`, sample data in `data.js`. Open the HTML directly in a browser.
- 2026-12-21: Product named **AutoFlow** (old copied name "Accountable" replaced in AGENTS.md, spec and mockups). Chose Mockup B; added `docs/mockups/autoflow-final.html/.png` (car brand mark, dark dashboard + pipeline, light dashboard). `docs/spec.md` §5–6 now describe the B layout.
- 2026-12-21: Wrote `docs/plan.md` (now `docs/changes/mvp/plan.md`) (files that change, phased order of work, risks, proof).
- 2026-12-21: **Built the MVP, following `docs/plan.md`.**
  - Phase 0: npm workspace + uv project; `npm run dev` and `npm test`.
  - Phase 1: tables and the first Alembic migration, `money.py` (Decimal, half-up per line, BAM peg, USD rate per amount) and `stages.py` (one-step moves, entry requirements, cancel, drop/restore, delete, shipment lock, stuck).
  - Phase 2: every endpoint in spec §4 with the `{error: {code, message, fields}}` format, paging, one transaction per request; dashboard numbers.
  - Phase 3: seed with backdated history and `is_sample` flags, the seed guard (`--force`, `--empty`), Remove sample data, `npm run backup`, uploads.
  - Phases 4–7: the mockup B shell (bundled fonts, light/dark, sidebar with stuck badge, global search), Dashboard, Pipeline (phase tabs, lanes, shipment groups, buttons and drag to the next lane only), Inventory (filters and sort in the URL), Car detail (Overview, Timeline, Costs and profit, Documents, Sale), Shipments, Customers, Suppliers, Leads, Settings.
  - Phase 8: Playwright end-to-end suite, phone layouts, and a WCAG AA contrast test over the colour tokens.
  - Tests: 87 pytest, 80 Vitest, 13 Playwright.
- 2026-12-21: `npm test` runs all three suites even after a failure, prints a PASS/FAIL summary and exits non-zero on any failure (`scripts/test-all.mjs`). Testing rules added to AGENTS.md.
- 2026-12-21: Compared the running app with `docs/mockups/autoflow-final.html` in Playwright at 1440 x 900 (dark dashboard, dark pipeline, light dashboard) and fixed the differences:
  - The root font size was 14px, so all Tailwind spacing came out 12.5% small. The root is back to 16px, with 14px text on `body` and the font's normal line height, as in the mockup. Paragraphs keep 1.45 so wrapped text stays readable.
  - Form controls have one fixed height (38px), so inputs, selects and date fields line up.
  - Dashboard: stuck cards keep the badge and the days text on one line, the Sold per month bars are 36px tall without the extra label, and a lead without a car shows its note instead of "No car picked yet".
  - Pipeline: lanes reach the bottom of the window, with the next-phase hint at the bottom, and phase tabs use the mockup's padding.
  - `e2e/design.spec.ts` checks these measurements. Tests: 87 pytest, 80 Vitest, 16 Playwright.
  - Left as they are: the seed has 3 shipments, as the spec asks, where the mockup shows 4 in transit; follow-ups list the most overdue first, where the mockup lists Today first.

- 2026-12-22: Reorganised the docs for future changes. `docs/intent.md` and `docs/plan.md` moved to `docs/changes/mvp/`. `docs/spec.md` now describes the whole product as it stands today, including the problem it solves, its users and the decisions made during the build, and no longer defers to the intent. AGENTS.md says to read the spec first and only the current change's `docs/changes/<branch name>/` folder. `docs/REVIEW.md` flags code the spec doesn't describe. No code changed.
- 2026-12-22: AGENTS.md points to `docs/STANDARDS.md` (the coding standards), and `docs/REVIEW.md` checks every change against it.

## Decisions made during the build

- **TanStack Table v8, not v9.** npm installed v9, which has a new API. v8 is the stable, widely used version.
- **Cerulean and Raspberry fills are slightly darker where they carry white text** (`#0F7EA3`, `#CF3D60`). The brand colours with white text reach only 3.96:1 and 3.62:1, below the AA level the spec requires. Outlines, dots and chart bars keep the exact brand colours. The contrast test (`frontend/src/lib/contrast.test.ts`) checks every text/background pair.
- **A few phase text colours are a little darker than in the mockup** (Clearing `#7A5400`, Preparing `#A13C1D`, Selling `#036B50`, muted ink at 72%), for the same reason.
- **The request transaction commits before the response is sent** (`Depends(..., scope="function")`). With FastAPI's default, a fast client could read stale data on its next request. The end-to-end tests caught this as a flaky failure.
- **Moving a reserved car back to Listed is a cancel**, so it asks whether the deposit was kept or refunded, as the spec says.
- **A car past Purchased must keep a purchase cost.** Deleting its last one, or changing its category, is refused.
- The sample dashboard's "Sold per month" chart is sparse, because the spec asks for 6 sold cars in the seed.

## Review of `mvp` against `main` (2026-12-21, using `docs/REVIEW.md`)

Each issue was confirmed by running it against a throwaway copy of the app.

All five are fixed, with regression tests in `backend/tests/test_review_fixes.py`. One existing test (`test_profit_this_month_uses_sold_on`) moved a sale before its reservation date, which fix 3 now refuses, so it now moves the reservation date back too. Tests: 109 pytest, 80 Vitest, 16 Playwright.

| # | Severity | Issue | Status |
|---|----------|-------|--------|
| 1 | Important | **Remove sample data deleted real work.** Costs, sales (with their deposits) and documents a user added to a sample car were deleted with the car, and the uploaded files were removed from disk. Settings promised "Records you added yourself are kept" (`services/settings.py`). | **Fixed.** A sample car someone added a cost, a document or a sale to is kept as a real car with its whole history. Anything kept because real records use it, such as a sample supplier, becomes real, so Settings no longer offers the removal forever. The Settings text says so. |
| 2 | Important | **Other web pages in the same browser could use the API.** Requests without a JSON body (Remove sample data, Restore, adding a car to a shipment, file uploads) were accepted from any origin, and any `Host` header was answered, which allows DNS rebinding to read customer data (`main.py`). | **Fixed.** The app answers only requests addressed to `127.0.0.1`, `localhost` or `::1` (400 otherwise). A change must come from a page on one of those hosts (403 otherwise). Extra host names are allowed with `AUTOFLOW_ALLOWED_HOSTS`. |
| 3 | Minor | **`PATCH /sales/{id}` skipped the sale checks.** It accepted VAT larger than the price and dates out of order, giving a negative net sale (`services/sales.py`). Not reachable from the screens. | **Fixed.** An edited sale is checked as a whole: VAT below the price, and reservation ≤ sale ≤ delivery dates. |
| 4 | Minor | **The backup time was saved before the backup was written**, so a failed backup still showed as made in Settings (`backup.py`). | **Fixed.** The zip is written under a temporary name and renamed when complete. Only then is the time recorded. The copy inside the zip carries its own time. A failure prints a plain message and leaves no partial zip. |
| 5 | Minor | **Files and database rows could get out of step on failure.** Deleting a document or removing sample data deleted files before the database change was saved, and a failed upload left its file behind (`files.py`, `routes/settings.py`). | **Fixed.** Each request's transaction carries file steps: deletions run only after the commit, and an upload's file is removed if the request rolls back (`routes/deps.py`). |

### Second review (2026-12-21)

No Important findings. The two non-blocking ones are fixed, with tests in `backend/tests/test_review_fixes.py`:

- **Leads and shipments count as real work on a sample car.** Before, only costs, documents and sales did, so a real lead lost its car and a real shipment lost the car. Settings says so.
- **A complete backup whose time can't be saved now says so.** The zip is kept, and the command reports that Settings still shows the previous backup. Before, this ended in a traceback. Database errors during the copy also get the plain "backup failed" message.
- `docs/spec.md` (concerns 2, 3 and 4, and Settings) and `docs/plan.md` (Proof and Risks) now describe how Remove sample data, the same-machine checks, sale edits and backups behave.
- `test_remove_sample_data_keeps_real_rows` expected a real lead to lose its sample car. It now expects the car to be kept as a real car, with the lead still pointing at it. Its other checks are unchanged.

## Code checks (2026-12-22)

- `npm run check` runs Prettier, ESLint (typescript-eslint, React Hooks, jsx-a11y, complexity at most 15) and tsc for the frontend, ruff format, ruff check (with C901 at most 15) and ty for the backend, gitleaks over the working tree and git history (the git-ignored `.env` is allowed, `.gitleaks.toml`), then `npm test`. `npm run check:quick` skips the end-to-end tests. `npm run format` fixes the formatting. ESLint has its own npm project in `tools/lint/` (installed by `npm install`) because typescript-eslint needs TypeScript 6.
- `npm test` now fails if unit test coverage is below 80% (statements, branches, functions and lines for the frontend, counted over every file in `frontend/src`).
- Fixed what the checks found, with no suppressions: the old `eslint-disable` and `noqa` comments are gone too. Complex functions were split (`seed_sample`, `create_app`, `_validate_fields`, `Inventory`, `ShipmentDetail`, `Overview`, `LeadDialog`); `autoFocus` became Radix/react-hook-form focus on open; Settings no longer sets state in an effect or reads the clock during render; Customers' clickable leads are buttons; the search box options are focusable with `aria-activedescendant`; react-hook-form `watch` became `useWatch` where flagged; inserts use `RETURNING id` (`db.insert_row`).
- Frontend unit tests went from 80 to 373 (coverage from 12% to over 98%), with a shared harness in `frontend/src/test/` (`renderWithApp`, `mockApi`, builders). Tests: 109 pytest, 373 Vitest, 16 Playwright.
- Left as is: ESLint warns that React Compiler skips `useReactTable` in Inventory (TanStack Table has no compiler-safe API). It is a warning, so the check passes.

## Hooks (2026-12-22)

- lefthook pre-commit (`lefthook.yml`, installed by `npm install` through `postinstall`): formats the staged files (Prettier, ruff format) and stages the fixes, then runs ESLint, tsc, ruff check, ty and `gitleaks git --pre-commit --staged`, in order, stopping at the first failure. No tests, about 3 seconds. Skip it once with `LEFTHOOK=0 git commit …`.
- Claude Code Stop hook (`.claude/hooks/stop-check.mjs`): runs `npm run check:quick` (about 20 seconds) when the agent finishes a turn. On a failure it blocks the stop and sends back the output, at most 12,000 characters. If the agent then tries to stop again, it is allowed to (`stop_hook_active`), so the hook can't loop.
- Claude Code PreToolUse hook (`.claude/hooks/protect-env.mjs`): denies Edit, Write, MultiEdit and NotebookEdit on `.env` and `.env.*` (`.env.example` is allowed). It also denies Bash commands that name such a file together with a write (`>`, `tee`, `sed -i`, `cp`, `mv`, `rm`, …). Reading `.env` is still allowed. The Bash check is a best-effort guard, not a sandbox.

## CI (2026-12-22)

- `.github/workflows/ci.yml` has one job, `check`, that runs on every push to any branch. It installs gitleaks 8.30.1 and scans the git history and the working tree first, so a leaked secret fails the run straight away. Then it sets up Node 26 and uv (`astral-sh/setup-uv@v10.4.2`, latest uv), runs `npm ci` and `uv sync --locked`, and runs `npm run check` with the Google Chrome already on the runner. If the run fails, it uploads `playwright-report/` and `test-results/` as the `playwright-report` artifact. It uses no secrets.
- With `CI` set, Playwright also writes an HTML report (`playwright.config.ts`).

## Harness improvement (2026-12-22)

- `docs/IMPROVE.md` is a short routine for improving the harness after each change. `AGENTS.md` says to follow it at Deploy, after the review fixes and before the merge.

## Multiple languages (2026-12-22)

- The app speaks English, German and Spanish. A picker in the page header (English, Deutsch, Español) changes every label at once without a reload, keeps what is typed in forms, sets `<html lang>` and is remembered per browser in localStorage (`autoflow-language`). English is the default, and the device language is not read.
- Frontend: i18next and react-i18next, with catalogues in `frontend/src/i18n/` (`en.ts`, with `de.ts` and `es.ts` typed against it so a missing key fails tsc). Zod messages are keys, translated when shown. `lib/format.ts` formats money, numbers and dates per language (`€1,234.50`, `1.234,50 €`, `1234,50 €` / `12.345,50 €`) with a no-break space before a trailing symbol. Amount fields read amounts the language's way, and the currency never changes.
- Backend: `app/i18n.py` reads `Accept-Language` in a middleware (English fallback), and `t()` looks up the German and Spanish text in `app/messages.py`, keyed on the English text. Every rule, validation, not-found and Pydantic field message, the stage and phase labels and the app's own timeline notes ("Moved with shipment …", "Car added", "Restored to Sourcing", including ones saved before) come back in the request's language. Notes stay stored in English.
- Layout: the page title shrinks before the header controls wrap, so long German and Spanish subtitles wrap instead of pushing the toggle to a new row. Lane limits stay on one line.
- Tests: 127 pytest (new `test_i18n.py`: header parsing, fallback, a scan that every `t()` message has both translations with matching placeholders, labels, API messages per language, old and new shipment notes), 408 Vitest (formatting and parsing per language, key parity across the catalogues, the picker), 19 Playwright (new `e2e/language.spec.ts`). Screenshots of the dashboard and pipeline in all three languages are in `docs/changes/multiple-languages/`.
- Left in English on purpose: sample data and what people type (car locations, notes, cost descriptions such as "Purchase price"), and the deal-cancel note ("Reservation cancelled, deposit kept."), which the spec does not list as translated.

## Spec split by area (2026-12-23)

- `docs/spec.md` is now a short summary with an index, and the detail lives in one file per product area in `docs/specs/`. What the spec says didn't change. The page also maps the old section numbers, which code comments still use, to the new files.
- `AGENTS.md` says to read `docs/spec.md` first, then only the area files a change touches, and to update them in the same change. `docs/REVIEW.md` checks the area files too. No code changed.

## Multi-user spec (2026-12-23)

- `docs/spec.md` and the area files describe the product with sign-in, search across every record, the user menu, Supabase and Render, as it will be once the `multi-user` change is merged. New files: `docs/specs/sign-in.md` and `docs/specs/search.md`. All three phases are now built (see below).

## Multi-user, phase 1: sign-in and the database (2026-12-23)

- **Settings:** the app needs `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` (`.env.example`). The browser gets the project address and the publishable key from `GET /config.json`.
- **Sign-in:** the backend checks each token against Supabase's public signing keys, for everything under `/api`. The sign-in screen takes the place of the page at the same address.
- **Who did what:** every record carries who added it and who last changed it, and the pages show both. Photos and documents load with the sign-in token.
- **Data:** Postgres on Supabase, with uploads in Supabase Storage. Seeding and backups work on those. `render.yaml` describes the Render service.
- **End-to-end tests:** they sign in through a stand-in for Supabase Auth (`e2e/auth-stand-in.ts`) with its own signing key and two made-up people. `backend/tests/e2e_server.py` starts the real app against it on temporary SQLite and a temporary folder. The deployed app has no switch for this. Specs import `test` from `e2e/fixtures.ts`, where `page` and `request` are signed in as Ana, and `pageOf` and `requestOf` give another person's.

## Multi-user, phase 2: search (2026-12-23)

- **Header search:** the box on every page finds cars (dropped ones too), shipments, customers, suppliers and leads, grouped by type with the newest first, through `GET /search`. It replaces the old box, which found only cars.
- **One matching rule:** `backend/app/matching.py` serves the header search and the searches on the list pages. It ignores case, including letters such as Š, Ö and Ñ, and treats `%` and `_` as plain characters.
- **Leads:** `/leads?lead={id}` opens that lead's form, even when the lead isn't on the first page of the list.
- **End-to-end tests:** new `e2e/search.spec.ts`. All 33 end-to-end tests pass.

## Multi-user, phase 3: the user menu (2026-12-23)

- **User menu:** a round button with the person's initials opens a menu with their name and email, the theme and **Sign out**. It replaces the light and dark button.
- **Themes:** Light, Dark and System. System is the default and follows the device while the app is open. A light or dark choice saved before this change still counts.
- **End-to-end tests:** new `e2e/user-menu.spec.ts`, which also takes over the theme test from `dashboard.spec.ts`. All 37 end-to-end tests pass.

## Multi-user: final test results (2026-12-23)

- **Full check:** `npm run check` passes on the finished code, with 460 backend, 570 frontend and 37 end-to-end tests. Unit test coverage is 96% for the backend and 99% for the frontend.
- **On Postgres:** all 460 backend tests also pass on a throwaway Postgres 17 on this computer (`en_US.UTF-8`, since deleted). Tests that build their own database still use SQLite in that run.
- **Speed:** no unit test takes a second. The slowest is 0.18 s in the backend and 0.58 s in the frontend.

## Multi-user: manual checks still to do

These need the real services, so they are left to the project's owner, and `npm run check` doesn't cover them. The first one comes before the rest.

**Supabase**

1. Create a secret key in the dashboard and add it to the settings as `SUPABASE_SECRET_KEY`. Without it the app doesn't start. Also check the rest of "Before phase 1" in `docs/changes/multi-user/plan.md`: public sign-ups off, two people added, ES256 signing keys, the private bucket `autoflow-files`, and the session pooler address.
2. Start the app and sign in as two people. Each one's name shows on what they add and change, and an uploaded photo opens.
3. Search for a word with Š, Ö or Ñ in the wrong case. On Postgres the search relies on the `und-x-icu` collation. The collation works there: on 2026-12-25 `select lower('ŠÖÑ' collate "und-x-icu")` gave `šöñ`. The search itself is still to try in the app.
4. With the publishable key and a signed-in person's token, ask Supabase's own API for a table and for a file. It must give back no records and no files. The `autoflow` schema must not be under "Exposed schemas". On 2026-12-25 the `anon` and `authenticated` roles had no access to the schema, but the API itself wasn't tried.

**Render**

5. The build finds Node (`NODE_VERSION` is set in `render.yaml`). If Render's Python runtime has no Node, use a Dockerfile.
6. `render.yaml` puts the service in Frankfurt. Check that the Supabase project is in the same region, because every query crosses the network.
7. Sign in, upload a file, restart the service and open the file again.

**Backup**

8. `npm run backup` against Supabase gives a zip whose row and file counts match.

## Fixed after the UI check

- A car's Overview could show "No supplier" for a car that has one, when the car loaded before the supplier list. Only the display was wrong: saving kept the supplier.

## Fixed after the code review

- Many requests at once, such as a car page with 50 or more photos, could lock up the backend. Requests now wait for a database connection without holding a worker thread, and downloads are streamed with no connection held.
- The app refuses to start on the transaction pooler address.
- Very large numbers in an address are validation errors instead of server errors.

## README (2026-12-25)

- Added `README.md`, with diagrams and screenshots. The screenshots in `docs/screenshots/` were taken with `npm run dev:stand-in`, so they show only sample data.

## Copilot (2026-12-25)

- **The chat:** a button in the header opens a chat that answers questions about using AutoFlow and about its records, in all three languages. It changes nothing and isn't stored.
- **Backend:** `POST /copilot` runs the loop between the model and seven read-only lookups (`services/copilot.py`, `services/copilot_lookups.py`). Each lookup returns an explicit list of fields, so contact details, notes and other free text stay out. `openrouter.py` sends every request with the rules against storing and training.
- **The guide:** `backend/app/copilot_guide/` holds how to use the app in each language. A test checks that every button it names exists.
- **Header:** the search box shrinks at 1280 px, so the header of every main page stays on one row in every language. A shipment's page, which has more buttons, still takes two.
- **Trying it without a key:** with `npm run dev:stand-in` the copilot gives set answers. Ask "Which stage is the RAV4 Hybrid in?" or "How do I add a car?", or put `[fail once]` in a question to see a failure.
- **Tests:** 566 backend, 603 frontend and 51 end-to-end tests pass. Unit test coverage is 97% for the backend and 99% for the frontend. The copilot's backend tests also pass on a throwaway Postgres. `npm run check` passes.
- **Fixed after the UI check:** on a computer, a long conversation reopened at its oldest messages. It now reopens at the newest.
- **Fixed after the review:** the car lookup could list the oldest cars first when no sort was given. A database error during a lookup gave a plain 500 and wrote the searched text to the logs. It now shows the copilot's own message, and database errors no longer include the values of a query.

## Copilot: manual checks still to do

These need a real OpenRouter key, so they are left to the project's owner. No test proves what the real model says.

1. Create an OpenRouter key with a spending limit and turn on "ZDR only" in its privacy settings. Put `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in `.env`.
2. Go through `docs/changes/copilot/questions.md` with `anthropic/claude-sonnet-5.6`, then with the cheaper `anthropic/claude-haiku-5.5`, and pick one.
3. Enter both settings by hand on the service's Environment page in Render. It may not ask for settings added to an existing service.

## Still open

- A NUL character in a list page's search, such as `GET /api/cars?q=%00`, gives a server error on Postgres. The copilot's lookups refuse it.
- After New chat, a reload or signing out, the backend still finishes the copilot's question, up to 6 paid model calls. Only the key's spending limit caps this.
- From the same check: on a phone the Costs, Leads and Inventory tables push key columns off screen.

- Spec concern 6: the accountant should check one sample month of profit before "profit trusted" counts as met. VAT amounts are typed in, and the app does not calculate VAT.
- Automatic off-site backup is not part of the MVP.
