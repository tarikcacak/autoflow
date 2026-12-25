# Suppliers and customers

Part of the [AutoFlow spec](../spec.md).

## Data model

| Table | Columns |
|-------|---------|
| `suppliers` | name, kind (`auction`, `dealer`, `private`), country, contact_name, phone, email, notes |
| `customers` | name, phone, email, city, notes |

The [copilot](copilot.md) can use the names of suppliers and customers, and a supplier's kind and country. The other fields are never sent to it.

## API

| Area | Endpoints |
|------|-----------|
| Suppliers / customers | full list and CRUD for each. A supplier's detail includes its cars and a customer's detail includes their leads and purchases. Deleting either is blocked while records refer to it. |

## Screens

- **Suppliers and customers**: list pages with search, and detail pages with their editable fields, related records, and who added and last changed them.
