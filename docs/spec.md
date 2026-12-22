# Spec: AutoFlow

This spec describes AutoFlow as it stands today: what it is for, the rules it follows, its data, API, screens and design. It is the source of truth for the product. The stack is described in `docs/TECH_STACK.md` and the brand in `docs/BRAND.md`; where this spec turns the brand into concrete tokens (§6), this spec is what the app follows.

Every change to the product updates this spec, so that it always describes the whole product and not just the latest change.

---

## Why AutoFlow exists

A car import/export company buys cars (from auctions, dealers and private sellers, often abroad), ships them, clears customs, prepares them and sells them to customers. Without AutoFlow that journey is tracked in spreadsheets, chats and people's heads, so it is hard to answer simple questions:

- Where is this car right now, and what is it waiting on?
- Which cars are stuck, and for how long?
- How much has this car really cost us, and did we make money on it?
- Who is interested in which car, and who bought what?

AutoFlow gives every car one record that follows it from the moment it is found to the moment it is delivered to a customer, with its costs, documents, shipping and buyer attached.

## Who uses it

- **Owner / manager**: wants the big picture: stock, money tied up, profit, stuck cars.
- **Purchasing / logistics**: adds cars, records purchases and costs, tracks shipments and customs.
- **Sales**: manages customers and leads, reserves and sells cars.

Everyone sees everything: there is no sign-in yet.

**This is for a real company.** A small import/export business uses it with real data. Expect fewer than about 300 cars a year and 1–5 people using it.

## Constraints

- **Runs locally and offline.** It runs on one office machine and does not depend on the internet or any outside service.
- **English, German and Spanish.** Every label and message is available in all three languages. English is the default, and the user picks the language in the page header (see §5 → Language).

## What success looks like

- Anyone can find any car and see its stage, location, costs and history in a few seconds.
- Moving a car to its next stage takes one drag or one click.
- The owner can see stock value, profit and stuck cars without opening a spreadsheet.
- The profit shown for a sold car matches its recorded costs and sale price exactly.
- Adding a new car with its purchase cost takes under 2 minutes.

Once the company is using it:

- **Spreadsheets retired.** Within about a month, the team tracks every new car only in the app.
- **Daily stuck review.** The owner checks the stuck-cars list every day to chase problems.
- **Profit trusted.** For a sample month, per-car profit matches the accountant's figures.

---

## Product decisions

These shape the whole product. Each one is settled and the rest of this spec follows it.

1. **The look comes from `BRAND.md`.** Midnight and Sea Mist as the base, Sea Green as the primary colour, panels with no outline, and no purple anywhere. Stage colours are grouped by phase using brand colours (see §6 → Stage colours).
2. **Sample data and real data share one database, and real data is protected.**
   - A new database is filled with realistic sample data, so the app is useful to explore from the first run.
   - `npm run seed` refuses to run if the database holds any record that is not sample data, unless it is given `--force`.
   - `npm run seed -- --empty` creates a clean database for real use.
   - Sample rows carry an `is_sample` flag, and a Settings action, "Remove sample data", deletes them.
   - Real work done on a sample car is never deleted. A sample car that someone added a cost, a document, a sale or a lead to, or put in a shipment, is kept as a real car with its whole history. Sample suppliers, customers and shipments that real records still use are kept too. Whatever is kept stops being sample data, so Settings stops offering the removal.
   - Uploaded files are deleted only after the database change is saved.
3. **No sign-in, so the app only talks to this machine.** With no accounts, anyone who can reach the server can read and change everything.
   - The backend listens on `127.0.0.1` only. Opening it to the office network is a deliberate config change, documented together with this risk in `docs/STATUS.md`.
   - Binding to `127.0.0.1` doesn't stop the browser, since any website open in it can send requests to the app. So the app answers only requests addressed to `127.0.0.1`, `localhost` or `::1` (`400` otherwise), which blocks DNS rebinding. It accepts a change only from a page on one of those hosts (`403` otherwise).
   - Opening the app to the office network also means adding the machine's address with `AUTOFLOW_ALLOWED_HOSTS`.
4. **Backups.** The SQLite file and the uploaded files are the only copy of the company's data. Everything lives in one `data/` folder (gitignored) that holds the database and the uploads. `npm run backup` copies it into a timestamped zip. The zip is written under a temporary name and renamed when complete, and only then is the backup time recorded. Settings shows when the last backup was made. If the zip is complete but its time can't be saved, the command says so and keeps the zip. A failure prints a plain message and leaves no partial zip. Automatic off-site backup is not offered.
5. **Schema changes never mean "drop and reseed".** Schema changes go through Alembic migrations, which work with SQLAlchemy Core, so the "no raw SQL" rule still holds. The app runs migrations at start.
6. **VAT is typed in, not calculated.** Used cars in Bosnia and the EU are often sold under a margin scheme, where VAT is charged on the margin and not on the sale price. A sale's VAT is recorded as its own amount, so either scheme can be entered by hand. The "profit trusted" goal counts as met only once the accountant has checked one sample month.
7. **Offline means bundled fonts.** The fonts come from the `@fontsource` npm packages and are bundled with the app. There are no CDN links.
8. **VIN is optional while a car is being sourced.** A listing may not show the VIN. It is required before a car can move to Purchased. It must be 17 characters (no I, O or Q) and unique across all cars that have not been dropped.
9. **The product is called AutoFlow.** The name sits in a single constant in the frontend.
10. **A kept deposit is not profit.** When a deal is cancelled and the deposit is kept, it is recorded on the cancelled sale and shown on the car's timeline. It is left out of car profit and the dashboard profit total.
11. **The language is a choice made in each browser, and it changes only words and formats.** It is kept in the browser's localStorage, not in the database, so two people on different browsers can each use their own language. Changing it never changes stored data, the currency of any amount, or where anything sits on the page.

---

## 1. Scope

AutoFlow is a local, single-company web app. It covers the car pipeline, costs and profit, suppliers, customers and leads, reservations and sales, shipments, documents and photos, a dashboard and settings.

Not part of the product today:

- Sign-in, user accounts and roles (planned, with Supabase)
- Hosted database and file storage (planned, with Supabase)
- Deployment (planned, on Render)
- Email or push notifications
- VIN decoding from an outside service
- Generating invoices or contracts as PDFs
- A public "cars for sale" website or a customer portal
- Several companies in one app
- Accounting or tax reporting beyond per-car costs and profit
- Importing the company's existing spreadsheets
- Live exchange rates from an outside service
- Languages other than English, German and Spanish
- Picking the language from the device or browser settings
- Translating data people type in, such as names, notes, descriptions and drop reasons. The sample data's text is data too, so it stays in English.
- Translating the terminal output of `npm run seed` and `npm run backup`

---

## 2. Domain rules

### 2.1 Stages

Every car is always in exactly one stage. The stages, in order:

| # | Key | Label | German | Spanish | Phase |
|---|-----|-------|--------|---------|-------|
| 1 | `sourcing` | Sourcing | Beschaffung | Búsqueda | Buying |
| 2 | `purchased` | Purchased | Gekauft | Comprado | Buying |
| 3 | `paid` | Paid | Bezahlt | Pagado | Buying |
| 4 | `awaiting_pickup` | Awaiting pickup | Wartet auf Abholung | Pendiente de recogida | Shipping |
| 5 | `in_transit` | In transit | Unterwegs | En tránsito | Shipping |
| 6 | `arrived` | Arrived | Angekommen | Recibido | Shipping |
| 7 | `customs` | Customs clearance | Zollabfertigung | Despacho de aduanas | Clearing |
| 8 | `inspection` | Inspection / homologation | Prüfung / Homologation | Inspección / homologación | Clearing |
| 9 | `reconditioning` | Reconditioning | Aufbereitung | Reacondicionamiento | Preparing |
| 10 | `listed` | Listed for sale | Zum Verkauf | En venta | Selling |
| 11 | `reserved` | Reserved | Reserviert | Reservado | Selling |
| 12 | `sold` | Sold | Verkauft | Vendido | Selling |
| 13 | `delivered` | Delivered | Ausgeliefert | Entregado | Selling |

The phases are Buying (Einkauf, Compra), Shipping (Transport, Transporte), Clearing (Verzollung, Aduana), Preparing (Vorbereitung, Preparación) and Selling (Verkauf, Venta). The keys never change with the language. Only the labels shown on screen do.

`dropped` is a separate status. It is only reachable from Sourcing. Dropped cars leave the board and the dashboard but can still be found by search. They are archived, not deleted.

### 2.2 Moving a car

The backend enforces all of these rules. The frontend only offers moves that are allowed.

- **Forward one step or back one step** are the only ordinary moves. A car cannot skip stages. Every move creates a `stage_event` with its time, its from and to stages, and an optional note, so each car has a full timeline.
- **Requirements to enter a stage:**
  - Purchased: VIN, make, model, year and supplier are set.
  - Paid: a `purchase` cost exists.
  - Reserved: there is a reservation with a customer, a deposit amount and a date. Moving to Reserved opens the reservation form.
  - Sold: there is a sale price, its VAT amount and a sale date. Moving to Sold opens the sale form, filled in from the reservation.
  - Delivered: a delivery date is set.
- **Keeping the purchase cost:** a car past Purchased must keep a purchase cost. Deleting its last one, or changing its category, is refused.
- **Moving back:**
  - Sold → Reserved is a correction. It clears the sale price and date and keeps the reservation.
  - Reserved → Listed is the same as cancelling the reservation (see below), so it asks whether the deposit was kept or refunded.
- **Cancel reservation / cancel sale:** this action is available in Reserved and Sold. It moves the car straight to Listed for sale and asks whether the deposit was **kept** or **refunded**. The sale record is marked `cancelled`, not deleted. The stage event has `kind = cancel`.
- **Drop:** this action is available in Sourcing only. It asks for a reason, sets the status to `dropped` and creates a `drop` event. **Restore** puts a dropped car back in Sourcing.
- **Delete:** a car can be deleted only while it is in Sourcing with no costs, documents or sales, and only after a confirmation. Every other car is kept for its history.
- **Shipment lock:** while a car belongs to a shipment whose stage is not Arrived, the car's own stage cannot be changed. The API returns `409` with a message that names the shipment, and the UI shows it as locked. To move it on its own, remove it from the shipment first.

### 2.3 Shipments

- A shipment groups several cars into one truck or container load, with carrier, tracking number, departure and arrival dates.
- A shipment's stage is one of Awaiting pickup, In transit or Arrived.
- A car can be added to a shipment only if its stage equals the shipment's stage and the shipment has not arrived. A car belongs to at most one open shipment.
- When a shipment moves one step forward or back, all of its cars move with it in one transaction. Each car gets a stage event with the note "Moved with shipment {reference}". The app writes this note itself, so it is shown in the picked language ("Mit Sendung {reference} bewegt", "Movido con el envío {reference}"), and that includes notes saved before languages were added. The notes "Car added" and "Restored to Sourcing" and the deal-cancel notes ("Reservation cancelled, deposit kept.", "Sale cancelled, deposit refunded." and the other two combinations) are shown in the picked language too. The shipment note stays translated after the shipment is deleted. Notes are stored in English, each event remembers which app note it carries, and notes people type on a move stay exactly as they were typed, even when they match an app note word for word.
- Once a shipment has arrived, its cars are no longer locked and move on their own. The shipment can't move back from Arrived if any of its cars has moved past Arrived.
- Removing a car from a shipment leaves the car's stage unchanged.

### 2.4 Stuck

- Each stage has a limit in days, stored in settings and editable on the Settings page. A limit can be empty, which means the stage is never counted as stuck.
- A car is **stuck** when `now − stage_entered_at > limit` for its current stage. "Days in stage" counts whole days.
- Default limits: Sourcing none, Purchased 7, Paid 7, Awaiting pickup 14, In transit 45, Arrived 7, Customs 14, Inspection 21, Reconditioning 21, Listed 60, Reserved 14, Sold 14, Delivered none.

### 2.5 Money

- Every amount is stored as `amount_cents` (an integer), a `currency` (EUR, BAM or USD) and a `rate_to_eur`, a decimal stored as a string with up to 6 decimal places.
  - EUR: the rate is always `1`.
  - BAM: the rate is always `1 / 1.95583`, stored as the fixed peg and never typed in.
  - USD: the rate is required and entered with the amount. It defaults to the last USD rate used. It is never changed afterwards unless the amount itself is edited, so old totals never change when rates change.
- **EUR is the reporting currency.** Each cost and sale keeps its original currency, but landed cost, profit, margin and every dashboard total are shown in EUR.
- **Converting to EUR:** each line is converted to EUR cents with `Decimal`, rounded half-up to whole cents. Totals are sums of the converted lines, so one total always comes out the same. Floats are never used for money.
- **Cost categories:** `purchase`, `transport`, `customs_duty`, `vat`, `repair`, `other`. VAT lines carry `vat_reclaimable` (a boolean).
- **Landed cost (EUR)** = the sum of every cost line converted to EUR, leaving out VAT lines where `vat_reclaimable = true`.
- **Net sale (EUR)** = (sale price − sale VAT), converted at the sale's rate. Sale VAT must be below the sale price.
- **Profit (EUR)** = net sale − landed cost. **Margin** = profit ÷ net sale, shown to one decimal place. Profit exists only for cars in Sold or Delivered.
- **Money tied up** = the total landed cost of every car from Purchased through Reserved that has not been dropped.
- **Profit this month** = the total profit of sales whose `sold_on` date falls in the current calendar month, in the machine's local timezone.
- Every money value goes over the API as `{ "cents": 123450, "currency": "EUR" }`. The frontend formats it in the chosen language, always with the amount's own currency:

  | Language | EUR | BAM | USD |
  |----------|-----|-----|-----|
  | English | `€1,234.50` · `€12,345.50` | `1,234.50 KM` | `$1,234.50` |
  | German | `1.234,50 €` · `12.345,50 €` | `1.234,50 KM` | `1.234,50 $` |
  | Spanish | `1234,50 €` · `12.345,50 €` | `1234,50 KM` | `1234,50 US$` |

  Each language follows its own country's standard. Spanish groups thousands only from five digits up, so four-digit amounts have no dot.

  Amount fields in forms take amounts written the same way: `1234.50` or `1,234.50` in English, `1234,50` or `1.234,50` in German, and `1234,50` or `12.345,50` in Spanish. In German and Spanish the comma is the decimal separator and the dot only groups thousands, so `1.234` means one thousand two hundred and thirty-four. In English the dot is the decimal point and the comma only groups thousands, so `12500,5` is not accepted. Rates such as the USD rate take a dot or a comma as the decimal point in every language. The value sent to the API is the same in every language. The language never converts an amount into another currency.
- All totals are worked out by the backend. No total is stored or typed in.

### 2.6 Sales

- A sale's dates must be in order: reservation ≤ sale ≤ delivery.
- Editing a sale (`PATCH /sales/{id}`) checks the sale as a whole with the same rules as reserving and selling.

---

## 3. Data model

These are SQLAlchemy Core tables. Every table has `id` (an integer primary key), `created_at` and `updated_at`. Sample rows have `is_sample = true`.

| Table | Columns |
|-------|---------|
| `suppliers` | name, kind (`auction`, `dealer`, `private`), country, contact_name, phone, email, notes |
| `customers` | name, phone, email, city, notes |
| `cars` | vin (nullable, unique among cars that aren't dropped), make, model, year, mileage_km, fuel (`petrol`, `diesel`, `hybrid`, `electric`, `lpg`, `other`), color, location, supplier_id → suppliers, asking_price (cents + currency), stage, stage_entered_at, status (`active`, `dropped`), dropped_reason, notes |
| `stage_events` | car_id, from_stage, to_stage, kind (`move`, `cancel`, `drop`, `restore`), note, shipment_id (nullable), app_note and app_note_args (the English template and arguments of the note the app wrote, nullable), at |
| `costs` | car_id, category, description, amount_cents, currency, rate_to_eur, vat_reclaimable (nullable), incurred_on |
| `sales` | car_id, customer_id, status (`reserved`, `sold`, `cancelled`), deposit (cents, currency, rate), reserved_on, sale_price (cents, currency, rate), sale_vat_cents, sold_on, delivered_on, cancelled_on, deposit_outcome (`kept`, `refunded`), notes. Each car has at most one sale that is not cancelled. |
| `leads` | customer_id, car_id (nullable), status (`new`, `contacted`, `viewing`, `negotiating`, `won`, `lost`), follow_up_on, notes |
| `shipments` | reference, mode (`truck`, `container`), carrier, tracking_number, origin, destination, departed_on, expected_arrival_on, arrived_on, stage, notes |
| `shipment_cars` | shipment_id, car_id (unique while the shipment is open) |
| `documents` | car_id, kind (`photo`, `document`), original_name, stored_name, content_type, size_bytes |
| `settings` | key, value (JSON). Holds `stage_limits`, `last_usd_rate` and `last_backup_at`. |

Uploaded files are saved under `data/uploads/{car_id}/` with random names. Each upload is limited to 20 MB, and only images, PDFs and common office documents are accepted. Each request's transaction carries its file steps: deletions run only after the commit, and an upload's file is removed if the request rolls back.

---

## 4. API

The API is JSON under `/api`. Errors look like `{ "error": { "code", "message", "fields"? } }`. Rule violations return `409` and validation errors return `422`. The frontend sends the chosen language with every request in the `Accept-Language` header (`en`, `de` or `es`). The backend writes error messages, field messages and stage labels in that language, and falls back to English when the header is missing or names another language. Error `code`s, stage keys and every other value stay the same in every language. List endpoints accept `page`, `page_size` (default 25), `sort` and `order`, and return `{ items, total }`.

| Area | Endpoints |
|------|-----------|
| Health | `GET /health` |
| Dashboard | `GET /dashboard`: counts per stage and per phase (with stuck counts), money tied up, profit this month, cars sold per month for the last 12 months, stuck cars (top 20 by overdue days), follow-ups due (most overdue first) |
| Cars | `GET /cars` (`q` matches VIN, make or model; filters `stage`, `make`, `year_from`, `year_to`, `location`, `status`, `stuck`) · `GET /cars/filters` (the makes and locations to filter by) · `POST /cars` · `GET/PATCH/DELETE /cars/{id}` · `GET /cars/board` (active cars grouped by stage, as cards) |
| Pipeline | `POST /cars/{id}/move` `{to_stage, note}` · `POST /cars/{id}/cancel-sale` `{deposit_outcome, note}` · `POST /cars/{id}/drop` `{reason}` · `POST /cars/{id}/restore` · `GET /cars/{id}/timeline` |
| Costs | `GET/POST /cars/{id}/costs` · `PATCH/DELETE /costs/{id}` · `GET /cars/{id}/financials` (landed cost, breakdown by category, net sale, profit, margin) |
| Sales | `GET /cars/{id}/sales` · `POST /cars/{id}/reserve` · `POST /cars/{id}/sell` · `POST /cars/{id}/deliver` · `PATCH /sales/{id}` |
| Documents | `GET/POST /cars/{id}/documents` (multipart) · `GET /documents/{id}/file` · `DELETE /documents/{id}` |
| Suppliers / customers | full list and CRUD for each. A supplier's detail includes its cars and a customer's detail includes their leads and purchases. Deleting either is blocked while records refer to it. |
| Leads | `GET /leads` (filter by status, overdue follow-ups) · CRUD |
| Shipments | list and CRUD · `GET /shipments/{id}/candidates` (cars that can be added) · `POST/DELETE /shipments/{id}/cars/{car_id}` · `POST /shipments/{id}/move` `{to_stage, note}` |
| Settings | `GET/PATCH /settings` · `POST /settings/remove-sample-data` |

Every request runs in a single transaction, so a write that changes more than one row, such as a pipeline move, a sale or a shipment move, is all-or-nothing. The transaction commits before the response is sent, so the client's next request always sees the change.

When the frontend has been built (`npm run build`), the backend also serves the app itself.

---

## 5. Screens

### Layout

The layout follows **Mockup B, "Phases"** (`docs/mockups/autoflow-final.html`). The other mockups (A and C) are kept for reference only.

- **Brand mark:** at the top of the sidebar, a car icon in a 32 px Sea Green rounded square (9 px radius) with a Midnight line icon, followed by the word **AutoFlow** in Instrument Sans 700. There is no letter mark and no gradient.
- **Sidebar** on the left with: Dashboard, Inventory, Pipeline, Shipments, Customers, Leads, Suppliers and, at the bottom, Settings. The Dashboard item carries a Raspberry badge with the number of stuck cars. On phones the sidebar collapses into a top bar with a menu button.
- **Page header:** the page title and a one-line summary on the left. On the right are the global search (VIN, make or model, which jumps straight to a car), the language picker, the light/dark toggle and **Add car**.
- The content area holds panels.

### Language

- **Language picker:** a dropdown in the page header, just before the light/dark toggle, on every page. It lists each language in its own words: **English**, **Deutsch** and **Español**. It has the same 38 px height as the other header controls and shows the current language. On phones it stays beside the light/dark toggle in the page header.
- **Instant change:** picking a language updates every word on the page at once, without a reload, and keeps the page, its filters, open dialogs and anything typed into a form. An amount being typed is rewritten in the new language's number style (`15000.50` becomes `15000,50`). Error messages the app writes itself change language at once. Error messages already sent by the server are cleared, because they were written in the old language, and come back in the new one on the next save. Data already loaded from the server, such as stage labels, is fetched again in the new language.
- **Remembered:** the choice is saved in localStorage and used again after a reload. With nothing saved, the app is in English. It does not read the device or browser language.
- **What changes:** every label, button, heading, placeholder, empty state, tooltip, error and confirmation, the stage, phase, cost category, fuel, lead status and shipment mode names, the page titles and the browser tab title. Dates, month names and numbers follow the language (for example `22 Dec 2026` / `22. Dez. 2026` / `22 dic 2026`). The page's `lang` attribute follows the language, so screen readers read it correctly.
- **What stays:** data people typed in, including the notes they type on a move, VINs, references, tracking numbers, the currency of every amount and the product name AutoFlow.
- **Layout:** every element stays where it is in English. Where a German or Spanish text is longer, the element makes room for it: it wraps onto a second line or the control grows, and text never overflows, overlaps or is cut off at 1280 px or on a phone.

### Dashboard

The title is a greeting ("Good morning", "Guten Morgen", "Buenos días") with the date and the number of cars in the pipeline beneath it.

- **Where the cars are:** one panel with five phase blocks side by side (Buying, Shipping, Clearing, Preparing, Selling). Each block is tinted in its phase colour and shows:
  - the phase name;
  - the number of cars, large;
  - a Raspberry "N stuck" badge when any car in the phase is stuck;
  - the count for each of its stages.

  Each block's width follows how many stages it has. Clicking a block opens the Pipeline on that phase.
- **Three stat panels:**
  - **Money tied up (EUR)**, with how many cars it covers.
  - **Profit this month (EUR)**, with the number sold and the average margin.
  - **Sold per month**: a small bar chart of the last 12 months, 36 px tall, with the current month highlighted.
- **Stuck cars:** a two-column grid of cards sorted by most overdue. Each card shows the car, its days over the limit ("+11 d"), the stage badge and "days of limit" on one line, and the location on the line below. When a long stage name leaves no room, the days move under the badge rather than overflow. Clicking a card opens the car.
- **Follow-ups due:** leads with `follow_up_on` today or earlier, most overdue first. Each shows the customer, the car (or the lead's note when it has no car), a note and when it was due, with overdue items in Raspberry.

### Inventory

- A table with these columns: VIN (mono), make and model, year, stage badge, days in stage, location, landed cost and asking price.
- Search box, filter chips (stage, make, year range, location, stuck only, show dropped), sortable columns and pagination.
- Clicking a row opens the car. The filter and sort state is kept in the URL, so it survives a reload.

### Pipeline board

- **Phase tabs** run across the top, one for each of the five phases. Each tab shows the phase colour dot, the name, a Raspberry stuck count when there is one, and the number of cars. The selected phase is kept in the URL, and the board opens on the phase with the most stuck cars.
- **Lanes:** the board shows the stages of the selected phase as side-by-side lanes. That is 1 to 4 lanes, so every lane fits without scrolling sideways. Lanes reach the bottom of the window. Each lane header shows the phase dot, the stage name, the count and the stuck limit ("limit 14 d").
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
- **Next phase:** the last lane ends with a hint at the bottom naming the next phase and how many cars it holds.
- **Phones:** the phase tabs become a scrollable row, and the lanes stack into one column with a stage picker.

### Car detail

- **Header**: make, model and year, the VIN in mono with a copy button, the stage badge, days in stage and the primary action ("Move to {next}"). A menu holds Move back, Cancel reservation/sale, Drop/Restore and Delete.
- **Tabs:**
  - **Overview**: the editable fields (VIN, make, model, year, mileage, fuel, colour, location, supplier, asking price), the supplier link and the shipment link.
  - **Timeline**: a vertical list of stage events with time, from and to stages, a note and the kind.
  - **Costs**: a table of cost lines showing each line's original amount and its EUR equivalent, plus an Add cost form. A summary panel shows landed cost, net sale, profit and margin, and profit is shown in Sea Green or Raspberry depending on its sign.
  - **Documents**: a photo grid and a document list, with drag-to-upload.
  - **Sale**: the reservation and sale details, the customer link and the deposit outcome when cancelled.

### Suppliers, customers, leads

- **Suppliers and customers**: list pages with search, and detail pages with their editable fields and related records.
- **Leads**: which customer is interested in which car, and when to follow up. A list with status, customer, car, follow-up date and an overdue marker. Each lead can be added from a customer or from a car.

### Shipments

- A list showing reference, mode, carrier, stage, car count, departure and expected arrival.
- The detail page has the shipment's fields, its car list with Add car and Remove, and stage buttons ("Mark in transit", "Mark arrived") that move every car.

### Settings

- The stuck limits per stage.
- A note explaining the fixed BAM rate.
- The last USD rate (read only).
- Backup status with instructions.
- Remove sample data, which needs a confirmation and says which sample records are kept because they hold real work (see product decision 2).

### Forms

- Forms validate on the client with the same rules as the server, and server field errors appear next to the fields they belong to.
- Form controls share one fixed height (38 px), so inputs, selects and date fields line up.
- **Add car** asks only for make, model, year, supplier, VIN and an optional purchase cost. That keeps the 2-minute goal, and everything else can be filled in later.

---

## 6. Design

The design follows `docs/BRAND.md`, in the direction of Mockup B (see `docs/mockups/autoflow-final.png`). Dark mode was designed first, and light mode uses the same layout with the light tokens.

### Type

- **Instrument Sans** for all UI text, at weight 400 for body and 600 for headings.
- **Instrument Serif** only for the empty-state lines and the app tagline.
- **JetBrains Mono** for VINs, amounts in tables, tracking numbers and IDs, with tabular figures so numbers line up.
- The root font size is 16 px, so spacing follows the 8 px grid. Scale: 13 px for table text, 14 px body (set on `body`, with the font's normal line height; paragraphs use 1.45), 16 px for panel titles, 24 px for page titles and 30 px for stat-tile numbers.

### Colour

| Token | Light | Dark |
|-------|-------|------|
| Page background | `#F0F4F5` | `#04232E` |
| Panel | `#FFFFFF` | `#000000` |
| Ink | Midnight `#073B4C` | Sea Mist `#CDD8DB` |
| Muted ink | Midnight at 72% | Sea Mist at 72% |
| Primary (buttons, focus, active nav) | Sea Green `#06D6A0` with Midnight text | same |
| Info | Cerulean, white text on `#0F7EA3` | same |
| Alert / stuck / negative | Raspberry, white text on `#CF3D60` | same |
| Sidebar | Midnight `#073B4C` with Sea Mist text | `#000000` with Sea Mist text |

Every text and background pair reaches WCAG AA contrast, and a test checks every pair (`frontend/src/lib/contrast.test.ts`). That is why:

- Cerulean `#118AB2` and Raspberry `#EF476F` are slightly darker (`#0F7EA3`, `#CF3D60`) where they are filled behind white text. With white text the exact brand colours reach only 3.96:1 and 3.62:1. Outlines, dots and chart bars keep the exact brand colours.
- Sea Green, Marigold and Coral are too bright for small text. When used as text they are darkened on light backgrounds and lightened on dark ones. The phase text colours on light backgrounds are Clearing `#7A5400`, Preparing `#A13C1D` and Selling `#036B50`.

### Stage colours

Stages are coloured by phase:

| Phase | Stages | Colour |
|-------|--------|--------|
| Buying | Sourcing, Purchased, Paid | Neutral: Midnight at 12% fill with Midnight text |
| Shipping | Awaiting pickup, In transit, Arrived | Cerulean |
| Clearing | Customs, Inspection | Marigold |
| Preparing | Reconditioning | Coral |
| Selling | Listed, Reserved, Sold, Delivered | Sea Green |
| Stuck (overlay) | any | Raspberry badge |

The badges are pill-shaped, with a 15% tint of the phase colour as the fill and the darkened colour as the text. Solid fills are kept for chart bars and board column dots.

### Shape and spacing

- Panels have a 14 px radius, **no outline** and a soft two-layer shadow (`0 1px 2px rgb(7 59 76 / 6%), 0 4px 16px rgb(7 59 76 / 4%)`). Dark mode uses no shadow.
- No single-edge borders and no rule across the top of the page. Table rows are separated by alternating row tints, not lines.
- An 8 px spacing grid, with 24 px of padding inside panels and 28 px above and below and 36 px to the sides of the page on a laptop.
- No gradient fills.

### Tone

Plain business language with short labels such as "Add cost", "Move to In transit" and "Mark arrived". No exclamation marks. Errors say what went wrong and what to do, for example "This car is in shipment TR-0142. Move the shipment, or remove the car from it first." Money always shows its currency.

German and Spanish follow the same tone: plain, short and down to earth, written as a native business user would say it, not translated word for word. When a message speaks to the user, German uses the formal "Sie" and Spanish the formal "usted". Short button labels use the infinitive in both ("Kosten hinzufügen", "Añadir coste", "Nach Unterwegs verschieben", "Mover a En tránsito").

### Responsive and dark mode

- Laptop first, at 1280 px and wider, and usable on a phone. From 768 px down, the sidebar collapses, tables drop to their key columns and the board shows one column at a time.
- Dark mode follows the system setting by default and can be changed from the toggle, which remembers the choice in localStorage.

---

## 7. Implementation notes

The stack and commands are as described in `docs/TECH_STACK.md`. The libraries are popular and mature:

- **Frontend:**
  - React Router
  - TanStack Query for server state
  - TanStack Table v8 for the tables (v9 has a new, less settled API)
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
  - Alembic (`backend/migrations/`)
  - uvicorn, bound to `127.0.0.1`
  - Python `Decimal` for all money math
- **Where the rules live:** the stage rules in `backend/app/stages.py` and the services, and the money rules in `backend/app/money.py`. The frontend asks the API which moves are allowed. "Now" is injected into the services, so tests can freeze the clock.
- **Data location:** `data/autoflow.db` and `data/uploads/`. `AUTOFLOW_DATA_DIR` points it at another folder. Tests use a temporary data folder and never touch `data/`.
- **Seed:** about 34 cars spread across every stage, with backdated stage events so that some are stuck. It also creates costs in all three currencies, 8 suppliers, 15 customers, 12 leads, 3 shipments (one in each shipment stage), 6 sold or delivered cars and 1 cancelled reservation. With only 6 sold cars, the "Sold per month" chart is sparse.

---

## 8. Testing

`npm test` runs all three suites, even when an earlier one fails, prints a PASS/FAIL summary per suite and exits non-zero if any test fails (`scripts/test-all.mjs`). It needs nothing else running.

- **Backend (pytest):**
  - Money: EUR, the BAM peg and USD rates. Rounding is half-up per line, and totals equal the sum of the lines.
  - Landed cost leaves out reclaimable VAT. Profit and margin are checked against hand-worked examples.
  - Every stage transition rule, including skips being rejected, entry requirements, cancel, drop, restore and delete.
  - The shipment lock and shipment moves.
  - The stuck calculation, with the clock frozen.
  - Dashboard counts, money tied up, profit this month by `sold_on`, and sold per month.
  - VIN format and uniqueness.
  - The seed guard, `--force` and `--empty`.
  - Remove sample data, including keeping sample records that hold real work.
  - Backups, including failures.
  - The host and origin checks.
  - Sale edits keep the selling rules.
  - Error messages, field messages and stage labels come back in the language named by `Accept-Language`, and in English when it is missing or unknown. Every backend message exists in all three languages.
- **Frontend (Vitest):** money, number and date formatting in each language, next and previous stages and the allowed moves (including the shipment lock), phase grouping and stuck badges, form validation (including amounts typed with a decimal comma), the theme toggle, the language picker and its saved choice, every translation key existing in all three languages, and the colour contrast of every token pair.
- **End-to-end (Playwright with installed Chrome, temporary data):**
  - Add a car with its purchase cost, then find it by VIN with search.
  - Move a car with its button, and drag one to the next lane.
  - A skip, or moving a locked shipment car, is not offered.
  - Reserve, sell and then cancel a sale.
  - Move a shipment and check that its cars move.
  - Check that dashboard figures change after a sale.
  - A stuck car shows on the dashboard and on the board.
  - Inventory search, filters and sorting, which survive a reload.
  - Dark and light mode.
  - The language picker: switching to German and Spanish changes the page at once without a reload, the choice is still in place after a reload, and English is used when nothing is saved.
  - Layout measurements against the mockup (`e2e/design.spec.ts`).

---

## 9. Acceptance criteria

1. From any page, finding a car by VIN, make or model and opening its detail takes no more than 2 interactions.
2. Moving a car to its next stage takes one drag or one click, plus a form only for Reserved, Sold and Delivered.
3. The dashboard shows stock count, money tied up, profit this month and stuck cars without any extra navigation.
4. For every sold car in the seed and in the tests, the profit shown equals the net sale minus the landed cost, calculated by hand to the cent.
5. Adding a car with its supplier, VIN and purchase cost takes one short form, with 6 fields filled in.
6. `npm test` passes, and `npm run seed` refuses to run when real data exists.
7. From any page, switching between English, German and Spanish takes one pick in the header dropdown. Every word on the page changes at once, nothing moves or overflows, and the choice survives a reload.
