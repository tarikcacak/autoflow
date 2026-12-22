import { numberStyle } from "./format";
import type { Currency } from "./types";

export { formatMoney } from "./format";

const CENTS_PER_UNIT = 100;
const MAX_DECIMALS = 2;

export const CURRENCIES: { key: Currency; label: string }[] = [
  { key: "EUR", label: "EUR €" },
  { key: "BAM", label: "BAM KM" },
  { key: "USD", label: "USD $" },
];

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function amountPatterns() {
  const { group, decimal } = numberStyle();
  const g = escapeRegex(group);
  const d = escapeRegex(decimal);
  const fraction = `(${d}\\d{1,${MAX_DECIMALS}})?`;
  return {
    grouped: new RegExp(`^\\d{1,3}(${g}\\d{3})+${fraction}$`),
    plain: new RegExp(`^\\d+${fraction}$`),
  };
}

function toCents(normalized: string): number {
  const [whole, frac = ""] = normalized.split(".");
  return Number(whole) * CENTS_PER_UNIT + Number(frac.padEnd(MAX_DECIMALS, "0"));
}

export function parseAmount(text: string): number | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  const { grouped, plain } = amountPatterns();
  if (!grouped.test(t) && !plain.test(t)) return null;
  const { group, decimal } = numberStyle();
  return toCents(t.split(group).join("").replace(decimal, "."));
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / CENTS_PER_UNIT).toFixed(MAX_DECIMALS).replace(".", numberStyle().decimal);
}

export function normalizeRate(text: string): string {
  return text.trim().replace(",", ".");
}

export function rateToInput(rate: string | null | undefined): string {
  return rate ? rate.replace(".", numberStyle().decimal) : "";
}
