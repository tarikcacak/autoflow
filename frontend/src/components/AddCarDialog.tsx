import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { applyServerErrors, moneyIn } from "../lib/forms";
import { useFormLanguageReset } from "../lib/languageReset";
import { useAction, useSupplierOptions } from "../lib/queries";
import type { Car } from "../lib/types";
import { addCarSchema, type AddCarForm } from "../lib/validation";
import { Dialog } from "./Dialog";
import { Field, FormError } from "./Field";
import { MoneyInput } from "./MoneyInput";

export function AddCarDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const suppliers = useSupplierOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const blank: AddCarForm = {
    make: "",
    model: "",
    year: "",
    supplier_id: "",
    vin: "",
    purchase: "",
    currency: "EUR",
    rate: "",
  };
  const {
    register,
    handleSubmit,
    watch,
    setError,
    reset,
    setValue,
    getValues,
    clearErrors,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<AddCarForm>({
    resolver: zodResolver(addCarSchema),
    defaultValues: blank,
  });
  useFormLanguageReset({
    errors,
    clearErrors,
    getValues,
    setValue,
    setFormError,
    amounts: ["purchase"],
  });
  const save = useAction((body: unknown) => api.post<Car>("/cars", body), {
    quiet422: true,
    success: (c) => t("addCar.added", { car: `${c.make} ${c.model}` }),
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const body = {
      make: v.make.trim(),
      model: v.model.trim(),
      year: v.year ? Number(v.year) : null,
      supplier_id: v.supplier_id ? Number(v.supplier_id) : null,
      vin: v.vin?.trim() ? v.vin.trim().toUpperCase() : null,
      purchase_cost: v.purchase.trim() ? moneyIn(v.purchase, v.currency, v.rate) : null,
    };
    try {
      const car = await save.mutateAsync(body);
      reset(blank);
      onOpenChange(false);
      nav(`/cars/${car.id}`);
    } catch (e) {
      setFormError(applyServerErrors(e, setError, { purchase_cost: "purchase" }) || null);
    }
  });

  const err = (k: keyof AddCarForm) => errors[k]?.message;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("addCar.title")}
      description={t("addCar.description")}
      onOpenFocus={() => setFocus("make")}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("addCar.make")} error={err("make")}>
            {(id, inv) => (
              <input
                id={id}
                className="input"
                aria-invalid={inv}
                placeholder="Volkswagen"
                {...register("make")}
              />
            )}
          </Field>
          <Field label={t("addCar.model")} error={err("model")}>
            {(id, inv) => (
              <input
                id={id}
                className="input"
                aria-invalid={inv}
                placeholder="Golf 8 Life"
                {...register("model")}
              />
            )}
          </Field>
          <Field label={t("addCar.year")} error={err("year")}>
            {(id, inv) => (
              <input
                id={id}
                className="input mono"
                inputMode="numeric"
                aria-invalid={inv}
                placeholder="2021"
                {...register("year")}
              />
            )}
          </Field>
          <Field label={t("addCar.supplier")} error={err("supplier_id")}>
            {(id, inv) => (
              <select id={id} className="input" aria-invalid={inv} {...register("supplier_id")}>
                <option value="">{t("addCar.pickSupplier")}</option>
                {suppliers.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label={t("addCar.vin")} error={err("vin")} hint={t("addCar.vinHint")}>
          {(id, inv) => (
            <input
              id={id}
              className="input mono uppercase"
              maxLength={17}
              aria-invalid={inv}
              placeholder={t("addCar.vinPlaceholder")}
              {...register("vin")}
            />
          )}
        </Field>
        <MoneyInput
          label={t("addCar.purchaseCost")}
          amountName="purchase"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            {t("addCar.title")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
