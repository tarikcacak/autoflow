import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { api } from "../lib/api";
import { applyServerErrors, moneyIn, todayISO } from "../lib/forms";
import { centsToInput, parseAmount } from "../lib/money";
import { useAction, useCustomerOptions } from "../lib/queries";
import { cardMoves, stageLabel } from "../lib/stages";
import type { Actions, Car, Sale, StageKey } from "../lib/types";
import { reserveSchema, sellSchema, type ReserveForm, type SellForm } from "../lib/validation";
import { Dialog } from "./Dialog";
import { Field, FormError } from "./Field";
import { MoneyInput } from "./MoneyInput";

export type MovableCar = {
  id: number;
  make: string;
  model: string;
  stage: StageKey;
  actions: Actions;
};

type Pending = { kind: "reserve" | "sell" | "deliver" | "cancel" | "drop"; car: MovableCar } | null;

type Ctx = {
  /** Move a car one step. Opens the right form for Reserved, Sold, Delivered and for cancelling. */
  move: (car: MovableCar, to: StageKey) => void;
  cancel: (car: MovableCar) => void;
  drop: (car: MovableCar) => void;
  busy: boolean;
};

const MoveCtx = createContext<Ctx>({
  move: () => {},
  cancel: () => {},
  drop: () => {},
  busy: false,
});
export const useMoves = () => useContext(MoveCtx);

export function MoveController({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending>(null);
  const plain = useAction(
    (v: { id: number; to: StageKey; label: string }) =>
      api.post<Car>(`/cars/${v.id}/move`, { to_stage: v.to }),
    { success: (c) => `${c.make} ${c.model} moved to ${c.stage_label}.` },
  );

  const move = useCallback(
    (car: MovableCar, to: StageKey) => {
      const m = cardMoves(car);
      if (m.locked) return;
      if (m.back && m.back.stage === to && m.back.cancel)
        return setPending({ kind: "cancel", car });
      if (m.next && m.next.stage === to && m.next.form) {
        const kind = to === "reserved" ? "reserve" : to === "sold" ? "sell" : "deliver";
        return setPending({ kind, car });
      }
      plain.mutate({ id: car.id, to, label: stageLabel(to) });
    },
    [plain],
  );

  const close = () => setPending(null);
  const value = {
    move,
    cancel: (car: MovableCar) => setPending({ kind: "cancel", car }),
    drop: (car: MovableCar) => setPending({ kind: "drop", car }),
    busy: plain.isPending,
  };

  return (
    <MoveCtx.Provider value={value}>
      {children}
      {pending?.kind === "reserve" && <ReserveDialog car={pending.car} onClose={close} />}
      {pending?.kind === "sell" && <SellDialog car={pending.car} onClose={close} />}
      {pending?.kind === "deliver" && <DeliverDialog car={pending.car} onClose={close} />}
      {pending?.kind === "cancel" && <CancelDialog car={pending.car} onClose={close} />}
      {pending?.kind === "drop" && <DropDialog car={pending.car} onClose={close} />}
    </MoveCtx.Provider>
  );
}

const name = (c: MovableCar) => `${c.make} ${c.model}`;

function ReserveDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const customers = useCustomerOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ReserveForm>({
    resolver: zodResolver(reserveSchema),
    defaultValues: {
      customer_id: "",
      deposit: "",
      currency: "EUR",
      rate: "",
      reserved_on: todayISO(),
      notes: "",
    },
  });
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/reserve`, body), {
    quiet422: true,
    success: `${name(car)} reserved.`,
  });
  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await save.mutateAsync({
        customer_id: Number(v.customer_id),
        deposit: moneyIn(v.deposit, v.currency, v.rate),
        reserved_on: v.reserved_on,
        notes: v.notes || null,
      });
      onClose();
    } catch (e) {
      setFormError(applyServerErrors(e, setError) || null);
    }
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Reserve ${name(car)}`}
      description="A customer puts down a deposit. The car moves to Reserved when you save."
      onOpenFocus={() => setFocus("customer_id")}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Customer" error={errors.customer_id?.message}>
          {(id, inv) => (
            <select id={id} className="input" aria-invalid={inv} {...register("customer_id")}>
              <option value="">Pick a customer</option>
              {customers.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <MoneyInput
          label="Deposit"
          amountName="deposit"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <Field label="Reservation date" error={errors.reserved_on?.message}>
          {(id, inv) => (
            <input
              id={id}
              type="date"
              className="input"
              aria-invalid={inv}
              {...register("reserved_on")}
            />
          )}
        </Field>
        <Field label="Notes">
          {(id) => <textarea id={id} className="input" rows={2} {...register("notes")} />}
        </Field>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            Reserve car
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function SellDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const sales = useQuery({
    queryKey: ["sales", car.id],
    queryFn: () => api.get<Sale[]>(`/cars/${car.id}/sales`),
  });
  const detail = useQuery({
    queryKey: ["car", car.id],
    queryFn: () => api.get<Car>(`/cars/${car.id}`),
  });
  const openSale = sales.data?.find((s) => s.status !== "cancelled");
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    getValues,
    control,
    formState: { errors, isSubmitting },
  } = useForm<SellForm>({
    resolver: zodResolver(sellSchema),
    defaultValues: {
      sale_price: "",
      sale_vat: "",
      currency: "EUR",
      rate: "",
      sold_on: todayISO(),
      notes: "",
    },
  });
  // Fill in from the reservation and the asking price.
  useEffect(() => {
    const ask = detail.data?.asking_price;
    if (ask && !getValues("sale_price")) {
      setValue("sale_price", centsToInput(ask.cents));
      setValue("currency", ask.currency);
    }
    if (openSale?.notes && !getValues("notes")) setValue("notes", openSale.notes);
  }, [detail.data, openSale, getValues, setValue]);

  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/sell`, body), {
    quiet422: true,
    success: `${name(car)} sold.`,
  });
  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await save.mutateAsync({
        sale_price: moneyIn(v.sale_price, v.currency, v.rate),
        sale_vat_cents: parseAmount(v.sale_vat),
        sold_on: v.sold_on,
        notes: v.notes || null,
      });
      onClose();
    } catch (e) {
      setFormError(applyServerErrors(e, setError, { sale_vat_cents: "sale_vat" }) || null);
    }
  });
  const currency = useWatch({ control, name: "currency" });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Sell ${name(car)}`}
      description={
        openSale?.customer
          ? `Reserved by ${openSale.customer.name}. The car moves to Sold when you save.`
          : "The car moves to Sold when you save."
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <MoneyInput
          label="Sale price, including VAT"
          amountName="sale_price"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <Field
          label={`VAT on the sale (${currency})`}
          error={errors.sale_vat?.message}
          hint="Type the VAT amount as invoiced. Enter 0 if none, for example under the margin scheme."
        >
          {(id, inv) => (
            <input
              id={id}
              className="input mono"
              inputMode="decimal"
              aria-invalid={inv}
              placeholder="0.00"
              {...register("sale_vat")}
            />
          )}
        </Field>
        <Field label="Sale date" error={errors.sold_on?.message}>
          {(id, inv) => (
            <input
              id={id}
              type="date"
              className="input"
              aria-invalid={inv}
              {...register("sold_on")}
            />
          )}
        </Field>
        <Field label="Notes">
          {(id) => <textarea id={id} className="input" rows={2} {...register("notes")} />}
        </Field>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            Record sale
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeliverDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const [date, setDate] = useState(todayISO());
  const dateInput = useRef<HTMLInputElement>(null);
  const [error, setErr] = useState<string | null>(null);
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/deliver`, body), {
    quiet422: true,
    success: `${name(car)} delivered.`,
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return setErr("Enter the delivery date.");
    try {
      await save.mutateAsync({ delivered_on: date });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : "Something went wrong.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Deliver ${name(car)}`}
      description="Handed over and registered."
      onOpenFocus={() => dateInput.current?.focus()}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Delivery date" error={error ?? undefined}>
          {(id, inv) => (
            <input
              id={id}
              type="date"
              className="input"
              aria-invalid={inv}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              ref={dateInput}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={save.isPending}>
            Mark delivered
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const [outcome, setOutcome] = useState<"" | "kept" | "refunded">("");
  const [note, setNote] = useState("");
  const [error, setErr] = useState<string | null>(null);
  const what = car.stage === "reserved" ? "reservation" : "sale";
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/cancel-sale`, body), {
    quiet422: true,
    success: `The ${what} was cancelled. ${name(car)} is listed for sale again.`,
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcome) return setErr("Say whether the deposit was kept or refunded.");
    try {
      await save.mutateAsync({ deposit_outcome: outcome, note: note || null });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : "Something went wrong.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Cancel ${what}`}
      description={`${name(car)} goes back to Listed for sale. The ${what} is kept on record as cancelled.`}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <fieldset className="field">
          <legend className="field-label mb-2">Deposit</legend>
          <div className="flex gap-2">
            {(["kept", "refunded"] as const).map((o) => (
              <label key={o} className={`chip ${outcome === o ? "on" : ""}`}>
                <input
                  type="radio"
                  name="outcome"
                  value={o}
                  className="sr-only"
                  checked={outcome === o}
                  onChange={() => {
                    setOutcome(o);
                    setErr(null);
                  }}
                />
                {o === "kept" ? "Deposit kept" : "Deposit refunded"}
              </label>
            ))}
          </div>
          {error && (
            <span className="err" role="alert">
              {error}
            </span>
          )}
        </fieldset>
        <Field label="Note">
          {(id) => (
            <input
              id={id}
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Why the deal fell through"
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            Keep the {what}
          </button>
          <button type="submit" className="btn danger" disabled={save.isPending}>
            Cancel {what}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DropDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const reasonInput = useRef<HTMLInputElement>(null);
  const [error, setErr] = useState<string | null>(null);
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/drop`, body), {
    quiet422: true,
    success: `${name(car)} dropped. It can still be found by search.`,
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setErr("Enter a reason.");
    try {
      await save.mutateAsync({ reason });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : "Something went wrong.");
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Drop ${name(car)}`}
      description="The car won't be bought. It leaves the board and the dashboard, and can be restored later."
      onOpenFocus={() => reasonInput.current?.focus()}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Reason" error={error ?? undefined}>
          {(id, inv) => (
            <input
              id={id}
              ref={reasonInput}
              className="input"
              aria-invalid={inv}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Accident damage in the report"
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            Keep it
          </button>
          <button type="submit" className="btn danger" disabled={save.isPending}>
            Drop car
          </button>
        </div>
      </form>
    </Dialog>
  );
}
