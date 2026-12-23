# Platform: access, API conventions and implementation

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 3) **No sign-in, so the app only talks to this machine.** With no accounts, anyone who can reach the server can read and change everything.
   - The backend listens on `127.0.0.1` only. Opening it to the office network is a deliberate config change, documented together with this risk in `docs/STATUS.md`.
   - Binding to `127.0.0.1` doesn't stop the browser, since any website open in it can send requests to the app. So the app answers only requests addressed to `127.0.0.1`, `localhost` or `::1` (`400` otherwise), which blocks DNS rebinding. It accepts a change only from a page on one of those hosts (`403` otherwise).
   - Opening the app to the office network also means adding the machine's address with `AUTOFLOW_ALLOWED_HOSTS`.
- (Decision 5) **Schema changes never mean "drop and reseed".** Schema changes go through Alembic migrations, which work with SQLAlchemy Core, so the "no raw SQL" rule still holds. The app runs migrations at start.

## Data model conventions

These are SQLAlchemy Core tables. Every table has `id` (an integer primary key), `created_at` and `updated_at`. Sample rows have `is_sample = true`.

## API conventions

The API is JSON under `/api`. Errors look like `{ "error": { "code", "message", "fields"? } }`. Rule violations return `409` and validation errors return `422`. The frontend sends the chosen language with every request in the `Accept-Language` header (`en`, `de` or `es`). The backend writes error messages, field messages and stage labels in that language, and falls back to English when the header is missing or names another language. Error `code`s, stage keys and every other value stay the same in every language. List endpoints accept `page`, `page_size` (default 25), `sort` and `order`, and return `{ items, total }`.

| Area | Endpoints |
|------|-----------|
| Health | `GET /health` |

Every request runs in a single transaction, so a write that changes more than one row, such as a pipeline move, a sale or a shipment move, is all-or-nothing. The transaction commits before the response is sent, so the client's next request always sees the change.

When the frontend has been built (`npm run build`), the backend also serves the app itself.

## Implementation notes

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
