# Spec: AutoFlow

This spec, made up of this page and the area files in `docs/specs/`, describes AutoFlow as it stands today: what it is for, the rules it follows, its data, API, screens and design. It is the source of truth for the product. The stack is described in `docs/TECH_STACK.md` and the brand in `docs/BRAND.md`; where this spec turns the brand into concrete tokens ([design.md](specs/design.md)), this spec is what the app follows.

Every change to the product updates this spec, meaning this page or the area files it affects, so that it always describes the whole product and not just the latest change.

## Index

This page is the summary. The detail is in one file per area. Read the ones your change touches.

| Area | What it covers |
|------|----------------|
| [sign-in.md](specs/sign-in.md) | Signing in and out, people, the user menu, who added and last changed each record |
| [search.md](specs/search.md) | The header search and the matching rules for every search |
| [cars.md](specs/cars.md) | The car record and VIN rule, Inventory, Car detail, the Add car form, documents and photos |
| [pipeline.md](specs/pipeline.md) | Stages and phases, moving, dropping and deleting a car, cancelling a deal, the shipment lock, stuck limits, the board |
| [shipments.md](specs/shipments.md) | Grouping cars into loads and moving them together |
| [money.md](specs/money.md) | Costs, currencies, rounding, landed cost, profit and margin, VAT |
| [deals.md](specs/deals.md) | Leads, reservations, sales and deposits |
| [contacts.md](specs/contacts.md) | Suppliers and customers |
| [dashboard.md](specs/dashboard.md) | The dashboard's figures and panels |
| [copilot.md](specs/copilot.md) | The chat that answers questions about using AutoFlow and about its records, and which data it can use |
| [settings.md](specs/settings.md) | The Settings page, sample data, seeding and backups |
| [language.md](specs/language.md) | English, German and Spanish, and the language picker |
| [design.md](specs/design.md) | Page layout and header, form conventions, type, colour, tone, responsive layout and themes |
| [platform.md](specs/platform.md) | Supabase and Render, settings, who can reach the app, API and data conventions, transactions, migrations, libraries |
| [testing.md](specs/testing.md) | What the three test suites cover |

### Product decisions

These shape the whole product. Each one is settled and the rest of this spec follows it.

| Decision | Subject | File |
|----------|---------|------|
| 1 | The look comes from `BRAND.md` | [design.md](specs/design.md) |
| 2 | Sample data and real data | [settings.md](specs/settings.md) |
| 3 | Everyone signs in | [sign-in.md](specs/sign-in.md) |
| 4 | Backups | [settings.md](specs/settings.md) |
| 5 | Schema changes | [platform.md](specs/platform.md) |
| 6 | VAT is typed in | [money.md](specs/money.md) |
| 7 | Bundled fonts | [design.md](specs/design.md) |
| 8 | When the VIN is required | [cars.md](specs/cars.md) |
| 9 | The product name | [design.md](specs/design.md) |
| 10 | Kept deposits | [deals.md](specs/deals.md) |
| 11 | Language is per browser | [language.md](specs/language.md) |
| 12 | Supabase holds the data, Render runs the app | [platform.md](specs/platform.md) |
| 13 | Every record says who added and changed it | [sign-in.md](specs/sign-in.md) |
| 14 | The copilot answers questions and changes nothing | [copilot.md](specs/copilot.md) |

### Old section numbers

Code comments and older docs refer to sections of the spec from when it was one file. "Spec concern N" means product decision N. Decision 3 used to say that there was no sign-in and the app only talked to its own machine. What remains of that rule, the host and origin checks, is in [platform.md](specs/platform.md).

| Section | Now in |
|---------|--------|
| §1 Scope | This page |
| §2.1 Stages, §2.2 Moving a car, §2.4 Stuck | [pipeline.md](specs/pipeline.md) |
| §2.3 Shipments | [shipments.md](specs/shipments.md) |
| §2.5 Money | [money.md](specs/money.md) |
| §2.6 Sales | [deals.md](specs/deals.md) |
| §3 Data model, §4 API | Each area's file, with the shared conventions in [platform.md](specs/platform.md) |
| §5 Screens | Each area's file, with the layout and forms in [design.md](specs/design.md) |
| §6 Design | [design.md](specs/design.md) |
| §7 Implementation notes | [platform.md](specs/platform.md), with the seed in [settings.md](specs/settings.md) |
| §8 Testing | [testing.md](specs/testing.md) |
| §9 Acceptance criteria | Each area's file, keeping their numbers |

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

Everyone signs in with their own account and works on the same records. Everyone sees everything and can do everything (see [sign-in.md](specs/sign-in.md)).

**This is for a real company.** A small import/export business uses it with real data. Expect fewer than about 300 cars a year and 1–5 people using it.

## Constraints

- **On the web, and online only.** The team shares one AutoFlow, hosted on Render with its data, files and sign-in on Supabase. The copilot's answers come from an AI model through OpenRouter. AutoFlow needs an internet connection (see [platform.md](specs/platform.md)). The tests run without one.
- **English, German and Spanish.** Every label and message is available in all three languages. English is the default, and the user picks the language in the page header (see [language.md](specs/language.md)).

## What success looks like

- Anyone on the team can find any car and see its stage, location, costs and history in a few seconds.
- Anyone on the team can ask where a car is, what it cost or how to do something, and get an answer that matches the app.
- Moving a car to its next stage takes one drag or one click.
- The owner can see stock value, profit and stuck cars without opening a spreadsheet.
- The profit shown for a sold car matches its recorded costs and sale price exactly.
- Adding a new car with its purchase cost takes under 2 minutes.

Once the company is using it:

- **Spreadsheets retired.** Within about a month, the team tracks every new car only in the app.
- **Daily stuck review.** The owner checks the stuck-cars list every day to chase problems.
- **Profit trusted.** For a sample month, per-car profit matches the accountant's figures.

## Scope

AutoFlow is a web app for one company, shared by its team. It covers sign-in, search across every record, the car pipeline, costs and profit, suppliers, customers and leads, reservations and sales, shipments, documents and photos, a dashboard, a copilot that answers questions, and settings.

Not part of the product today:

- Roles and permissions
- A sign-up page, a password reset, and signing in with Google or magic links
- Working offline
- Moving the data in an existing local SQLite file or `data/uploads/` to Supabase
- A command that restores a backup into Supabase
- Email or push notifications
- Saving copilot conversations, or searching through old ones
- Changing records from the copilot, or asking it about contact details or notes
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
