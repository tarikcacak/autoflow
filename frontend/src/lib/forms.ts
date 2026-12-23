import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { translate } from "../i18n";
import { ApiError } from "./api";
import { normalizeRate, parseAmount } from "./money";
import type { Currency, MoneyIn } from "./types";

export function applyServerErrors<T extends FieldValues>(
  e: unknown,
  setError: UseFormSetError<T>,
  map: Record<string, string> = {},
): string {
  if (!(e instanceof ApiError)) return translate("errors.genericRetry");
  const fields = Object.entries(e.fields);
  if (e.status !== 422 || fields.length === 0) return e.message;
  const leftover: string[] = [];
  for (const [k, msg] of fields) {
    const root = k.split(".")[0];
    const target = map[k] ?? map[root] ?? root;
    if (target === "-") leftover.push(msg);
    else setError(target as Path<T>, { type: "server", message: msg });
  }
  return leftover.join(" ");
}

export function moneyIn(amount: string, currency: Currency, rate?: string): MoneyIn | null {
  const cents = parseAmount(amount);
  if (cents === null) return null;
  return { cents, currency, rate: currency === "USD" ? normalizeRate(rate ?? "") || null : null };
}

const COMPANY_TIMEZONE = "Europe/Sarajevo";
const ISO_DATE_LOCALE = "sv-SE";

export const todayISO = (): string =>
  new Date().toLocaleDateString(ISO_DATE_LOCALE, { timeZone: COMPANY_TIMEZONE });

const MS_PER_DAY = 86_400_000;

export const daysBetween = (fromISO: string, toISO: string): number =>
  Math.round((Date.parse(toISO) - Date.parse(fromISO)) / MS_PER_DAY);
