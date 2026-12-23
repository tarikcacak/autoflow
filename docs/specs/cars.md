# Cars: inventory, car detail and documents

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 8) **VIN is optional while a car is being sourced.** A listing may not show the VIN. It is required before a car can move to Purchased. It must be 17 characters (no I, O or Q) and unique across all cars that have not been dropped.

## Data model

| Table | Columns |
|-------|---------|
| `cars` | vin (nullable, unique among cars that aren't dropped), make, model, year, mileage_km, fuel (`petrol`, `diesel`, `hybrid`, `electric`, `lpg`, `other`), color, location, supplier_id → suppliers, asking_price (cents + currency), stage, stage_entered_at, status (`active`, `dropped`), dropped_reason, notes |
| `documents` | car_id, kind (`photo`, `document`), original_name, stored_name, content_type, size_bytes |

Uploaded files are saved in the private Supabase Storage bucket, in a folder per car, with random names. People reach them only through AutoFlow, signed in, and a file's address doesn't open without a sign-in. Each upload is limited to 20 MB, and only images, PDFs and common office documents are accepted. Each request's transaction carries its file steps: deletions run only after the commit, and an upload's file is removed if the request rolls back.

## API

| Area | Endpoints |
|------|-----------|
| Cars | `GET /cars` (`q` matches VIN, make or model; filters `stage`, `make`, `year_from`, `year_to`, `location`, `status`, `stuck`) · `GET /cars/filters` (the makes and locations to filter by) · `POST /cars` · `GET/PATCH/DELETE /cars/{id}` · `GET /cars/board` (active cars grouped by stage, as cards) |
| Documents | `GET/POST /cars/{id}/documents` (multipart) · `GET /documents/{id}/file` · `DELETE /documents/{id}` |

## Inventory

- A table with these columns: VIN (mono), make and model, year, stage badge, days in stage, location, landed cost and asking price.
- Search box, filter chips (stage, make, year range, location, stuck only, show dropped), sortable columns and pagination.
- Clicking a row opens the car. The filter and sort state is kept in the URL, so it survives a reload.

## Car detail

- **Header**: make, model and year, the VIN in mono with a copy button, the stage badge, days in stage and the primary action ("Move to {next}"). A menu holds Move back, Cancel reservation/sale, Drop/Restore and Delete.
- **Tabs:**
  - **Overview**: the editable fields (VIN, make, model, year, mileage, fuel, colour, location, supplier, asking price), the supplier link, the shipment link, and who added and last changed the car.
  - **Timeline**: a vertical list of stage events with time, from and to stages, a note, the kind and who did it.
  - **Costs**: a table of cost lines showing each line's original amount and its EUR equivalent, and who added and last changed it, plus an Add cost form. A summary panel shows landed cost, net sale, profit and margin, and profit is shown in Sea Green or Raspberry depending on its sign.
  - **Documents**: a photo grid and a document list, with drag-to-upload. Each one shows who added and last changed it.
  - **Sale**: the reservation and sale details, the customer link and the deposit outcome when cancelled, and who added and last changed the sale.

## Add car form

- **Add car** asks only for make, model, year, supplier, VIN and an optional purchase cost. That keeps the 2-minute goal, and everything else can be filled in later.

## Acceptance criteria

- (Criterion 1) From any page, finding a car by VIN, make or model and opening its detail takes no more than 2 interactions.
- (Criterion 5) Adding a car with its supplier, VIN and purchase cost takes one short form, with 6 fields filled in.
- (Criterion 13) An uploaded file still opens after the hosted app restarts.
