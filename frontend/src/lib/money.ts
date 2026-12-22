import { currentLanguage, type Language } from "../i18n";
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

function amountPatterns(language: Language) {
  const { group, decimal } = numberStyle(language);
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

export function parseAmount(text: string, language: Language = currentLanguage()): number | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  const { grouped, plain } = amountPatterns(language);
  if (!grouped.test(t) && !plain.test(t)) return null;
  const { group, decimal } = numberStyle(language);
  return toCents(t.split(group).join("").replace(decimal, "."));
}

export function centsToInput(
  cents: number | null | undefined,
  language: Language = currentLanguage(),
): string {
  if (cents === null || cents === undefined) return "";
  return (cents / CENTS_PER_UNIT).toFixed(MAX_DECIMALS).replace(".", numberStyle(language).decimal);
}

export function restyleAmount(
  text: string,
  from: Language,
  to: Language = currentLanguage(),
): string {
  const cents = parseAmount(text, from);
  return cents === null ? text : centsToInput(cents, to);
}

export function normalizeRate(text: string): string {
  return text.trim().replace(",", ".");
}

export function rateToInput(rate: string | null | undefined): string {
  return rate ? rate.replace(".", numberStyle().decimal) : "";
}
