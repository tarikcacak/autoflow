# Shipments

Part of the [AutoFlow spec](../spec.md).

## Rules

- A shipment groups several cars into one truck or container load, with carrier, tracking number, departure and arrival dates.
- A shipment's stage is one of Awaiting pickup, In transit or Arrived.
- A car can be added to a shipment only if its stage equals the shipment's stage and the shipment has not arrived. A car belongs to at most one open shipment.
- When a shipment moves one step forward or back, all of its cars move with it in one transaction. Each car gets a stage event with the note "Moved with shipment {reference}". The app writes this note itself, so it is shown in the picked language ("Mit Sendung {reference} bewegt", "Movido con el envío {reference}"), and that includes notes saved before languages were added. The notes "Car added" and "Restored to Sourcing" are shown in the picked language too. Notes are stored in English, and notes people type on a move stay as they were typed.
- Once a shipment has arrived, its cars are no longer locked and move on their own. The shipment can't move back from Arrived if any of its cars has moved past Arrived.
- Removing a car from a shipment leaves the car's stage unchanged.

## Data model

| Table | Columns |
|-------|---------|
| `shipments` | reference, mode (`truck`, `container`), carrier, tracking_number, origin, destination, departed_on, expected_arrival_on, arrived_on, stage, notes |
| `shipment_cars` | shipment_id, car_id (unique while the shipment is open) |

## API

| Area | Endpoints |
|------|-----------|
| Shipments | list and CRUD · `GET /shipments/{id}/candidates` (cars that can be added) · `POST/DELETE /shipments/{id}/cars/{car_id}` · `POST /shipments/{id}/move` `{to_stage, note}` |

## Screens

- A list showing reference, mode, carrier, stage, car count, departure and expected arrival.
- The detail page has the shipment's fields, who added and last changed it, its car list with Add car and Remove, and stage buttons ("Mark in transit", "Mark arrived") that move every car.
