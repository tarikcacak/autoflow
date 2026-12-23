# Pipeline: stages, moves and stuck cars

Part of the [AutoFlow spec](../spec.md).

## Stages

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

`dropped` is a separate status. It is only reachable from Sourcing. Dropped cars leave the board and the dashboard but can still be found by [search](search.md). They are archived, not deleted.

## Moving a car

The backend enforces all of these rules. The frontend only offers moves that are allowed.

- **Forward one step or back one step** are the only ordinary moves. A car cannot skip stages. Every move creates a `stage_event` with its time, its from and to stages, who made it, and an optional note, so each car has a full timeline.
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

## Stuck

- Each stage has a limit in days, stored in settings and editable on the Settings page. A limit can be empty, which means the stage is never counted as stuck.
- A car is **stuck** when `now − stage_entered_at > limit` for its current stage. "Days in stage" counts whole days.
- Default limits: Sourcing none, Purchased 7, Paid 7, Awaiting pickup 14, In transit 45, Arrived 7, Customs 14, Inspection 21, Reconditioning 21, Listed 60, Reserved 14, Sold 14, Delivered none.

## Data model

| Table | Columns |
|-------|---------|
| `stage_events` | car_id, from_stage, to_stage, kind (`move`, `cancel`, `drop`, `restore`), note, shipment_id (nullable), at |

## API

| Area | Endpoints |
|------|-----------|
| Pipeline | `POST /cars/{id}/move` `{to_stage, note}` · `POST /cars/{id}/cancel-sale` `{deposit_outcome, note}` · `POST /cars/{id}/drop` `{reason}` · `POST /cars/{id}/restore` · `GET /cars/{id}/timeline` |

## Pipeline board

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

## Acceptance criteria

- (Criterion 2) Moving a car to its next stage takes one drag or one click, plus a form only for Reserved, Sold and Delivered.
