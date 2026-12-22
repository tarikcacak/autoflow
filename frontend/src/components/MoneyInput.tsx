import { useEffect } from "react";
import type {
  FieldErrors,
  FieldValues,
  Path,
  PathValue,
  UseFormRegister,
  UseFormSetValue,
  UseFormWatch,
} from "react-hook-form";
import { useSettings } from "../lib/queries";
import { CURRENCIES } from "../lib/money";
import { Field } from "./Field";

const CURRENCY_FIELD = "currency";
const RATE_FIELD = "rate";

/** Amount + currency, plus the USD rate when the currency is USD. BAM uses the fixed peg. */
export function MoneyInput<T extends FieldValues>({
  label,
  amountName,
  register,
  watch,
  errors,
  hint,
  setValue,
}: {
  label: string;
  amountName: Path<T>;
  register: UseFormRegister<T>;
  watch: UseFormWatch<T>;
  errors: FieldErrors<T>;
  hint?: string;
  setValue: UseFormSetValue<T>;
}) {
  const currency = watch(CURRENCY_FIELD as Path<T>);
  const rate = watch(RATE_FIELD as Path<T>);
  const lastRate = useSettings().data?.last_usd_rate;
  // The USD rate defaults to the last one used.
  useEffect(() => {
    if (currency === "USD" && !rate && lastRate)
      setValue(RATE_FIELD as Path<T>, lastRate as PathValue<T, Path<T>>);
  }, [currency, rate, lastRate, setValue]);
  const err = (k: string) => errors[k]?.message as string | undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_120px] gap-3">
        <Field label={label} error={err(amountName)} hint={hint}>
          {(id, invalid) => (
            <input
              id={id}
              className="input mono"
              inputMode="decimal"
              placeholder="0.00"
              aria-invalid={invalid}
              {...register(amountName)}
            />
          )}
        </Field>
        <Field label="Currency">
          {(id) => (
            <select id={id} className="input" {...register(CURRENCY_FIELD as Path<T>)}>
              {CURRENCIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {currency === "USD" && (
        <Field
          label="USD to EUR rate"
          error={err("rate")}
          hint="1 USD in EUR on the day, for example 0.92. Saved with this amount."
        >
          {(id, invalid) => (
            <input
              id={id}
              className="input mono"
              inputMode="decimal"
              placeholder="0.92"
              aria-invalid={invalid}
              {...register(RATE_FIELD as Path<T>)}
            />
          )}
        </Field>
      )}
      {currency === "BAM" && (
        <span className="hint text-[12px] text-muted">
          BAM converts at the fixed rate of 1.95583 KM = €1.
        </span>
      )}
    </div>
  );
}
