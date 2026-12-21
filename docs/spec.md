# Spec: AutoFlow (MVP)

This spec turns `docs/intent.md` into requirements and a design for the first version. The stack comes from `docs/TECH_STACK.md` and the look comes from `docs/BRAND.md`. If this spec and those documents disagree, the "Concerns" section says which one wins and why.

---

## Concerns

These need a decision or at least an acknowledgement before or during the build. Each one has a proposed default that the rest of this spec follows.

1. **Brand and intent disagree on the look.** `intent.md` asks for a slate/graphite base, a teal accent, "subtle borders" and gray/blue/amber/cyan/green/red stage colors. `BRAND.md` asks for Midnight/Sea Mist, a Sea Green primary, panels with no outline, and Sea Green, Marigold, Coral, Cerulean and Raspberry for anything shown side by side.
   **Default: `BRAND.md` wins.** Sea Green stands in for teal and there is still no purple. Stage colors keep the intent's meaning but use brand colors (see Design → Stage colors). Panels have no borders.
2. **Sample data and real data share one database.** The intent fills a new database with sample cars, and `npm run seed` wipes it. The company will be entering real data, so a stray `npm run seed` could destroy it.
   **Default:**
   - `npm run seed` refuses to run if the database holds any record that is not sample data, unless it is given `--force`.
   - `npm run seed -- --empty` creates a clean database for real use.
   - Sample rows carry an `is_sample` flag, and a Settings action, "Remove sample data", deletes them.
   - Real work done on a sample car is never deleted. A sample car that someone added a cost, a document, a sale or a lead to, or put in a shipment, is kept as a real car with its whole history. Sample suppliers, customers and shipments that real records still use are kept too. Whatever is kept stops being sample data, so Settings stops offering the removal.
   - Uploaded files are deleted only after the database change is saved.
3. **No sign-in, but real company data.** With no accounts, anyone who can reach the server can read and change everything.
   **Default:** the backend listens on `127.0.0.1` only. Opening it to the office network is a deliberate config change, documented together with this risk. Sign-in comes with Supabase.
   - Binding to `127.0.0.1` doesn't stop the browser, since any website open in it can send requests to the app. So the app answers only requests addressed to `127.0.0.1`, `localhost` or `::1` (`400` otherwise), which blocks DNS rebinding. It accepts a change only from a page on one of those hosts (`403` otherwise).
   - Opening the app to the office network also means adding the machine's address with `AUTOFLOW_ALLOWED_HOSTS`.
4. **Backups.** The SQLite file and the uploaded files are the only copy of the company's data, and a failed disk loses everything.
   **Default:** everything lives in one `data/` folder (gitignored) that holds the database and the uploads. `npm run backup` copies it into a timestamped zip. Settings shows when the last backup was made, and only a completed backup is recorded. If the zip is complete but its time can't be saved, the command says so. Automatic off-site backup is not part of the MVP.
5. **Schema changes after go-live.** Once real data exists, a schema change can't mean "drop and reseed".
   **Default:** use Alembic migrations from day one. They work with SQLAlchemy Core, and the TECH_STACK's "no raw SQL" rule still holds.
6. **Net-of-VAT profit needs an accountant's sign-off.** Used cars in Bosnia and the EU are often sold under a margin scheme, where VAT is charged on the margin and not on the sale price. The model below records a sale's VAT as its own amount, so either scheme can be entered by hand, but the app does not calculate VAT.
   **Default:** VAT amounts are typed in. The accountant checks one sample month before the "profit trusted" goal counts as met.
7. **Offline means bundled fonts.** `BRAND.md` uses Google Fonts, but the app must not depend on the internet.
   **Default:** install the fonts from the `@fontsource` npm packages so they are bundled with the app.
8. **VIN is unknown while a car is being sourced.** A listing may not show the VIN.
   **Default:** VIN is optional in Sourcing and required before a car can move to Purchased. It must be 17 characters (no I, O or Q) and unique across all cars that have not been dropped.
9. **Product name: settled.** The product is called **AutoFlow**. The docs were copied from another project and used an old name, which has been replaced everywhere. The name sits in a single constant in the frontend.
10. **Profit from a kept deposit.** When a deal is cancelled and the deposit is kept, that money is real income but belongs to no sale.
    **Default:** record it on the cancelled sale and show it on the car's timeline. Leave it out of car profit and the dashboard profit total for now.

---

## 1. Scope

The MVP is a local, single-company web app for 1–5 people at a small car importer. It handles fewer than about 300 cars a year. It covers the car pipeline, costs and profit, suppliers, customers and leads, reservations and sales, shipments, documents and photos, a dashboard and settings.

What is out of scope is listed in `intent.md` → "Not in the first version". That covers sign-in, hosting, notifications, VIN decoding, PDFs, a public site, multiple companies, accounting, spreadsheet import, live exchange rates and languages other than English.

---

## 2. Domain rules

### 2.1 Stages

The stages, in order:

| # | Key | Label | Phase |
|---|-----|-------|-------|
| 1 | `sourcing` | Sourcing | Buying |
| 2 | `purchased` | Purchased | Buying |
| 3 | `paid` | Paid | Buying |
| 4 | `awaiting_pickup` | Awaiting pickup | Shipping |
| 5 | `in_transit` | In transit | Shipping |
| 6 | `arrived` | Arrived | Shipping |
| 7 | `customs` | Customs clearance | Clearing |
| 8 | `inspection` | Inspection / homologation | Clearing |
| 9 | `reconditioning` | Reconditioning | Preparing |
| 10 | `listed` | Listed for sale | Selling |
| 11 | `reserved` | Reserved | Selling |
| 12 | `sold` | Sold | Selling |
| 13 | `delivered` | Delivered | Selling |

`dropped` is a separate status. It is only reachable from Sourcing and does not appear on the board.

### 2.2 Moving a car

The backend enforces all of these rules. The frontend only offers moves that are allowed.

- **Forward one step or back one step** are the only ordinary moves. Every move creates a `stage_event` with its time, its from and to stages, and an optional note.
- **Requirements to enter a stage:**
  - Purchased: VIN, make, model, year and supplier are set.
  - Paid: a `purchase` cost exists.
  - Reserved: there is a reservation with a customer, a deposit amount and a date. Moving to Reserved opens the reservation form.
  - Sold: there is a sale price, its VAT amount and a sale date. Moving to Sold opens the sale form, filled in from the reservation.
  - Delivered: a delivery date is set.
- **Moving back:**
  - Sold → Reserved is a correction. It clears the sale price and date and keeps the reservation.
  - Reserved → Listed is the same as cancelling the reservation (see below).
- **Cancel reservation / cancel sale:** this action is available in Reserved and Sold. It moves the car straight to Listed for sale and asks whether the deposit was **kept** or **refunded**. The sale record is marked `cancelled`, not deleted. The stage event has `kind = cancel`.
- **Drop:** this action is available in Sourcing only. It asks for a reason, sets the status to `dropped` and creates a `drop` event. **Restore** puts a dropped car back in Sourcing.
- **Delete:** a car can be deleted only while it is in Sourcing with no costs, documents or sales, and only after a confirmation. Every other car is kept for its history.
- **Shipment lock:** while a car belongs to a shipment whose stage is not Arrived, the car's own stage cannot be changed. The API returns `409` with a message that names the shipment, and the UI shows it as locked.

### 2.3 Shipments

- A shipment's stage is one of Awaiting pickup, In transit or Arrived.
- A car can be added to a shipment only if its stage equals the shipment's stage and the shipment has not arrived. A car belongs to at most one open shipment.
- When a shipment moves one step forward or back, all of its cars move with it in one transaction. Each car gets a stage event with the note "Moved with shipment {reference}".
- Once a shipment has arrived, its cars are no longer locked and move on their own. The shipment can't move back from Arrived if any of its cars has moved past Arrived.
- Removing a car from a shipment leaves the car's stage unchanged.

### 2.4 Stuck

- Each stage has a limit in days, stored in settings. A limit can be empty, which means the stage is never counted as stuck.
- A car is **stuck** when `now − stage_entered_at > limit` for its current stage. "Days in stage" counts whole days.
- Default limits: Sourcing none, Purchased 7, Paid 7, Awaiting pickup 14, In transit 45, Arrived 7, Customs 14, Inspection 21, Reconditioning 21, Listed 60, Reserved 14, Sold 14, Delivered none.

### 2.5 Money

- Every amount is stored as `amount_cents` (an integer), a `currency` (EUR, BAM or USD) and a `rate_to_eur`, a decimal stored as a string with up to 6 decimal places.
  - EUR: the rate is always `1`.
  - BAM: the rate is always `1 / 1.95583`, stored as the fixed peg and never typed in.
  - USD: the rate is required and entered with the amount. It defaults to the last USD rate used. It is never changed afterwards unless the amount itself is edited.
- **Converting to EUR:** each line is converted to EUR cents with `Decimal`, rounded half-up to whole cents. Totals are sums of the converted lines, so one total always comes out the same.
- **Cost categories:** `purchase`, `transport`, `customs_duty`, `vat`, `repair`, `other`. VAT lines carry `vat_reclaimable` (a boolean).
- **Landed cost (EUR)** = the sum of every cost line converted to EUR, leaving out VAT lines where `vat_reclaimable = true`.
- **Net sale (EUR)** = (sale price − sale VAT), converted at the sale's rate.
- **Profit (EUR)** = net sale − landed cost. **Margin** = profit ÷ net sale, shown to one decimal place. Profit exists only for cars in Sold or Delivered.
- **Money tied up** = the total landed cost of every car from Purchased through Reserved that has not been dropped.
- **Profit this month** = the total profit of sales whose `sold_on` date falls in the current calendar month, in the machine's local timezone.
- Every money value goes over the API as `{ "cents": 123450, "currency": "EUR" }`. The frontend formats it as `€1,234.50` / `1,234.50 KM` / `$1,234.50`, always with the currency.
- All totals are worked out by the backend. No total is stored or typed in.

---

## 3. Data model

These are SQLAlchemy Core tables. Every table has `id` (an integer primary key), `created_at` and `updated_at`. Sample rows have `is_sample = true`.

| Table | Columns |
|-------|---------|
| `suppliers` | name, kind (`auction`, `dealer`, `private`), country, contact_name, phone, email, notes |
| `customers` | name, phone, email, city, notes |
| `cars` | vin (nullable, unique among cars that aren't dropped), make, model, year, mileage_km, fuel (`petrol`, `diesel`, `hybrid`, `electric`, `lpg`, `other`), color, location, supplier_id → suppliers, asking_price (cents + currency), stage, stage_entered_at, status (`active`, `dropped`), dropped_reason, notes |
| `stage_events` | car_id, from_stage, to_stage, kind (`move`, `cancel`, `drop`, `restore`), note, shipment_id (nullable), at |
| `costs` | car_id, category, description, amount_cents, currency, rate_to_eur, vat_reclaimable (nullable), incurred_on |
| `sales` | car_id, customer_id, status (`reserved`, `sold`, `cancelled`), deposit (cents, currency, rate), reserved_on, sale_price (cents, currency, rate), sale_vat_cents, sold_on, delivered_on, cancelled_on, deposit_outcome (`kept`, `refunded`), notes. Each car has at most one sale that is not cancelled. |
| `leads` | customer_id, car_id (nullable), status (`new`, `contacted`, `viewing`, `negotiating`, `won`, `lost`), follow_up_on, notes |
| `shipments` | reference, mode (`truck`, `container`), carrier, tracking_number, origin, destination, departed_on, expected_arrival_on, arrived_on, stage, notes |
| `shipment_cars` | shipment_id, car_id (unique while the shipment is open) |
| `documents` | car_id, kind (`photo`, `document`), original_name, stored_name, content_type, size_bytes |
| `settings` | key, value (JSON). Holds `stage_limits`, `last_usd_rate` and `last_backup_at`. |

Uploaded files are saved under `data/uploads/{car_id}/` with random names. Each upload is limited to 20 MB, and only images, PDFs and common office documents are accepted.

---

## 4. API

The API is JSON under `/api`. Errors look like `{ "error": { "code", "message", "fields"? } }`. Rule violations return `409` and validation errors return `422`. List endpoints accept `page`, `page_size` (default 25), `sort` and `order`, and return `{ items, total }`.

| Area | Endpoints |
|------|-----------|
| Dashboard | `GET /dashboard`: counts per stage and per phase (with stuck counts), money tied up, profit this month, cars sold per month for the last 12 months, stuck cars (top 20 by overdue days), follow-ups due |
| Cars | `GET /cars` (`q` matches VIN, make or model; filters `stage`, `make`, `year_from`, `year_to`, `location`, `status`, `stuck`) · `POST /cars` · `GET/PATCH/DELETE /cars/{id}` · `GET /cars/board` (active cars grouped by stage, as cards) |
| Pipeline | `POST /cars/{id}/move` `{to_stage, note}` · `POST /cars/{id}/cancel-sale` `{deposit_outcome, note}` · `POST /cars/{id}/drop` `{reason}` · `POST /cars/{id}/restore` · `GET /cars/{id}/timeline` |
| Costs | `GET/POST /cars/{id}/costs` · `PATCH/DELETE /costs/{id}` · `GET /cars/{id}/financials` (landed cost, breakdown by category, net sale, profit, margin) |
| Sales | `POST /cars/{id}/reserve` · `POST /cars/{id}/sell` · `POST /cars/{id}/deliver` · `PATCH /sales/{id}` |
| Documents | `GET/POST /cars/{id}/documents` (multipart) · `GET /documents/{id}/file` · `DELETE /documents/{id}` |
| Suppliers / customers | full list and CRUD for each. A supplier's detail includes its cars and a customer's detail includes their leads and purchases. Deleting either is blocked while records refer to it. |
| Leads | `GET /leads` (filter by status, overdue follow-ups) · CRUD |
| Shipments | list and CRUD · `POST/DELETE /shipments/{id}/cars/{car_id}` · `POST /shipments/{id}/move` `{to_stage, note}` |
| Settings | `GET/PATCH /settings` · `POST /settings/remove-sample-data` |

Every write that changes more than one row, such as a pipeline move, a sale or a shipment move, runs in a single transaction.

---

## 5. Screens

### Layout

The chosen direction is **Mockup B, "Phases"** (`docs/mockups/autoflow-final.html`). The other mockups (A and C) are kept for reference only.

- **Brand mark:** at the top of the sidebar, a car icon in a 32 px Sea Green rounded square (9 px radius) with a Midnight line icon, followed by the word **AutoFlow** in Instrument Sans 700. There is no letter mark and no gradient.
- **Sidebar** on the left with: Dashboard, Inventory, Pipeline, Shipments, Customers, Leads, Suppliers and, at the bottom, Settings. The Dashboard item carries a Raspberry badge with the number of stuck cars. On phones the sidebar collapses into a top bar with a menu button.
- **Page header:** the page title and a one-line summary on the left. On the right are the global search (VIN, make or model, which jumps straight to a car), the light/dark toggle and **Add car**.
- The content area holds panels.

### Dashboard

The title is a greeting ("Good morning") with the date and the number of cars in the pipeline beneath it.

- **Where the cars are:** one panel with five phase blocks side by side (Buying, Shipping, Clearing, Preparing, Selling). Each block is tinted in its phase color and shows:
  - the phase name;
  - the number of cars, large;
  - a Raspberry "N stuck" badge when any car in the phase is stuck;
  - the count for each of its stages.

  Each block's width follows how many stages it has. Clicking a block opens the Pipeline on that phase.
- **Three stat panels:**
  - **Money tied up (EUR)**, with how many cars it covers.
  - **Profit this month (EUR)**, with the number sold and the average margin.
  - **Sold per month**: a small bar chart of the last 12 months, with the current month highlighted.
- **Stuck cars:** a two-column grid of cards sorted by most overdue. Each card shows the car, its days over the limit ("+11 d"), the stage badge, "days of limit" and the location. Clicking a card opens the car.
- **Follow-ups due:** leads with `follow_up_on` today or earlier. Each shows the customer, the car, a note and when it was due, with overdue items in Raspberry.

### Inventory

- A table with these columns: VIN (mono), make and model, year, stage badge, days in stage, location, landed cost and asking price.
- Search box, filter chips (stage, make, year range, location, stuck only, show dropped), sortable columns and pagination.
- Clicking a row opens the car. The filter state is kept in the URL.

### Pipeline board

- **Phase tabs** run across the top, one for each of the five phases. Each tab shows the phase color dot, the name, a Raspberry stuck count when there is one, and the number of cars. The selected phase is kept in the URL, and the board opens on the phase with the most stuck cars.
- **Lanes:** the board shows the stages of the selected phase as side-by-side lanes. That is 1 to 4 lanes, so every lane fits without scrolling sideways. Each lane header shows the phase dot, the stage name, the count and the stuck limit ("limit 14 d").
- **Cards** show:
  - make, model and year;
  - the last 6 characters of the VIN;
  - the location;
  - days against the limit ("8 / 14 d").

  A stuck card gets a Raspberry outline and Raspberry days.
- **Shipment groups:** in the Shipping lanes, cars that belong to an open shipment are grouped under a header showing the shipment reference and car count. The header has a Cerulean "Mark in transit" / "Mark arrived" button that moves the whole group. Cards in a group say "Moves with its shipment" in place of move buttons.
- **Moves:**
  - Each free card has a Sea Green "{next stage}" button and a muted "Back to {previous stage}" link, so a move takes one click.
  - Cards can also be dragged, but only to the lane next to them.
  - Dragging a card from the last lane onto the next phase's tab moves it into that phase.
  - Dropping on Reserved, Sold or Delivered opens the matching form, and nothing moves until the form is saved.
- **Next phase:** the last lane ends with a hint naming the next phase and how many cars it holds.
- **Phones:** the phase tabs become a scrollable row, and the lanes stack into one column with a stage picker.

### Car detail

- **Header**: make, model and year, the VIN in mono with a copy button, the stage badge, days in stage and the primary action ("Move to {next}"). A menu holds Move back, Cancel reservation/sale, Drop/Restore and Delete.
- **Tabs:**
  - **Overview**: the editable fields, the supplier link and the shipment link.
  - **Timeline**: a vertical list of stage events with time, from and to stages, a note and the kind.
  - **Costs**: a table of cost lines showing each line's original amount and its EUR equivalent, plus an Add cost form. A summary panel shows landed cost, net sale, profit and margin, and profit is shown in Sea Green or Raspberry depending on its sign.
  - **Documents**: a photo grid and a document list, with drag-to-upload.
  - **Sale**: the reservation and sale details, the customer link and the deposit outcome when cancelled.

### Suppliers, customers, leads

- **Suppliers and customers**: list pages with search, and detail pages with their editable fields and related records.
- **Leads**: a list with status, customer, car, follow-up date and an overdue marker. Each lead can be added from a customer or from a car.

### Shipments

- A list showing reference, mode, carrier, stage, car count, departure and expected arrival.
- The detail page has the shipment's fields, its car list with Add car and Remove, and stage buttons ("Mark in transit", "Mark arrived") that move every car.

### Settings

- The stuck limits per stage.
- A note explaining the fixed BAM rate.
- The last USD rate (read only).
- Backup status with instructions.
- Remove sample data, which needs a confirmation and says which sample cars are kept (see concern 2).

### Forms

- Forms validate on the client with the same rules as the server, and server field errors appear next to the fields they belong to.
- **Add car** asks only for make, model, year, supplier, VIN and an optional purchase cost. That keeps the 2-minute goal, and everything else can be filled in later.

---

## 6. Design

The design follows `docs/BRAND.md`, in the direction of Mockup B (see `docs/mockups/autoflow-final.png`). Dark mode was designed first, and light mode uses the same layout with the light tokens.

### Type

- **Instrument Sans** for all UI text, at weight 400 for body and 600 for headings.
- **Instrument Serif** only for the empty-state lines and the app tagline.
- **JetBrains Mono** for VINs, amounts in tables, tracking numbers and IDs, with tabular figures so numbers line up.
- Scale: 13 px for table text, 14 px body, 16 px for panel titles, 24 px for page titles and 32 px for stat-tile numbers.

### Color

| Token | Light | Dark |
|-------|-------|------|
| Page background | `#F0F4F5` | `#04232E` |
| Panel | `#FFFFFF` | `#000000` |
| Ink | Midnight `#073B4C` | Sea Mist `#CDD8DB` |
| Muted ink | Midnight at 65% | Sea Mist at 65% |
| Primary (buttons, focus, active nav) | Sea Green `#06D6A0` with Midnight text | same |
| Info | Cerulean `#118AB2`, white text | same |
| Alert / stuck / negative | Raspberry `#EF476F`, white text | same |
| Sidebar | Midnight `#073B4C` with Sea Mist text | `#000000` with Sea Mist text |

Sea Green, Marigold and Coral are too bright for small text. When used as text they are darkened on light backgrounds (Sea Green → `#04805F`, Marigold → `#9A6A00`, Coral → `#B5482A`) and lightened on dark ones. Every text and background pair must reach WCAG AA contrast.

### Stage colors

Stages are colored by phase, which keeps the intent's meaning while using brand colors:

| Phase | Stages | Color |
|-------|--------|-------|
| Buying | Sourcing, Purchased, Paid | Neutral: Midnight at 12% fill with Midnight text |
| Shipping | Awaiting pickup, In transit, Arrived | Cerulean |
| Clearing | Customs, Inspection | Marigold |
| Preparing | Reconditioning | Coral |
| Selling | Listed, Reserved, Sold, Delivered | Sea Green |
| Stuck (overlay) | any | Raspberry badge |

The badges are pill-shaped, with a 15% tint of the phase color as the fill and the darkened color as the text. Solid fills are kept for chart bars and board column dots.

### Shape and spacing

- Panels have a 12 px radius, **no outline** and a soft shadow (`0 1px 2px rgb(7 59 76 / 6%)`). Dark mode uses no shadow.
- No single-edge borders and no rule across the top of the page. Table rows are separated by alternating row tints, not lines.
- An 8 px spacing grid, with 24 px of padding inside panels and 32 px around the page on a laptop.
- No gradient fills.

### Tone

Plain business English with short labels such as "Add cost", "Move to In transit" and "Mark arrived". No exclamation marks. Errors say what went wrong and what to do, for example "This car is in shipment TR-0142. Move the shipment, or remove the car from it first." Money always shows its currency.

### Responsive and dark mode

- Laptop first, at 1280 px and wider. From 768 px down, the sidebar collapses, tables drop to their key columns and the board shows one column at a time.
- Dark mode follows the system setting by default and can be changed from the toggle, which remembers the choice in localStorage.

---

## 7. Implementation notes

The stack and commands are as described in `docs/TECH_STACK.md`. The libraries chosen are popular and mature:

- **Frontend:**
  - React Router
  - TanStack Query for server state
  - TanStack Table for the tables
  - dnd-kit for the board
  - Recharts for the charts
  - React Hook Form with Zod for forms
  - Tailwind CSS with the brand tokens as theme variables
  - Radix UI primitives for dialogs, menus and tabs
  - `@fontsource/*` for the fonts
- **Backend:**
  - FastAPI
  - Pydantic v2
  - SQLAlchemy Core
  - Alembic
  - uvicorn, bound to `127.0.0.1`
  - Python `Decimal` for all money math
- **Data location:** `data/autoflow.db` and `data/uploads/`. Tests use a temporary data folder.
- **Seed:** about 30 cars spread across every stage, with backdated stage events so that some are stuck. It also creates the costs in all three currencies, 8 suppliers, 15 customers, 12 leads, 3 shipments (one in each shipment stage), 6 sold or delivered cars and 1 cancelled reservation.

---

## 8. Testing

- **Backend (pytest):**
  - Every stage transition rule, including skips being rejected, entry requirements, cancel, drop and restore.
  - The shipment lock and shipment moves.
  - Currency conversion and rounding.
  - Landed cost, profit and margin, checked against hand-worked examples.
  - The stuck calculation.
  - The seed guard, which must refuse to reseed when real data exists.
- **Frontend (Vitest):** money formatting, the allowed-move logic on the board and form validation.
- **End-to-end (Playwright with installed Chrome):**
  - Add a car and record its purchase.
  - Drag a car forward on the board.
  - Reserve, sell and then cancel a sale.
  - Move a shipment and check that its cars move.
  - Check that dashboard figures change after a sale.
  - Use search and filters.
  - Switch to dark mode.

---

## 9. Acceptance criteria

These are taken from the intent's success criteria.

1. From any page, finding a car by VIN, make or model and opening its detail takes no more than 2 interactions.
2. Moving a car to its next stage takes one drag or one click, plus a form only for Reserved, Sold and Delivered.
3. The dashboard shows stock count, money tied up, profit this month and stuck cars without any extra navigation.
4. For every sold car in the seed and in the tests, the profit shown equals the net sale minus the landed cost, calculated by hand to the cent.
5. Adding a car with its supplier, VIN and purchase cost takes one short form, with 6 fields filled in.
6. `npm test` passes, and `npm run seed` refuses to run when real data exists.
