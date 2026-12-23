# Deals: leads, reservations and sales

Part of the [AutoFlow spec](../spec.md).

The rules for moving a car to Reserved, Sold and Delivered, and for cancelling a reservation or sale, are in [pipeline.md](pipeline.md). The Sale tab is in [cars.md](cars.md).

## Product decisions

- (Decision 10) **A kept deposit is not profit.** When a deal is cancelled and the deposit is kept, it is recorded on the cancelled sale and shown on the car's timeline. It is left out of car profit and the dashboard profit total.

## Sales rules

- A sale's dates must be in order: reservation ≤ sale ≤ delivery.
- Editing a sale (`PATCH /sales/{id}`) checks the sale as a whole with the same rules as reserving and selling.

## Data model

| Table | Columns |
|-------|---------|
| `sales` | car_id, customer_id, status (`reserved`, `sold`, `cancelled`), deposit (cents, currency, rate), reserved_on, sale_price (cents, currency, rate), sale_vat_cents, sold_on, delivered_on, cancelled_on, deposit_outcome (`kept`, `refunded`), notes. Each car has at most one sale that is not cancelled. |
| `leads` | customer_id, car_id (nullable), status (`new`, `contacted`, `viewing`, `negotiating`, `won`, `lost`), follow_up_on, notes |

## API

| Area | Endpoints |
|------|-----------|
| Sales | `GET /cars/{id}/sales` · `POST /cars/{id}/reserve` · `POST /cars/{id}/sell` · `POST /cars/{id}/deliver` · `PATCH /sales/{id}` |
| Leads | `GET /leads` (filter by status, overdue follow-ups) · CRUD |

## Leads screen

- **Leads**: which customer is interested in which car, and when to follow up. A list with status, customer, car, follow-up date and an overdue marker. Each lead can be added from a customer or from a car. Its form shows who added and last changed it, and opens straight from the header search, at `/leads?lead={id}`. If that lead no longer exists, the page says so.
