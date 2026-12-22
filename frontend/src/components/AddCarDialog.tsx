import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { applyServerErrors, moneyIn } from "../lib/forms";
import { useAction, useSupplierOptions } from "../lib/queries";
import type { Car } from "../lib/types";
import { addCarSchema, type AddCarForm } from "../lib/validation";
import { Dialog } from "./Dialog";
import { Field, FormError } from "./Field";
import { MoneyInput } from "./MoneyInput";

/** The 2-minute form: make, model, year, supplier, VIN and an optional purchase cost. */
export function AddCarDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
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
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<AddCarForm>({
    resolver: zodResolver(addCarSchema),
    defaultValues: blank,
  });
  const save = useAction((body: unknown) => api.post<Car>("/cars", body), {
    quiet422: true,
    success: (c) => `${c.make} ${c.model} added to Sourcing.`,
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
      title="Add car"
      description="Start in Sourcing. Everything else can be filled in later."
      onOpenFocus={() => setFocus("make")}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Make" error={err("make")}>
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
          <Field label="Model" error={err("model")}>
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
          <Field label="Year" error={err("year")}>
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
          <Field label="Supplier" error={err("supplier_id")}>
            {(id, inv) => (
              <select id={id} className="input" aria-invalid={inv} {...register("supplier_id")}>
                <option value="">Pick a supplier</option>
                {suppliers.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field
          label="VIN"
          error={err("vin")}
          hint="Optional in Sourcing. Needed before the car moves to Purchased."
        >
          {(id, inv) => (
            <input
              id={id}
              className="input mono uppercase"
              maxLength={17}
              aria-invalid={inv}
              placeholder="17 characters"
              {...register("vin")}
            />
          )}
        </Field>
        <MoneyInput
          label="Purchase cost (optional)"
          amountName="purchase"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            Add car
          </button>
        </div>
      </form>
    </Dialog>
  );
}
