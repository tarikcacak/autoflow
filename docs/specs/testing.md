# Testing

Part of the [AutoFlow spec](../spec.md).

`npm test` runs all three suites, even when an earlier one fails, prints a PASS/FAIL summary per suite and exits non-zero if any test fails (`scripts/test-all.mjs`). It needs nothing else running.

- **Backend (pytest):**
  - Money: EUR, the BAM peg and USD rates. Rounding is half-up per line, and totals equal the sum of the lines.
  - Landed cost leaves out reclaimable VAT. Profit and margin are checked against hand-worked examples.
  - Every stage transition rule, including skips being rejected, entry requirements, cancel, drop, restore and delete.
  - The shipment lock and shipment moves.
  - The stuck calculation, with the clock frozen.
  - Dashboard counts, money tied up, profit this month by `sold_on`, and sold per month.
  - VIN format and uniqueness.
  - The seed guard, `--force` and `--empty`.
  - Remove sample data, including keeping sample records that hold real work.
  - Backups, including failures.
  - The host and origin checks.
  - Sale edits keep the selling rules.
  - Error messages, field messages and stage labels come back in the language named by `Accept-Language`, and in English when it is missing or unknown. Every backend message exists in all three languages.
- **Frontend (Vitest):** money, number and date formatting in each language, next and previous stages and the allowed moves (including the shipment lock), phase grouping and stuck badges, form validation (including amounts typed with a decimal comma), the theme toggle, the language picker and its saved choice, every translation key existing in all three languages, and the colour contrast of every token pair.
- **End-to-end (Playwright with installed Chrome, temporary data):**
  - Add a car with its purchase cost, then find it by VIN with search.
  - Move a car with its button, and drag one to the next lane.
  - A skip, or moving a locked shipment car, is not offered.
  - Reserve, sell and then cancel a sale.
  - Move a shipment and check that its cars move.
  - Check that dashboard figures change after a sale.
  - A stuck car shows on the dashboard and on the board.
  - Inventory search, filters and sorting, which survive a reload.
  - Dark and light mode.
  - The language picker: switching to German and Spanish changes the page at once without a reload, the choice is still in place after a reload, and English is used when nothing is saved.
  - Layout measurements against the mockup (`e2e/design.spec.ts`).
