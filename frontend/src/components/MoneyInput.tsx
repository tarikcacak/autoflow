import { useEffect } from "react";
import { useTranslation } from "react-i18next";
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
import { formatNumber } from "../lib/format";
import { CURRENCIES, rateToInput } from "../lib/money";
import { Field } from "./Field";

const CURRENCY_FIELD = "currency";
const RATE_FIELD = "rate";
const EXAMPLE_RATE = "0.92";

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
  const { t } = useTranslation();
  const currency = watch(CURRENCY_FIELD as Path<T>);
  const rate = watch(RATE_FIELD as Path<T>);
  const lastRate = useSettings().data?.last_usd_rate;
  useEffect(() => {
    if (currency === "USD" && !rate && lastRate)
      setValue(RATE_FIELD as Path<T>, rateToInput(lastRate) as PathValue<T, Path<T>>);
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
              placeholder={formatNumber(0, 2)}
              aria-invalid={invalid}
              {...register(amountName)}
            />
          )}
        </Field>
        <Field label={t("money.currency")}>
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
          label={t("money.usdRate")}
          error={err("rate")}
          hint={t("money.usdRateHint", { example: rateToInput(EXAMPLE_RATE) })}
        >
          {(id, invalid) => (
            <input
              id={id}
              className="input mono"
              inputMode="decimal"
              placeholder={rateToInput(EXAMPLE_RATE)}
              aria-invalid={invalid}
              {...register(RATE_FIELD as Path<T>)}
            />
          )}
        </Field>
      )}
      {currency === "BAM" && (
        <span className="hint text-[12px] text-muted">{t("money.bamHint")}</span>
      )}
    </div>
  );
}
