import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiError } from "./api";
import { parseAmount } from "./money";
import type { Currency, MoneyIn } from "./types";

/** Put the server's field errors next to the fields they belong to. Returns a message for the rest. */
export function applyServerErrors<T extends FieldValues>(
  e: unknown,
  setError: UseFormSetError<T>,
  map: Record<string, string> = {},
): string {
  if (!(e instanceof ApiError)) return "Something went wrong. Try again.";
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
  return { cents, currency, rate: currency === "USD" ? (rate ?? "").trim() || null : null };
}

export function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
