# Search

Part of the [AutoFlow spec](../spec.md).

## Header search

The search box in the page header finds any car, shipment, customer, supplier or lead from every page.

- Results appear while typing, from two characters on, in a list under the box. The box takes up to 200 characters.
- They are grouped by type under a small heading, in this order: Cars, Shipments, Customers, Suppliers, Leads. A type with no matches is left out. Each group shows its first 5 matches, with the records added last at the top.
- Picking a result opens it. Enter opens the highlighted result, which is the first one until the arrow keys move it. The arrow keys move through every group. Escape closes the list.
- With no match, the list says so and repeats what was typed.

| Type | Matches on | Shows | Opens |
|------|------------|-------|-------|
| Cars | VIN, make, model, or make and model together. Dropped cars are included | make, model, year, VIN and stage, or "Dropped" | the car |
| Shipments | reference, carrier, tracking number | reference, carrier and stage | the shipment |
| Customers | name, phone, email | name, and phone or email | the customer |
| Suppliers | name, phone, email | name, and phone or email | the supplier |
| Leads | the customer's name, the lead's notes | customer, car if there is one, and status | the lead, in its form on the Leads page |

| English | German | Spanish |
|---------|--------|---------|
| Search cars, shipments, people | Autos, Sendungen, Personen suchen | Buscar coches, envíos, personas |

## Matching

These rules hold for the header search and for the searches on the list pages, which keep their own search boxes.

- Upper and lower case make no difference, and that includes letters such as Š, Ö and Ñ.
- A match can be anywhere in the text. What is typed is matched as it stands, so characters such as `%` and `_` have no special meaning. Only the spaces before and after it are ignored.
- The results are the same on Postgres, which AutoFlow runs on, and on SQLite, which the tests run on.

## API

| Area | Endpoints |
|------|-----------|
| Search | `GET /search` `?q=`: the first 5 matches of each type, newest first, in the groups above. `q` can have up to 200 characters |

## Acceptance criteria

- (Criterion 12) From any page, the header search finds a car, shipment, customer, supplier or lead, whatever the case typed, and opens it.
