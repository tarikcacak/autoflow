# Intent: AutoFlow, a car import/export CRM

## Why this exists

A car import/export company buys cars (from auctions, dealers and private sellers, often abroad), ships them, clears customs, prepares them and sells them to customers. Today that journey is tracked in spreadsheets, chats and people's heads, so it is hard to answer simple questions:

- Where is this car right now, and what is it waiting on?
- Which cars are stuck, and for how long?
- How much has this car really cost us, and did we make money on it?
- Who is interested in which car, and who bought what?

This app gives every car one record that follows it from the moment it is found to the moment it is delivered to a customer, with its costs, documents, shipping and buyer attached.

## Who uses it

- **Owner / manager**: wants the big picture: stock, money tied up, profit, stuck cars.
- **Purchasing / logistics**: adds cars, records purchases and costs, tracks shipments and customs.
- **Sales**: manages customers and leads, reserves and sells cars.

In the first version everyone sees everything (there is no sign-in yet). Sign-in and roles come later with Supabase.

**This is for a real company.** A small import/export business will use it with real data soon after the first version is ready. Expect fewer than about 300 cars a year and 1–5 people using it.

## Constraints

- **Runs locally and offline.** The first version runs on one office machine and must not depend on the internet or any outside service.
- **English only.** All labels and messages are in English.
- **No fixed deadline.** It ships when it is good enough for daily use.

## The core idea: the car pipeline

Every car is always in exactly one stage:

1. **Sourcing**: being considered
2. **Purchased**: deal agreed
3. **Paid**: seller has been paid
4. **Awaiting pickup**: waiting for transport
5. **In transit**: on the road or at sea
6. **Arrived**: at the port or yard
7. **Customs clearance**: duty, VAT and paperwork
8. **Inspection / homologation**: technical checks and certification
9. **Reconditioning**: repairs, cleaning, photos
10. **Listed for sale**
11. **Reserved**: a customer has put down a deposit
12. **Sold**
13. **Delivered**: handed over and registered

Rules:

- A car normally moves one stage forward. It can also move one stage back to correct a mistake. It cannot skip stages.
- **One exception: a cancelled deal.** If a reserved or sold car's deal falls through, a "cancel reservation / cancel sale" action moves it straight back to **Listed for sale**. The timeline records the cancellation and whether the deposit was kept or refunded.
- **Dropped cars.** A car in **Sourcing** that won't be bought can be marked **Dropped**, with a reason. Dropped cars leave the board and the dashboard but can still be found by search. They are archived, not deleted.
- **Cars in a shipment move with it.** While a car belongs to a shipment that has not yet arrived, its stage can only change through the shipment. To move it on its own, remove it from the shipment first.
- Every stage change is recorded with the time and an optional note, so each car has a full timeline.
- A car that stays in one stage for longer than that stage's limit counts as **stuck**. Each stage has its own limit in days (for example: customs 14, in transit 45, listed for sale 60), and the limits can be changed on a settings page.

## What the first version does

**Dashboard**
- Number of cars in each stage
- Money tied up in unsold stock
- Profit on cars sold this month
- List of stuck cars

**Inventory**
- A table of all cars with search (VIN, make, model) and filters (stage, make, year, location), plus sorting and pagination
- A **pipeline board** with one column per stage, where cars are dragged from one stage to the next

**Car detail page**
- Overview: VIN, make, model, year, mileage, fuel, color, location, supplier, asking price
- Timeline: every stage change
- Costs: purchase price, transport, customs duty, VAT, repairs and other costs, with the **total landed cost** and, once sold, the **profit and margin**
- Documents and photos (stored locally for now)
- Buyer and sale details once reserved or sold

**Suppliers and customers**
- Lists and detail pages for suppliers (where cars are bought) and customers
- Leads: which customer is interested in which car, and when to follow up

**Sales**
- Reserving a car for a customer (with a deposit) and selling it, which creates a sale record and moves the car to the right stage

**Shipments**
- Grouping several cars into one shipment (truck or container) with carrier, tracking number, departure and arrival dates
- Changing a shipment's stage moves all its cars together

**Money**
- Amounts are stored in whole cents with a currency (EUR, BAM or USD)
- **EUR is the reporting currency.** Each cost and sale keeps its original currency, but landed cost, profit, margin and every dashboard total are shown in EUR.
  - BAM converts at the fixed rate of 1.95583 BAM = 1 EUR.
  - USD converts at an exchange rate entered with that amount and saved alongside it, so old totals never change when rates change.
- **Profit is net of VAT.** Profit = sale price excluding VAT − landed cost excluding reclaimable VAT. Each VAT amount is marked as reclaimable or not, and only VAT that can't be reclaimed counts as a cost.
- Totals and profit are calculated by the backend, never typed in by hand

**Settings**
- Stuck-day limits for each stage

## Sample data

A new database is filled with realistic sample data: around 30 cars spread across every stage, with costs, suppliers, customers, leads, a few shipments and some sold cars. This makes the app useful to explore and demo from the first run. `npm run seed` resets it.

## Look and feel

- Modern and clean: a dark sidebar, a light content area, rounded cards, subtle borders and plenty of space
- Neutral slate/graphite base with a **teal** accent. **Avoid purple** (no violet or indigo themes)
- Clear stage colors: gray (early stages), blue (in transit), amber (customs and inspection), cyan (reconditioning), green (listed and sold), red (stuck)
- Works on a laptop and is usable on a phone
- Dark mode

## What success looks like

- Anyone can find any car and see its stage, location, costs and history in a few seconds.
- Moving a car to its next stage takes one drag or one click.
- The owner can see stock value, profit and stuck cars without opening a spreadsheet.
- The profit shown for a sold car matches its recorded costs and sale price exactly.
- Adding a new car with its purchase cost takes under 2 minutes.

Once the company is using it:

- **Spreadsheets retired.** Within about a month, the team tracks every new car only in the app.
- **Daily stuck review.** The owner checks the stuck-cars list every day to chase problems.
- **Profit trusted.** For a sample month, per-car profit matches the accountant's figures.

## Not in the first version

- Sign-in, user accounts and roles (later, with Supabase)
- Hosted database and file storage (later, with Supabase)
- Deployment (later, on Render)
- Email or push notifications
- VIN decoding from an outside service
- Generating invoices or contracts as PDFs
- A public "cars for sale" website or a customer portal
- Several companies in one app
- Accounting or tax reporting beyond per-car costs and profit
- Importing the company's existing spreadsheets
- Live exchange rates from an outside service
- Languages other than English

## How it is built

The technical stack, commands and testing approach are described separately in the project's tech stack document.
