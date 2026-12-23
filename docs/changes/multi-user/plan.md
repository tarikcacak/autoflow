# Plan: sign-in, search and a user menu

The requirements are in `intent.md` and the area files in `docs/specs/`. This plan says how they get built.

## Decisions this plan settles

- **The backend reaches the files with a Supabase secret key.** This adds one setting, `SUPABASE_SECRET_KEY` (`sb_secret_…`), to `.env` and Render. Using the signed-in person's token instead would let anyone with an account read the bucket directly, which the spec rules out. The key bypasses all of Supabase's access rules, so it stays in the backend and never appears in `/config.json`, an error or an API response.
- **The tables live in their own Postgres schema, `autoflow`, not in `public`.** Supabase's data API exposes `public` by default, so this keeps the records out of its reach without raw SQL policies. The schema must never be added to "Exposed schemas" in the dashboard.
- **The browser gets its settings from `GET /config.json`**, served by the backend outside `/api`. It holds the project address and the publishable key, nothing else. One build then works on a computer, on Render and in the tests.
- **The backend checks tokens itself**, against Supabase's public signing keys (`/auth/v1/.well-known/jwks.json`): signature, expiry, issuer and audience. If the keys can't be fetched it answers `503`, not `401`, so a network fault doesn't sign people out.
- **Sign-in has no page of its own.** The sign-in screen is shown in place of the page at the same address, so signing in lands on the page that was asked for.

### New dependencies

| Library | Why |
|---------|-----|
| `psycopg[binary]` | The Postgres driver SQLAlchemy needs |
| `pyjwt[crypto]` | Checks token signatures. Not something to write by hand |
| `httpx2` | Calls Supabase Storage. Already installed for the tests, and moves to the main dependencies |
| `python-dotenv` | Reads `.env`. Nothing reads it today |
| `tzdata` | Europe/Sarajevo on Windows, which has no timezone data of its own |
| `@supabase/auth-js` | Sign-in, saved sessions and renewal in the browser. Only the auth part of supabase-js |

## Files that change

There are nine parts. Each file belongs to exactly one part, so nine agents could build them without two editing the same file. A part may work in more than one phase. Paths in parts A to D are under `backend/`, and in parts E to H under `frontend/`, unless they start with `/` (the repo root).

### Part A: platform, database and sign-in (backend)

- `app/config.py`: a `Settings` object read from the environment. Reports each missing setting by name, and accepts only a Postgres `DATABASE_URL` and an `https` `SUPABASE_URL`. Listens on Render's `PORT` and on all addresses there, and on `127.0.0.1` elsewhere. Allows `RENDER_EXTERNAL_HOSTNAME` as a host
- New `app/clock.py`: `company_now()`, the time in Europe/Sarajevo
- New `app/auth.py`: the token check, and the middleware that answers `401` for everything under `/api`, including the documentation and unknown addresses
- New `app/stamp.py`: `Stamp(user_id, now)`, which gives the `created_*` and `updated_*` values for an added or changed record
- New `app/services/users.py`: adds or updates the person's row, works out initials, and gives `created_by` and `updated_by` for a response
- New `app/routes/me.py`; `app/routes/deps.py` (the `CurrentStamp` and file store dependencies)
- `app/db.py`: the `users` table, `created_by` and `updated_by` on nine tables, Postgres versions of the two partial unique indexes, engines for Postgres and SQLite, and a SQLite `lower` that handles letters such as Š
- `app/main.py`: `create_app` takes its settings, engine, file store and token checker as arguments. Adds `/config.json`, the routers, and a `409` for a database uniqueness clash
- `app/migrate.py`, `migrations/env.py`, `migrations/versions/0001_initial_schema.py` (only adds the Postgres index conditions), new `migrations/versions/0002_people.py`
- `app/schemas.py`: length and number limits on every field that lacks them. Postgres enforces column sizes and SQLite doesn't
- `app/messages.py`: every new backend message, in German and Spanish
- `/pyproject.toml`, `/uv.lock`, new `/render.yaml`, new `/.env.example`
- Tests: `tests/conftest.py`, `tests/test_health.py`, `tests/test_i18n.py`, new `tests/test_auth.py`, `tests/test_config.py`, `tests/test_users.py`, `tests/test_migrations.py`

### Part B: files, sample data and backups (backend)

- New `app/storage.py`: one file store interface with two versions, Supabase Storage and a local folder (tests only)
- `app/files.py`, `app/routes/documents.py`: use the store. The upload route stops being `async`, so a slow upload doesn't hold up everyone else
- `app/services/settings.py`, `app/routes/settings.py`: Remove sample data through the store, leaving authorship alone
- `app/seed.py`: works on `DATABASE_URL`, leaves `users` alone, and deletes the files after the commit
- `app/backup.py`: copies every table into a SQLite file and downloads every upload into the zip
- Tests: `tests/test_seed_backup.py`, `tests/test_review_fixes.py`, new `tests/test_storage.py`

### Part C: who added and changed each record (backend)

- `app/services/cars.py`, `common.py`, `costs.py`, `people.py`, `pipeline.py`, `sales.py`, `shipments.py`, `dashboard.py`: every write takes a `Stamp`, and every record returned carries `created_by`, `updated_by`, `created_at` and `updated_at`. Moves lock the car or shipment row first
- `app/routes/cars.py`, `costs.py`, `customers.py`, `dashboard.py`, `leads.py`, `pipeline.py`, `sales.py`, `shipments.py`, `suppliers.py`: pass the `Stamp` on
- In phase 2, the list searches in those services use part D's matching rule
- Tests: `tests/test_api_cars.py`, `test_api_costs.py`, `test_api_dashboard.py`, `test_api_pipeline.py`, `test_api_shipments.py`, new `tests/test_authorship.py`

### Part D: search (backend)

- New `app/matching.py`: the one matching rule, ignoring case and treating `%` and `_` as plain characters
- New `app/services/search.py`, `app/routes/search.py`
- Tests: new `tests/test_search.py`

### Part E: sign-in screen and app shell (frontend)

- `package.json`, `/package-lock.json`, `vite.config.ts` (also proxies `/config.json`)
- New `src/lib/auth.ts`: loads `/config.json`, signs in and out, and gives the current token
- New `src/pages/SignIn.tsx`, new `src/components/LanguagePicker.tsx` (moved out of `Layout.tsx`)
- `src/App.tsx`, `src/main.tsx`: show the sign-in screen when signed out, and clear loaded data on sign-out. The retry delay becomes a setting
- `src/components/Layout.tsx`: the new search and menu replace the old ones as they arrive
- `src/lib/api.ts` (sends the token, handles `401`), `src/lib/types.ts`, `src/lib/queries.ts`, `src/lib/forms.ts` ("today" is the company's today)
- `src/i18n/en.ts`, `de.ts`, `es.ts`: every new text for all three phases, added in phase 1 from the spec's tables
- `src/index.css`
- `src/test-setup.ts`, `src/test/mock-api.ts`, `src/test/render.tsx`, `src/test/harness.test.tsx`
- Tests: `App`, `main`, `Layout`, `LanguagePicker`, `api`, `queries`, `forms`, `i18n`, new `SignIn` and `auth`. `ThemeToggle.test.tsx` is deleted in phase 3

### Part F: authorship and files on the pages (frontend)

- New `src/components/RecordAuthors.tsx`: the "Added by … · Last changed by …" line
- New `src/lib/file-url.ts`: loads a photo or document with the token. A plain link or `<img>` can't send one, so today's would all get `401`
- `src/pages/CarDetail.tsx` (all tabs, plus the lead form), `Customers.tsx`, `Suppliers.tsx`, `Shipments.tsx`
- `src/pages/Leads.tsx`: also opens a lead from `/leads?lead={id}` in phase 2
- `src/test/builders.ts`, `builders-board.ts`, `builders-car.ts`, `builders-records.ts`
- Tests: the matching page tests, new `RecordAuthors.test.tsx` and `file-url.test.ts`

### Part G: header search (frontend)

- New `src/components/GlobalSearch.tsx` and `GlobalSearch.test.tsx`

### Part H: user menu and themes (frontend)

- New `src/components/UserMenu.tsx` and `UserMenu.test.tsx`
- `src/lib/theme.ts`, `theme.test.ts`, `theme.preview.test.ts`, `src/lib/contrast.test.ts`, `index.html`

### Part I: end-to-end tests and docs

- New `/e2e/auth-stand-in.ts`: a small local server that acts as Supabase Auth, with its own signing key and made-up people
- New `/backend/tests/e2e_server.py`: starts the real app on SQLite, a temporary folder and the stand-in. The deployed app has no switch for this
- New `/e2e/fixtures.ts`: signed-in pages and API requests. Every existing spec imports its `test` from here
- `/playwright.config.ts`, `/e2e/helpers.ts`, all six existing `/e2e/*.spec.ts`, new `sign-in.spec.ts`, `authorship.spec.ts`, `search.spec.ts`, `user-menu.spec.ts`
- `/package.json`: `npm run dev:stand-in` starts the app against the stand-in, for `ui-check` or any other script that drives a browser
- `/docs/specs/platform.md` (adds `SUPABASE_SECRET_KEY`), `/docs/TECH_STACK.md`, `/docs/STATUS.md`, and any area file the build proves wrong

## Order of work

### Before phase 1: set up Supabase (you, in the dashboard)

1. Switch off public sign-ups, and add at least two people.
2. Check that the project signs tokens with an asymmetric key (ES256), not the legacy shared secret.
3. Create a private bucket named `autoflow-files`.
4. Create a secret key and put it in `.env` as `SUPABASE_SECRET_KEY`. Agents are blocked from editing `.env`.
5. Make sure `DATABASE_URL` is the **session pooler** address (port 5432). The direct address needs IPv6 on the free plan, and the transaction pooler (6543) drops connection settings.

### Phase 1: sign-in and the database

1. **Shared ground first (A and E).** A: settings, clock, `Stamp`, tables, migration and test fixtures. E: dependencies, types, texts and the test harness. The other parts start from these, so commit them before going on.
2. **In parallel:**
   - A: token check, `/me`, `/config.json`, hosts and Postgres engine
   - B: file store, then documents, seed and backup
   - C: authorship on every write and response
   - E: sign-in screen, token on requests, `401` handling
   - F: authorship lines and files loaded with the token
   - I: the stand-in, the test server, and the existing end-to-end tests signed in
3. **Join up:** run the built app against Supabase, signed in as two people. Let its first start fill the database from this computer.
4. **Deploy early.** Push `render.yaml` to Render now, because hosting surprises are cheaper to find here than at the end.

*Done when:* `npm run check` passes, everything that worked before works signed in, and the app opens on Render.

### Phase 2: search

1. D: the matching rule, then `GET /search`. A registers the route in `main.py`.
2. In parallel: C moves the list searches to the matching rule, G builds the search box, and F makes `/leads?lead={id}` open the lead.
3. E swaps the new box into `Layout.tsx` and deletes the old one. I adds `search.spec.ts`.

*Done when:* all five types can be found and opened from any page, and `npm run check` passes.

### Phase 3: the user menu

1. H: the Light, Dark and System choice in `theme.ts` and `index.html`, then the menu. A saved `light` or `dark` from today keeps working.
2. E replaces the theme button with the menu. I adds `user-menu.spec.ts` and moves the old theme test to it.

Sign-out has no button until this phase. `auth.ts` supports it from phase 1.

*Done when:* the theme choice and signing out work from the menu, and `npm run check` passes.

### Finish

Go through the manual checks in Proof, update the docs, then review and follow `docs/IMPROVE.md`.

## Risks

**Security**

- **A route left open.** The check is one middleware over all of `/api`, not a line per route. A test goes through every registered route without a token.
- **The secret key leaks.** It has full access to the Supabase project. A test checks `/config.json` holds exactly two values, and gitleaks runs on every commit.
- **Someone removed from Supabase keeps access until their token expires**, one hour by default. Shorten the token lifetime in Supabase if that is too long.
- **People can change their own display name** by calling Supabase directly. Records follow the account and not the name, so the history stays right, but the name shown can change.

**Postgres is not SQLite, and the tests only run SQLite**

- **The VIN and open-sale rules.** Their indexes only have SQLite conditions today. On Postgres a dropped car's VIN could never be used again. Both the tables and migration 0001 get Postgres conditions.
- **Two people at once.** SQLite allows one writer at a time and Postgres doesn't, so two people moving the same car could both succeed. Moves lock the row first, and a uniqueness clash becomes a `409`.
- **Empty dates sort differently.** The costs list states its order for empty dates.
- **The schema setting can be lost.** It is set on each new connection outside any transaction, or a rollback would undo it.
- To catch what this list misses, the backend tests run once against a throwaway Postgres in Docker. This is a manual check, not part of `npm run check`.

**Data**

- **A half-filled database.** If seeding failed after the migrations, the database would count as "not new" and stay empty. Migrating and seeding share one transaction, with a lock so that two starts can't both seed.
- **`npm run seed -- --force` now replaces the whole team's data.** The command names the database host in its message before it does anything.
- **False "last changed" names.** Remove sample data and deleting a shipment update other rows in passing. They must leave `updated_by` and `updated_at` as they were.
- **Orphaned files.** A file delete that fails after the commit leaves the file in the bucket. That is harmless, and the request still succeeds, as now.

**Hosting**

- **Node on Render.** The service runs Python but also builds the frontend. I couldn't confirm from Render's docs that the Python runtime includes Node. If it doesn't, use a Dockerfile. Phase 1 deploys early to find out.
- **Distance.** Every query now crosses the network. Put Render in the same region as Supabase, and watch the dashboard and the seed, which make the most queries.
- **Supabase's free plan can pause an unused project**, and then AutoFlow doesn't start until someone resumes it.

**Building it**

- **Layout, texts and `main.py` are where parts meet.** Each has one owner, who adds the others' pieces. A part that needs a change in someone else's file asks for it.
- **`ui-check` doesn't exist in this repo.** The intent names it, so I read it as any script that checks the app in a browser, and `dev:stand-in` serves it. Tell me if you mean something specific.

## Proof

### Backend unit tests (pytest)

| File | What it proves |
|------|----------------|
| `test_auth.py` | Every `/api` route, the documentation and unknown addresses refuse a missing, malformed, expired, wrongly signed, wrong-issuer or wrong-audience token, in all three languages. A person named in the request is ignored. Unreachable signing keys give `503` |
| `test_users.py` | First use adds a row, and a new name or email updates it. Two first requests at once add one row. Initials: Ana Kovač is AK, `marko.ilic@` is MI, and a single word gives one letter |
| `test_config.py` | Each missing setting is named. A non-Postgres database or non-https address is refused. Host and origin checks on a computer and on Render. `/config.json` holds only the address and the publishable key |
| `test_migrations.py` | An existing database upgrades and keeps its rows. Both unique indexes keep their conditions, on SQLite and in the SQL generated for Postgres. A database emptied on purpose stays empty after a restart |
| `test_authorship.py` | For all nine kinds of record: adding sets both people, a second person's edit changes only the last one, and sending `created_by` has no effect. Moving a shipment marks its cars. Editing a cost doesn't mark its car. Sample rows have no person until they are changed |
| `test_storage.py` | Both file stores save, read and delete. The Supabase one sends the right requests, against a fake transport. A failed request leaves no file behind |
| `test_seed_backup.py`, `test_review_fixes.py` | The existing rules still hold. Seeding keeps `users`. The zip holds every table and file. Removing sample data changes nobody's authorship |
| `test_search.py` | Each type is found on each of its fields, in any case, including Š, Ö and Ñ. `%` and `_` are plain characters. Dropped cars are included, with at most 5 per type. The list searches follow the same rules |

`conftest.py` blocks connections to anything but this machine and clears the Supabase settings, so a test that reaches for Supabase fails.

### Frontend unit tests (Vitest)

| File | What it proves |
|------|----------------|
| `auth.test.ts`, `api.test.ts` | Requests carry the token. A `401` shows the sign-in screen, and a `503` or being offline doesn't |
| `SignIn.test.tsx`, `App.test.tsx` | Wrong password and no connection show their own messages. Signing in shows the page asked for. Signing out clears loaded data |
| `RecordAuthors.test.tsx` and the page tests | Names and dates in each language, and "Sample data" where there is no person |
| `file-url.test.ts` | Photos and documents load with the token, and are released afterwards |
| `GlobalSearch.test.tsx` | Group order, empty groups left out, arrow keys across groups, Enter, Escape, and the no-match text |
| `UserMenu.test.tsx`, `theme.test.ts` | Name, email and initials. The three themes and the check mark. The saved choice, and System following a device change |
| `i18n.test.ts`, `contrast.test.ts` | Every new text exists in three languages, and white on the menu button's Cerulean is readable |

### End-to-end tests (Playwright)

- `sign-in.spec.ts`: signed out, several pages show the sign-in screen; a wrong password is refused; signing in opens the page asked for and survives a reload; a refused token brings the screen back, and signing in returns to the same page
- `authorship.spec.ts`: two people work on the same car, and each name shows on what they did; an uploaded photo opens signed in, and its address refuses without a sign-in
- `search.spec.ts`: finds and opens a car, shipment, customer, supplier and lead, typed in the wrong case, from different pages
- `user-menu.spec.ts`: Light and Dark survive a reload, System follows the device, the keyboard works, and signing out returns to the sign-in screen
- The existing 19 tests pass signed in, including the one that checks for requests outside this machine

### Speed

Every unit test takes under a second on this computer, checked with `pytest --durations` and Vitest's report. Today the slowest backend test takes 0.11 s. One frontend test is over the limit at 1.08 s ("retries a server error" in `App.test.tsx`), because it waits for a real retry. Part E fixes that with a shorter retry delay in tests.

### Manual checks

These need Supabase, Render or Docker, so they stay outside `npm run check`.

1. `npm run check` passes twice, once with the settings in `.env` and once without, and passes in CI (criterion 1).
2. The backend tests pass against a throwaway Postgres in Docker.
3. The built app runs here with Render's start command, signed in against Supabase (criterion 5).
4. With the publishable key and a signed-in person's token, Supabase's own API returns no records and no files.
5. On Render: sign in, upload a file, restart the service, and open the file again (criterion 7).
6. `npm run backup` against Supabase gives a zip whose row and file counts match.
