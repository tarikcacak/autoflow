import { currentLanguage, localeOf, type Language } from "../i18n";
import type { Currency, Money } from "./types";

const CENTS_PER_UNIT = 100;
const MINUS = "−";
const MISSING = "—";

export const NO_BREAK_SPACE = "\u00a0";

type SymbolPlacement = { symbol: string; before: boolean };

const CURRENCY_SYMBOLS: Record<Language, Record<Currency, SymbolPlacement>> = {
  en: {
    EUR: { symbol: "€", before: true },
    USD: { symbol: "$", before: true },
    BAM: { symbol: "KM", before: false },
  },
  de: {
    EUR: { symbol: "€", before: false },
    USD: { symbol: "$", before: false },
    BAM: { symbol: "KM", before: false },
  },
  es: {
    EUR: { symbol: "€", before: false },
    USD: { symbol: "US$", before: false },
    BAM: { symbol: "KM", before: false },
  },
};

type NumberStyle = { group: string; decimal: string };

const NUMBER_STYLES: Record<Language, NumberStyle> = {
  en: { group: ",", decimal: "." },
  de: { group: ".", decimal: "," },
  es: { group: ".", decimal: "," },
};

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  year: "numeric",
};
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
const MONTH_OPTIONS: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" };
const LONG_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
};

export const numberStyle = (language: Language = currentLanguage()): NumberStyle =>
  NUMBER_STYLES[language];

export function formatNumber(value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat(localeOf(), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

export function formatDecimalText(text: string | null | undefined): string {
  if (text === null || text === undefined) return MISSING;
  return text.replace(".", numberStyle().decimal);
}

function withSymbol(amount: string, currency: Currency): string {
  const placement = CURRENCY_SYMBOLS[currentLanguage()][currency];
  if (!placement) return `${amount} ${currency}`;
  return placement.before
    ? `${placement.symbol}${amount}`
    : `${amount}${NO_BREAK_SPACE}${placement.symbol}`;
}

export function formatMoney(m: Money | null | undefined, opts: { whole?: boolean } = {}): string {
  if (!m) return MISSING;
  const units = Math.abs(m.cents) / CENTS_PER_UNIT;
  const amount = opts.whole ? formatNumber(Math.round(units)) : formatNumber(units, 2);
  const sign = m.cents < 0 ? MINUS : "";
  return `${sign}${withSymbol(amount, m.currency)}`;
}

const localDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
const monthStart = (month: string) => new Date(`${month}-01T00:00:00`);

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return MISSING;
  return localDate(iso).toLocaleDateString(localeOf(), DATE_OPTIONS);
}

export function formatDateTime(iso: string): string {
  return localDate(iso).toLocaleString(localeOf(), DATE_TIME_OPTIONS);
}

export function formatMonth(month: string): string {
  return monthStart(month).toLocaleDateString(localeOf(), MONTH_OPTIONS);
}

export function formatLongDate(date: Date): string {
  return date.toLocaleDateString(localeOf(), LONG_DATE_OPTIONS);
}
