# AutoFlow

AutoFlow is a web app for a small car import/export company. It gives every car one record that follows it from the moment it is found to the moment it is delivered to a customer, with its costs, documents, shipping and buyer attached.

![The AutoFlow dashboard in dark mode](docs/screenshots/dashboard-dark.png)

It answers the questions that are hard to answer from spreadsheets and chats:

- Where is this car right now, and what is it waiting on?
- Which cars are stuck, and for how long?
- How much has this car really cost us, and did we make money on it?
- Who is interested in which car, and who bought what?

**Contents:** [Screens](#screens) · [How a car moves](#how-a-car-moves) · [How profit is worked out](#how-profit-is-worked-out) · [Architecture](#architecture) · [Data model](#data-model) · [Getting started](#getting-started) · [Commands](#commands) · [Testing](#testing) · [Deployment](#deployment) · [Status and limits](#status-and-limits) · [Documentation](#documentation)

## Screens

All screenshots show the made-up sample data.

### Pipeline

Five phases, each with its stages as lanes. Move a car with one click or one drag. Cars in a shipment move together, and stuck cars are outlined in red.

![The pipeline board on the Shipping phase](docs/screenshots/pipeline.png)

### Inventory

Every car in one table, with filters and sorting that are kept in the address and survive a reload.

![The inventory table with its filters](docs/screenshots/inventory.png)

### Costs and profit

Each cost keeps its original currency (EUR, BAM or USD) and is also shown in EUR. The summary shows landed cost, net sale, profit and margin.

![The Costs and profit tab of a delivered car](docs/screenshots/car-costs.png)

### Search

The header search finds cars, shipments, customers, suppliers and leads from any page.

![Search results grouped by type](docs/screenshots/search.png)

### Copilot

The chat button in the header opens a copilot that answers questions about the records and about using AutoFlow, in English, German or Spanish.

![The copilot answering two questions over the dashboard](docs/screenshots/copilot.png)

- **Ask about the records:** "Which stage is the RAV4 Hybrid in?", "Which cars are stuck?" or "What did we make on this car?" It looks the records up again for every question, and its totals follow the same rules as the screens.
- **Ask how to do something:** "How do I reserve a car?" It answers from a guide to the app that is kept with the code.
- **It changes nothing.** Asked to move or delete something, it explains how to do it in the app.
- **What it sends:** the questions and the records it looks up go to an AI model through [OpenRouter](https://openrouter.ai/), using only providers that don't store them or train on them. Customer and supplier names are included. Contact details, notes, documents and photos are never looked up, but anything typed into the chat is sent as it is.
- **The conversation isn't stored.** It stays while you move between pages, and is cleared by **New chat**, a reload or signing out.

The copilot is optional. It needs the two OpenRouter settings under [Run it on Supabase](#run-it-on-supabase), and the rest of the app works without them.

### More screens

| Car timeline | Shipment |
|---|---|
| ![Every stage a car has been through](docs/screenshots/car-timeline.png) | ![A container shipment and its cars](docs/screenshots/shipment.png) |
| **Leads** | **Settings** |
| ![Leads and their follow-up dates](docs/screenshots/leads.png) | ![Stuck limits, rates, backups and sample data](docs/screenshots/settings.png) |
| **Light theme** | **German** |
| ![The dashboard in light mode](docs/screenshots/dashboard-light.png) | ![The pipeline in German](docs/screenshots/pipeline-german.png) |

The app is in English, German and Spanish, has light and dark themes, and works on a phone:

<p>
  <img src="docs/screenshots/phone-dashboard.png" alt="The dashboard on a phone" width="280">
  <img src="docs/screenshots/phone-pipeline.png" alt="The pipeline on a phone" width="280">
</p>

## How a car moves

A car is always in exactly one of 13 stages, grouped into five phases. It moves one stage forward or back at a time.

```mermaid
flowchart TB
    subgraph Buying
        direction LR
        sourcing[Sourcing] --> purchased[Purchased] --> paid[Paid]
    end
    subgraph Shipping
        direction LR
        pickup[Awaiting pickup] --> transit[In transit] --> arrived[Arrived]
    end
    subgraph Clearing
        direction LR
        customs[Customs clearance] --> inspection[Inspection / homologation]
    end
    subgraph Preparing
        recon[Reconditioning]
    end
    subgraph Selling
        direction LR
        listed[Listed for sale] --> reserved[Reserved] --> sold[Sold] --> delivered[Delivered]
    end
    Buying --> Shipping --> Clearing --> Preparing --> Selling

    classDef buying fill:#CDD8DB,stroke:#073B4C,color:#073B4C
    classDef shipping fill:#0F7EA3,stroke:#073B4C,color:#FFFFFF
    classDef clearing fill:#FFC145,stroke:#073B4C,color:#073B4C
    classDef preparing fill:#F78C6B,stroke:#073B4C,color:#073B4C
    classDef selling fill:#06D6A0,stroke:#073B4C,color:#073B4C
    class sourcing,purchased,paid buying
    class pickup,transit,arrived shipping
    class customs,inspection clearing
    class recon preparing
    class listed,reserved,sold,delivered selling
```

The backend enforces the rules:

| To enter | A car needs |
|---|---|
| Purchased | VIN, make, model, year and supplier |
| Paid | A purchase cost |
| Reserved | A customer, a deposit and a date |
| Sold | A sale price, its VAT and a sale date |
| Delivered | A delivery date |

- **Shipment lock:** a car in an open shipment moves only with that shipment.
- **Cancelling:** a reserved or sold car goes back to Listed for sale, and the deposit is recorded as kept or refunded.
- **Dropping:** a car can be dropped only while it is in Sourcing. It is archived and can be restored.

### When a car is stuck

A car is stuck when it has been in its stage longer than that stage's limit. These are the default limits, which can be changed in Settings. Sourcing and Delivered have none.

```mermaid
xychart-beta horizontal
    title "Default stuck limits"
    x-axis ["Purchased", "Paid", "Awaiting pickup", "In transit", "Arrived", "Customs", "Inspection", "Reconditioning", "Listed", "Reserved", "Sold"]
    y-axis "Days" 0 --> 60
    bar [7, 7, 14, 45, 7, 14, 21, 21, 60, 14, 14]
```

## How profit is worked out

```mermaid
flowchart LR
    costs["Cost lines<br/>EUR, BAM, USD"] -->|"convert each line to EUR,<br/>leave out reclaimable VAT"| landed[Landed cost]
    sale["Sale price − sale VAT"] -->|convert to EUR| net[Net sale]
    net --> profit["Profit =<br/>net sale − landed cost"]
    landed --> profit
    profit --> margin["Margin =<br/>profit ÷ net sale"]
```

Amounts are stored as whole cents and converted with exact decimals, rounded half-up per line. BAM uses its fixed rate of 1.95583 to the euro. A USD rate is saved with its amount, so old totals don't change when rates do. VAT is typed in, not calculated.

For the car in the screenshot above, a net sale of €25,555.56 less a landed cost of €22,188.42 gives a profit of €3,367.14, a margin of 13.2%.

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>React + Vite"]
    subgraph render["Render, or your computer"]
        api["FastAPI<br/>JSON API and the built frontend"]
    end
    subgraph supabase["Supabase"]
        auth["Auth<br/>accounts"]
        db[("Postgres<br/>records")]
        storage[("Private storage bucket<br/>photos and documents")]
    end
    openrouter["OpenRouter<br/>AI model for the copilot"]
    browser -->|sign in| auth
    browser -->|"requests with a sign-in token"| api
    api -->|check token signature| auth
    api -->|SQLAlchemy Core| db
    api -->|uploads and downloads| storage
    api -->|"copilot questions, without<br/>contact details or notes"| openrouter
```

Only the backend reaches the records and files. Each request runs in one transaction, so a move, a sale or a shipment move is saved completely or not at all.

| Part | Built with |
|---|---|
| Frontend | TypeScript, React, Vite, Tailwind CSS, TanStack Query and Table, React Hook Form, Zod, dnd-kit, Recharts, Radix UI, react-markdown, i18next |
| Backend | Python 3.12, FastAPI, Pydantic, SQLAlchemy Core, Alembic, uv |
| Services | Supabase (Auth, Postgres, Storage), Render, OpenRouter |
| Tests and checks | pytest, Vitest, Playwright, Ruff, ty, ESLint, Prettier, gitleaks |

```text
backend/     FastAPI app, migrations and pytest tests
frontend/    React app and Vitest tests
e2e/         Playwright tests and the stand-in for Supabase Auth
docs/        Spec, standards, status and change history
scripts/     The check and test runners
tools/lint/  ESLint and Prettier
```

## Data model

```mermaid
erDiagram
    SUPPLIERS |o--o{ CARS : supplies
    CARS ||--o{ STAGE_EVENTS : "has a timeline of"
    CARS ||--o{ COSTS : has
    CARS ||--o{ DOCUMENTS : has
    CARS ||--o{ SALES : "is sold through"
    CARS |o--o{ LEADS : interests
    CUSTOMERS |o--o{ SALES : buys
    CUSTOMERS ||--o{ LEADS : has
    SHIPMENTS ||--o{ SHIPMENT_CARS : carries
    CARS ||--o{ SHIPMENT_CARS : "travels in"
    SHIPMENTS |o--o{ STAGE_EVENTS : causes
```

A car has at most one sale that isn't cancelled, and is in at most one open shipment. Records also link to `users`, to show who added and last changed them. A `settings` table holds the stuck limits, the last USD rate and the last backup time.

## Getting started

You need [Node.js](https://nodejs.org/) 24 or later and [uv](https://docs.astral.sh/uv/), which installs Python 3.12 for you. The end-to-end tests also need Google Chrome, and `npm run check` needs [gitleaks](https://github.com/gitleaks/gitleaks).

```bash
npm install
uv sync
```

### Try it without Supabase

```bash
npm run dev:stand-in
```

Open http://127.0.0.1:5173 and sign in as a made-up person:

| Email | Password |
|---|---|
| `ana.kovac@autoflow.example` | `made-up-for-ana` |
| `marko.ilic@autoflow.example` | `made-up-for-marko` |

This uses a temporary database filled with sample data, which is deleted when you stop it. The copilot gives a few set answers there and doesn't contact OpenRouter.

### Run it on Supabase

1. In your Supabase project, create a private storage bucket named `autoflow-files`, switch off public sign-ups, use ES256 signing keys and add the people who will sign in.
2. Copy `.env.example` to `.env` and fill it in:

   | Setting | What it is |
   |---|---|
   | `DATABASE_URL` | The Postgres address through the **session pooler** (port 5432) |
   | `SUPABASE_URL` | The project's address |
   | `SUPABASE_PUBLISHABLE_KEY` | The key the browser signs in with |
   | `SUPABASE_SECRET_KEY` | The backend's key for uploaded files. Keep it private |
   | `OPENROUTER_API_KEY` | Optional. The backend's key for the copilot. Keep it private, and give it a spending limit |
   | `OPENROUTER_MODEL` | Optional. The model that answers, such as `anthropic/claude-sonnet-5.6` |

3. Run `npm run dev` and open http://127.0.0.1:5173.

The first start creates the tables and adds the sample data. Never add the `autoflow` schema to "Exposed schemas" in Supabase, because its data API could then reach the records.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app on the Supabase project in `.env` |
| `npm run dev:stand-in` | Starts the app on a temporary database, without Supabase |
| `npm run build` | Builds the frontend, which the backend then serves on http://127.0.0.1:8000 |
| `npm test` | Runs all three test suites |
| `npm run check` | Runs every linter, type check, secret scan and test |
| `npm run check:quick` | The same without the end-to-end tests |
| `npm run format` | Fixes the formatting |
| `npm run backup` | Saves the records and files as a zip in `backups/` |
| `npm run seed` | Resets the database to the sample data |
| `npm run seed -- --empty` | Empties the database for real use |

> [!WARNING]
> `npm run seed` replaces everyone's records in the database in `.env`. It refuses to run if there is any real data, unless you add `--force`. Run `npm run backup` first. No command restores a backup into Supabase.

## Testing

```mermaid
flowchart LR
    check[npm run check] --> static["Formatting, linting,<br/>types and complexity"]
    check --> secrets["Secret scan<br/>gitleaks"]
    check --> test[npm test]
    test --> api["Backend<br/>pytest"]
    test --> web["Frontend<br/>Vitest"]
    test --> e2e["End to end<br/>Playwright + Chrome"]
```

The tests use their own temporary data and never contact Supabase or OpenRouter. Unit test coverage must be at least 80% for both the backend and the frontend. GitHub Actions runs the same checks on every push.

## Deployment

`render.yaml` describes one Render web service that serves both the API and the built frontend. Enter the four Supabase settings and the two OpenRouter settings on the service's Environment page. Database migrations run when the service starts.

On Render's free plan the service sleeps when nobody uses it, so the first page can then take about a minute.

## Status and limits

The app is built, but the checks against the live Supabase, Render and OpenRouter services aren't finished. [docs/STATUS.md](docs/STATUS.md) lists what is left.

- Everyone who signs in can see and change everything. There are no roles.
- People are added in Supabase. The app has no sign-up page or password reset.
- It needs an internet connection, and backups are made by hand.
- The copilot's answers come from an AI model and can be wrong. Its use is limited only by the spending limit on the OpenRouter key.
- It doesn't create invoices or do tax reporting.

## Documentation

| File | What it covers |
|---|---|
| [docs/spec.md](docs/spec.md) | What the product does, with an index of the detailed area files |
| [docs/TECH_STACK.md](docs/TECH_STACK.md) | The stack and tooling |
| [docs/STATUS.md](docs/STATUS.md) | What is done and what is left |
| [docs/BRAND.md](docs/BRAND.md) | Fonts, colours and tone |
| [docs/STANDARDS.md](docs/STANDARDS.md) | Coding standards |
| [docs/REVIEW.md](docs/REVIEW.md) | How changes are reviewed |
| [AGENTS.md](AGENTS.md) | Instructions for coding agents |
