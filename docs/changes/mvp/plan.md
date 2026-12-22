# Plan: build the AutoFlow MVP

Based on `docs/intent.md` and `docs/spec.md`, with mockup B (`docs/mockups/autoflow-final.html`) as the design.

## Files that change

**Repo root**
- New: `package.json` (npm workspaces, scripts `dev`, `test`, `seed`, `backup`)
- New: `pyproject.toml`, `uv.lock`, `playwright.config.ts`
- Change: `.gitignore`, adding `data/` and the test output folders
- Change: `docs/STATUS.md`, adding how to run the app and what is done

**Backend (`backend/`)**
- `app/main.py`: the FastAPI app, bound to 127.0.0.1
- `app/db.py`: SQLAlchemy Core tables
- `migrations/`: Alembic
- `app/money.py`: currencies, rates and EUR conversion
- `app/stages.py`: stages, phases, move rules and the stuck check
- `app/services/`: cars, pipeline, costs, sales, shipments, dashboard and settings
- `app/routes/`: one router per area in spec §4
- `app/files.py`: document uploads
- `app/seed.py`: sample data, the seed guard and `--empty`
- `app/backup.py`: zips `data/`
- `tests/`: pytest

**Frontend (`frontend/`)**
- Vite, React and TypeScript setup, and Tailwind with the brand tokens from `docs/mockups/brand.css`
- `src/lib/`: API client, money formatting and stage/phase constants
- `src/components/`: layout pieces, badges, the move buttons and the forms
- `src/pages/`: Dashboard, Pipeline, Inventory, Car detail, Shipments, Customers, Suppliers, Leads and Settings
- Vitest tests stored next to the code they test

**End-to-end (`e2e/`)**
- Playwright specs, with a fixture that starts the app on a temporary data folder

## Order of work

**Phase 0: scaffold**
- Root workspace, the uv project and the Vite app.
- `npm run dev` starts both servers, and `npm test` runs all three test suites, starting out with empty tests.
- Done when: `npm run dev` serves a blank page that can call `/api/health`, and `npm test` passes.

**Phase 1: domain core (backend, no HTTP)**
- Tables and the first Alembic migration.
- The money module: the BAM peg, USD rates and half-up rounding.
- Stage rules: one step, entry requirements, cancel, drop/restore, the shipment lock and per-stage stuck limits.
- Done when: the domain unit tests pass.

**Phase 2: API**
- Every endpoint in spec §4, including the error format, pagination and multi-row writes done in one transaction.
- Then the dashboard numbers: per stage and phase, money tied up, profit this month, sold per month, stuck cars and follow-ups.
- Done when: the API tests pass.

**Phase 3: data safety**
- Seed about 30 cars with backdated history.
- `is_sample` flags, the seed guard with `--force` and `--empty`, "Remove sample data", `npm run backup`, and uploads under `data/uploads`.
- Done when: the seed and backup tests pass, and the seed guard is shown to refuse real data.

**Phase 4: frontend shell (mockup B)**
- Bundled fonts, light and dark tokens, the sidebar with the AutoFlow car mark and stuck badge, the page header, search and the theme toggle.
- Routing, and the query client with error handling.
- Done when: the shell matches `autoflow-final.png` in both themes.

**Phase 5: Dashboard and Pipeline (mockup B)**
- Dashboard: phase blocks, stat panels, the sold-per-month chart, stuck cards and follow-ups.
- Pipeline: phase tabs, lanes, cards with next and back buttons, drag to the next lane only, shipment groups with "Mark in transit" / "Mark arrived", and the reserve, sell and deliver forms.

**Phase 6: Inventory and car detail**
- Inventory: table, search, filters kept in the URL, sorting and paging.
- Car detail tabs: Overview, Timeline, Costs and profit, Documents and Sale.
- The Add car form, which must fit the 2-minute goal.

**Phase 7: the other pages**
- Shipments, Customers, Suppliers, Leads and Settings: stuck limits, the backup status and removing sample data.

**Phase 8: finish**
- The end-to-end suite, phone layouts, an accessibility contrast check, and run instructions in `STATUS.md`.

## Risks

- **Money rounding drift.** Convert each line with `Decimal`, then sum. Test against totals worked out by hand. Floats are never used for money.
- **The shipment lock and pipeline moves are easy to get wrong.** The rules live only in `stages.py` and the services, the frontend asks the API which moves are allowed, and there are tests for every transition.
- **Losing real data.** Reseeding must be forced on purpose, `data/` is never touched by tests, and Alembic is used from the first migration. Removing sample data never deletes real work done on a sample car.
- **Other websites reaching the app.** Binding to `127.0.0.1` doesn't stop the browser. Check the `Host` and `Origin` of every request.
- **Drag and drop flaking in end-to-end tests.** Every move also has a button. The end-to-end tests mostly use the buttons and keep one test for dragging.
- **The stuck calculation depends on the clock.** Inject "now" into the services so tests can freeze time.
- **Offline fonts and the CDN.** Fonts come from `@fontsource` and there are no CDN links. One check confirms the built app makes no outside requests.
- **VAT rules are unconfirmed.** VAT amounts are typed in, and the "profit trusted" goal waits for the accountant's check (spec concern 6).
- **Scope creep.** Anything in intent's "Not in the first version" list stays out.

## Proof

**Backend unit tests (pytest)**
- Money: EUR, the BAM peg and USD rates. Rounding is half-up per line, and totals equal the sum of the lines.
- Landed cost leaves out reclaimable VAT. Profit and margin are checked against hand-worked examples.
- Stages:
  - forward and back one step are allowed;
  - skipping a stage is rejected;
  - entry requirements are enforced (VIN, purchase cost, reservation, sale, delivery date).
- Cancelling a reservation or sale sends the car to Listed and records whether the deposit was kept or refunded.
- Drop and restore are only allowed from Sourcing, and delete only works on an empty Sourcing car.
- Shipments: adding a car requires matching stages, and the lock returns 409. Moving a shipment moves every car in one transaction, the lock lifts on arrival, and the shipment can't go back once a car has moved on past Arrived.
- Stuck: per-stage limits, an empty limit means never stuck, and the clock is frozen in tests.
- Dashboard: counts, money tied up, profit this month by `sold_on`, and sold per month.
- VIN must be 17 characters without I, O or Q, and must be unique among cars that haven't been dropped.
- Seed guard: it refuses when real data exists, and `--force` and `--empty` work.
- Remove sample data removes flagged rows, but keeps a sample car with real work on it (a cost, a document, a sale, a lead or a shipment) as a real car, with its history. Files are deleted only after the database change is saved.
- Backup writes a zip and records its time only once the zip is complete. A failure is reported plainly.
- The API answers only requests addressed to this machine, and accepts changes only from AutoFlow's own pages.
- Editing a sale keeps the selling rules: VAT below the price, and dates in order.

**Frontend unit tests (Vitest)**
- Money formatting (€, KM, $).
- Next and previous stages, and which actions are allowed, including the shipment lock.
- Phase grouping and stuck badges.
- Form validation: VIN, required fields and the USD rate.
- The theme toggle remembers its setting.

**End-to-end tests (Playwright with installed Chrome, temporary data)**
- Add a car with a purchase cost in under 6 fields, then find it by VIN with search.
- Move a car one stage with its button, then drag one to the next lane. The timeline shows both moves.
- A skip, or moving a locked shipment car, is not offered.
- Reserve, sell, then cancel the sale. The car returns to Listed and the deposit outcome is shown.
- Mark a shipment in transit, then arrived. Every car moves, and afterwards they can move on their own.
- After a sale, the dashboard's profit this month and stage counts update.
- A stuck car appears in the dashboard's stuck cards and has a Raspberry outline on the board.
- Inventory filters and sorting work and survive a page reload.
- Dark and light mode both render.
- `npm test` runs all of the above and needs nothing else running.
