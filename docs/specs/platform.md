# Platform: access, API conventions and implementation

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 12) **Supabase holds the data, and Render runs the app.** The team shares one AutoFlow at its `onrender.com` address.
   - The records are in Postgres on Supabase, the uploaded files in a private Supabase Storage bucket, and the accounts in Supabase Auth. Nothing that has to last is kept on Render, because its free plan wipes the disk on every restart.
   - Only the backend reaches the records and the files. Supabase's own data API gives no access to AutoFlow's tables or bucket, even to someone who has the publishable key.
- (Decision 5) **Schema changes never mean "drop and reseed".** Schema changes go through Alembic migrations, which work with SQLAlchemy Core, so the "no raw SQL" rule still holds. The app runs migrations at start.

## Hosting

- **One web service** on Render's free plan: FastAPI serves the built frontend and the API from one address. `render.yaml` describes it. The Supabase and OpenRouter settings are entered in Render and never written in that file.
- Migrations run when the service starts, in one transaction with the sample data for a new database. If either fails, nothing is saved and the service doesn't start. Two starts at the same time wait for each other, so only one fills a new database.
- Render checks that the app is up by asking for the front page, because every API route needs a sign-in.
- The free plan puts the service to sleep when nobody uses it, so the first page after a quiet spell can take about a minute.
- The built app runs on a computer the same way as on Render, with the same start command and the settings from `.env`.

## Settings

| Name | What it is |
|------|------------|
| `DATABASE_URL` | The Postgres database on Supabase, through its session pooler |
| `SUPABASE_URL` | The Supabase project's address |
| `SUPABASE_PUBLISHABLE_KEY` | The key the browser uses to sign in |
| `SUPABASE_SECRET_KEY` | The key the backend uses to reach the uploaded files (`sb_secret_…`). It gets past all of Supabase's access rules |
| `OPENROUTER_API_KEY` | The key the backend uses to ask OpenRouter for the copilot's answers |
| `OPENROUTER_MODEL` | The model that answers, by its OpenRouter name, so it can be changed without changing the code. It must be one offered by a provider that doesn't store or train on the data (see [copilot.md](copilot.md)) |

- On a computer they are in `.env`, which is gitignored. On Render they are entered in the service's settings.
- The browser gets the project address and the publishable key from `GET /config.json`, which needs no sign-in and holds nothing else. The browser always asks for it afresh, never from its cache. The database address, the secret key and the OpenRouter settings never leave the backend.
- If one of the first four settings is missing, the app doesn't start, and says which one. Without the OpenRouter settings it starts, and only the [copilot](copilot.md) doesn't work. The tests need none of them.
- The app also doesn't start on the transaction pooler address (port 6543), because the database schema it works in would not be kept between transactions.

## Who can reach the app

- Anyone can open the address, and only people with an account get past the sign-in screen (see [sign-in.md](sign-in.md)).
- On a computer the backend listens on `127.0.0.1` only. On Render it listens where Render tells it to.
- The app answers only requests addressed to its own `onrender.com` name, `127.0.0.1`, `localhost` or `::1` (`400` otherwise). It accepts a change only from a page on one of those hosts (`403` otherwise). `AUTOFLOW_ALLOWED_HOSTS` adds other names.

## Data model conventions

These are SQLAlchemy Core tables. Every table has `id` (an integer primary key), `created_at` and `updated_at`. Sample rows have `is_sample = true`. The tables for records people add also have `created_by` and `updated_by` (see [sign-in.md](sign-in.md)).

Times are recorded in the company's timezone, Europe/Sarajevo, wherever the app runs. "Today" and "this month" mean the same everywhere.

## API conventions

The API is JSON under `/api`. Every route needs a signed-in person and answers `401` without one. If the backend can't fetch Supabase's public signing keys to check a sign-in, it answers `503`, so a network fault signs nobody out. It also answers `503` when the file storage can't be reached, or when the copilot can't be. Text and numbers longer than the database can hold are refused as validation errors, in the address as well as in the body. Errors look like `{ "error": { "code", "message", "fields"? } }`. Rule violations return `409` and validation errors return `422`. The frontend sends the chosen language with every request in the `Accept-Language` header (`en`, `de` or `es`). The backend writes error messages, field messages and stage labels in that language, and falls back to English when the header is missing or names another language. Error `code`s, stage keys and every other value stay the same in every language. List endpoints accept `page`, `page_size` (default 25), `sort` and `order`, and return `{ items, total }`.

| Area | Endpoints |
|------|-----------|
| Health | `GET /health` |

Every request runs in a single transaction, so a write that changes more than one row, such as a pipeline move, a sale or a shipment move, is all-or-nothing. Moving, reserving, selling or cancelling a car locks its record first, and moving a shipment locks the shipment, so two people can't both make the same move. If two people save something that must be unique at the same moment, such as the same VIN, the second one gets `409`. The transaction commits before the response is sent, so the client's next request always sees the change.

When more requests arrive than there are database connections, the extra ones wait their turn without blocking the others. A file download gives its connection back before the file is read, and the file is passed on in pieces, so it is never held whole in memory. A copilot question gives its connection back before waiting for OpenRouter.

When the frontend has been built (`npm run build`), the backend also serves the app itself. The app's own files load without a sign-in, so that the sign-in screen can be shown. They hold no company data.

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
  - Radix UI primitives for dialogs, menus (including the user menu), the copilot's panel and tabs
  - `@fontsource/*` for the fonts
- **Backend:**
  - FastAPI
  - Pydantic v2
  - SQLAlchemy Core
  - Alembic (`backend/migrations/`)
  - uvicorn, bound to `127.0.0.1` on a computer
  - Python `Decimal` for all money math
- **Where the rules live:** the stage rules in `backend/app/stages.py` and the services, and the money rules in `backend/app/money.py`. The frontend asks the API which moves are allowed. "Now" is injected into the services, so tests can freeze the clock.
- **Data location:** Postgres and Supabase Storage. The tests use their own SQLite databases and temporary folders for files, and never touch Supabase.

## Acceptance criteria

- (Criterion 11) The built app runs on a computer the way Render runs it, signed in against Supabase.
