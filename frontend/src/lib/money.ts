import type { Currency, Money } from "./types";

const grouped = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** €1,234.50 · 1,234.50 KM · $1,234.50. Money is always shown with its currency. */
export function formatMoney(m: Money | null | undefined, opts: { whole?: boolean } = {}): string {
  if (!m) return "—";
  const negative = m.cents < 0;
  const abs = Math.abs(m.cents);
  let num = grouped.format(abs / 100);
  if (opts.whole)
    num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
      Math.round(abs / 100),
    );
  const sign = negative ? "−" : "";
  switch (m.currency) {
    case "EUR":
      return `${sign}€${num}`;
    case "USD":
      return `${sign}$${num}`;
    case "BAM":
      return `${sign}${num} KM`;
    default:
      return `${sign}${num} ${m.currency}`;
  }
}

export const CURRENCIES: { key: Currency; label: string }[] = [
  { key: "EUR", label: "EUR €" },
  { key: "BAM", label: "BAM KM" },
  { key: "USD", label: "USD $" },
];

/** "1,234.50" or "1234,5" -> 123450 cents. Returns null when it isn't a valid amount. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  // Accept "1,234.56", "1234.56", "1234,56" and "1.234,56".
  let normalized = t;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) normalized = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d+(,\d{1,2})$/.test(t)) normalized = t.replace(",", ".");
  else normalized = t.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, frac = ""] = normalized.split(".");
  return Number(whole) * 100 + Number((frac + "00").slice(0, 2));
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toFixed(2);
}
