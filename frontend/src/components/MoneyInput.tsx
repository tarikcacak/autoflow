import { useEffect } from "react";
import type { FieldErrors, UseFormRegister, UseFormSetValue, UseFormWatch } from "react-hook-form";
import { useSettings } from "../lib/queries";
import { CURRENCIES } from "../lib/money";
import { Field } from "./Field";

/** Amount + currency, plus the USD rate when the currency is USD. BAM uses the fixed peg. */
export function MoneyInput({
  label, amountName, register, watch, errors, hint, setValue,
}: {
  label: string;
  amountName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  register: UseFormRegister<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  watch: UseFormWatch<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  errors: FieldErrors<any>;
  hint?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setValue: UseFormSetValue<any>;
}) {
  const currency = watch("currency");
  const rate = watch("rate");
  const lastRate = useSettings().data?.last_usd_rate;
  // The USD rate defaults to the last one used.
  useEffect(() => {
    if (currency === "USD" && !rate && lastRate) setValue("rate", lastRate);
  }, [currency, rate, lastRate, setValue]);
  const err = (k: string) => (errors[k]?.message as string | undefined) ?? undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_120px] gap-3">
        <Field label={label} error={err(amountName)} hint={hint}>
          {(id, invalid) => (
            <input id={id} className="input mono" inputMode="decimal" placeholder="0.00" aria-invalid={invalid} {...register(amountName)} />
          )}
        </Field>
        <Field label="Currency">
          {(id) => (
            <select id={id} className="input" {...register("currency")}>
              {CURRENCIES.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {currency === "USD" && (
        <Field label="USD to EUR rate" error={err("rate")} hint="1 USD in EUR on the day, for example 0.92. Saved with this amount.">
          {(id, invalid) => (
            <input id={id} className="input mono" inputMode="decimal" placeholder="0.92" aria-invalid={invalid} {...register("rate")} />
          )}
        </Field>
      )}
      {currency === "BAM" && <span className="hint text-[12px] text-muted">BAM converts at the fixed rate of 1.95583 KM = €1.</span>}
    </div>
  );
}
