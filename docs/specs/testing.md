# Testing

Part of the [AutoFlow spec](../spec.md).

`npm test` runs all three suites, even when an earlier one fails, prints a PASS/FAIL summary per suite and exits non-zero if any test fails (`scripts/test-all.mjs`). It needs nothing else running, no internet connection and no secrets.

- **No test touches Supabase**, with or without the settings in `.env`. The backend tests use SQLite databases and temporary folders of their own.
- **No test touches OpenRouter** either. The tests use a stand-in on the same machine that gives set answers, and the deployed app can't be switched to it. How well the real model answers is checked by hand, with a list of questions on the sample data.
- **On Postgres, by hand:** with `AUTOFLOW_TEST_POSTGRES` set to a throwaway Postgres on the same machine (`postgresql+psycopg://user@127.0.0.1:port/db`), the backend tests that use the shared database fixture run on it. They drop its `autoflow` schema before every test, and refuse a database on any other machine. This is not part of `npm run check`.
- **Signing in under test:** the end-to-end tests, and any other script that drives the app in a browser to check it, sign in as made-up people through a stand-in for Supabase Auth that runs on the same machine. Nobody's real password is used. The stand-in is part of the tests, and the deployed app can't be switched to it. `npm run dev:stand-in` starts the whole app against it, on a temporary database with the sample data.
- **Every unit test runs in under a second** on a development computer, because CI is much slower.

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
  - Sign-in: every API route refuses a missing, invalid or expired token, and a person named in the request is ignored.
  - Who added and last changed each kind of record, including "Sample data".
  - Search across every type, ignoring case, including letters outside English.
  - The copilot: what its lookups return matches the services behind the screens, no request to OpenRouter holds a contact detail or free text from a record, every request carries the rule against storing and training, its lookups change nothing, and missing settings and an OpenRouter that fails or is too slow give their own errors.
  - The host and origin checks, on a computer and on Render's address.
  - Many downloads and record requests at once, with the app's own connection pool limits.
  - Oversized numbers in an address, and every number in an address having a maximum.
  - The transaction pooler address is refused.
  - Sale edits keep the selling rules.
  - Error messages, field messages and stage labels come back in the language named by `Accept-Language`, and in English when it is missing or unknown. Every backend message exists in all three languages.
- **Frontend (Vitest):** money, number and date formatting in each language, next and previous stages and the allowed moves (including the shipment lock), phase grouping and stuck badges, form validation (including amounts typed with a decimal comma), the sign-in screen, the user menu and its Light, Dark and System choices, the grouped search results, the copilot's chat and its messages, the language picker and its saved choice, every translation key existing in all three languages, and the colour contrast of every token pair.
- **End-to-end (Playwright with installed Chrome, temporary data):**
  - Add a car with its purchase cost, then find it by VIN with search.
  - Move a car with its button, and drag one to the next lane.
  - A skip, or moving a locked shipment car, is not offered.
  - Reserve, sell and then cancel a sale.
  - Move a shipment and check that its cars move.
  - Check that dashboard figures change after a sale.
  - A stuck car shows on the dashboard and on the board.
  - Inventory search, filters and sorting, which survive a reload.
  - Signed out, pages show the sign-in screen. Signing in opens the page asked for, and signing out returns to the sign-in screen.
  - Two people work on the same car, and each one's name shows on what they did.
  - The header search finds and opens each type of record.
  - The copilot opens from the header, answers a question about a car's stage, closes on a click outside, keeps its conversation when reopened, and is empty after New chat, a reload and signing out.
  - Light, dark and System, picked in the user menu, with System following the device.
  - The language picker: switching to German and Spanish changes the page at once without a reload, the choice is still in place after a reload, and English is used when nothing is saved.
  - Layout measurements against the mockup (`e2e/design.spec.ts`).

## Acceptance criteria

- (Criterion 14) `npm run check` passes and never touches Supabase or OpenRouter, with or without the settings in `.env`.
