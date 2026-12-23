# Money: costs, profit and currencies

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 6) **VAT is typed in, not calculated.** Used cars in Bosnia and the EU are often sold under a margin scheme, where VAT is charged on the margin and not on the sale price. A sale's VAT is recorded as its own amount, so either scheme can be entered by hand. The "profit trusted" goal counts as met only once the accountant has checked one sample month.

## Rules

- Every amount is stored as `amount_cents` (an integer), a `currency` (EUR, BAM or USD) and a `rate_to_eur`, a decimal stored as a string with up to 6 decimal places.
  - EUR: the rate is always `1`.
  - BAM: the rate is always `1 / 1.95583`, stored as the fixed peg and never typed in.
  - USD: the rate is required and entered with the amount. It defaults to the last USD rate used. It is never changed afterwards unless the amount itself is edited, so old totals never change when rates change.
- **EUR is the reporting currency.** Each cost and sale keeps its original currency, but landed cost, profit, margin and every dashboard total are shown in EUR.
- **Converting to EUR:** each line is converted to EUR cents with `Decimal`, rounded half-up to whole cents. Totals are sums of the converted lines, so one total always comes out the same. Floats are never used for money.
- **Cost categories:** `purchase`, `transport`, `customs_duty`, `vat`, `repair`, `other`. VAT lines carry `vat_reclaimable` (a boolean).
- **Landed cost (EUR)** = the sum of every cost line converted to EUR, leaving out VAT lines where `vat_reclaimable = true`.
- **Net sale (EUR)** = (sale price − sale VAT), converted at the sale's rate. Sale VAT must be below the sale price.
- **Profit (EUR)** = net sale − landed cost. **Margin** = profit ÷ net sale, shown to one decimal place. Profit exists only for cars in Sold or Delivered.
- **Money tied up** = the total landed cost of every car from Purchased through Reserved that has not been dropped.
- **Profit this month** = the total profit of sales whose `sold_on` date falls in the current calendar month, in the company's timezone (see [platform.md](platform.md)). It doesn't depend on where the app runs.
- Every money value goes over the API as `{ "cents": 123450, "currency": "EUR" }`. The frontend formats it in the chosen language, always with the amount's own currency:

  | Language | EUR | BAM | USD |
  |----------|-----|-----|-----|
  | English | `€1,234.50` · `€12,345.50` | `1,234.50 KM` | `$1,234.50` |
  | German | `1.234,50 €` · `12.345,50 €` | `1.234,50 KM` | `1.234,50 $` |
  | Spanish | `1234,50 €` · `12.345,50 €` | `1234,50 KM` | `1234,50 US$` |

  Each language follows its own country's standard. Spanish groups thousands only from five digits up, so four-digit amounts have no dot.

  Amount fields in forms take amounts written the same way: `1234.50` or `1,234.50` in English, `1234,50` or `1.234,50` in German, and `1234,50` or `12.345,50` in Spanish. In German and Spanish the comma is the decimal separator and the dot only groups thousands, so `1.234` means one thousand two hundred and thirty-four. In English the dot is the decimal point and the comma only groups thousands, so `12500,5` is not accepted. Rates such as the USD rate take a dot or a comma as the decimal point in every language. The value sent to the API is the same in every language. The language never converts an amount into another currency.
- All totals are worked out by the backend. No total is stored or typed in.

## Data model

| Table | Columns |
|-------|---------|
| `costs` | car_id, category, description, amount_cents, currency, rate_to_eur, vat_reclaimable (nullable), incurred_on |

## API

| Area | Endpoints |
|------|-----------|
| Costs | `GET/POST /cars/{id}/costs` · `PATCH/DELETE /costs/{id}` · `GET /cars/{id}/financials` (landed cost, breakdown by category, net sale, profit, margin) |

## Acceptance criteria

- (Criterion 4) For every sold car in the seed and in the tests, the profit shown equals the net sale minus the landed cost, calculated by hand to the cent.
