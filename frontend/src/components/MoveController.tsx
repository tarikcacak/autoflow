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
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { applyServerErrors, moneyIn, todayISO } from "../lib/forms";
import { useFormLanguageReset, useMessageLanguageReset } from "../lib/languageReset";
import { formatNumber } from "../lib/format";
import { centsToInput, parseAmount } from "../lib/money";
import { useAction, useCustomerOptions } from "../lib/queries";
import { cardMoves, stageLabel } from "../lib/stages";
import type { Actions, Car, Sale, StageKey } from "../lib/types";
import {
  reserveSchema,
  sellSchema,
  showMessage,
  type ReserveForm,
  type SellForm,
} from "../lib/validation";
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
  const { t } = useTranslation();
  const [pending, setPending] = useState<Pending>(null);
  const plain = useAction(
    (v: { id: number; to: StageKey; label: string }) =>
      api.post<Car>(`/cars/${v.id}/move`, { to_stage: v.to }),
    { success: (c) => t("moves.movedTo", { car: name(c), stage: c.stage_label }) },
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

const CANCEL_TEXT = {
  reservation: {
    title: "moves.cancelReservationTitle",
    description: "moves.cancelReservationDescription",
    done: "moves.reservationCancelled",
    keep: "moves.keepReservation",
  },
  sale: {
    title: "moves.cancelSaleTitle",
    description: "moves.cancelSaleDescription",
    done: "moves.saleCancelled",
    keep: "moves.keepSale",
  },
};

const GENERIC_ERROR_MESSAGE = "errors.generic";

const name = (c: Pick<MovableCar, "make" | "model">) => `${c.make} ${c.model}`;

function ReserveDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const { t } = useTranslation();
  const customers = useCustomerOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    getValues,
    clearErrors,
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
  useFormLanguageReset({
    errors,
    clearErrors,
    getValues,
    setValue,
    setFormError,
    amounts: ["deposit"],
  });
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/reserve`, body), {
    quiet422: true,
    success: t("moves.reserved", { car: name(car) }),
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
      title={t("moves.reserveTitle", { car: name(car) })}
      description={t("moves.reserveDescription")}
      onOpenFocus={() => setFocus("customer_id")}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label={t("common.customer")} error={errors.customer_id?.message}>
          {(id, inv) => (
            <select id={id} className="input" aria-invalid={inv} {...register("customer_id")}>
              <option value="">{t("common.pickCustomer")}</option>
              {customers.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <MoneyInput
          label={t("moves.deposit")}
          amountName="deposit"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <Field label={t("moves.reservationDate")} error={errors.reserved_on?.message}>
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
        <Field label={t("common.notes")}>
          {(id) => <textarea id={id} className="input" rows={2} {...register("notes")} />}
        </Field>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            {t("moves.reserveSubmit")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function SellDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const { t } = useTranslation();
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
    clearErrors,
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
  useFormLanguageReset({
    errors,
    clearErrors,
    getValues,
    setValue,
    setFormError,
    amounts: ["sale_price", "sale_vat"],
  });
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
    success: t("moves.sold", { car: name(car) }),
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
      title={t("moves.sellTitle", { car: name(car) })}
      description={
        openSale?.customer
          ? t("moves.reservedBy", { customer: openSale.customer.name })
          : t("moves.sellDescription")
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <MoneyInput
          label={t("moves.salePrice")}
          amountName="sale_price"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <Field
          label={t("moves.saleVat", { currency })}
          error={errors.sale_vat?.message}
          hint={t("moves.saleVatHint")}
        >
          {(id, inv) => (
            <input
              id={id}
              className="input mono"
              inputMode="decimal"
              aria-invalid={inv}
              placeholder={formatNumber(0, 2)}
              {...register("sale_vat")}
            />
          )}
        </Field>
        <Field label={t("moves.saleDate")} error={errors.sold_on?.message}>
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
        <Field label={t("common.notes")}>
          {(id) => <textarea id={id} className="input" rows={2} {...register("notes")} />}
        </Field>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={isSubmitting}>
            {t("moves.sellSubmit")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeliverDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const { t } = useTranslation();
  const [date, setDate] = useState(todayISO());
  const dateInput = useRef<HTMLInputElement>(null);
  const [error, setErr] = useState<string | null>(null);
  useMessageLanguageReset(setErr);
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/deliver`, body), {
    quiet422: true,
    success: t("moves.delivered", { car: name(car) }),
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return setErr("validation.deliveryDate");
    try {
      await save.mutateAsync({ delivered_on: date });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : GENERIC_ERROR_MESSAGE);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("moves.deliverTitle", { car: name(car) })}
      description={t("moves.deliverDescription")}
      onOpenFocus={() => dateInput.current?.focus()}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t("moves.deliveryDate")} error={error ?? undefined}>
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
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={save.isPending}>
            {t("moves.deliverSubmit")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const { t } = useTranslation();
  const [outcome, setOutcome] = useState<"" | "kept" | "refunded">("");
  const [note, setNote] = useState("");
  const [error, setErr] = useState<string | null>(null);
  useMessageLanguageReset(setErr);
  const isReservation = car.stage === "reserved";
  const text = isReservation ? CANCEL_TEXT.reservation : CANCEL_TEXT.sale;
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/cancel-sale`, body), {
    quiet422: true,
    success: t(text.done, { car: name(car) }),
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outcome) return setErr("validation.depositOutcome");
    try {
      await save.mutateAsync({ deposit_outcome: outcome, note: note || null });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : GENERIC_ERROR_MESSAGE);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t(text.title)}
      description={t(text.description, { car: name(car) })}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <fieldset className="field">
          <legend className="field-label mb-2">{t("moves.deposit")}</legend>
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
                {o === "kept" ? t("moves.depositKept") : t("moves.depositRefunded")}
              </label>
            ))}
          </div>
          {error && (
            <span className="err" role="alert">
              {showMessage(error)}
            </span>
          )}
        </fieldset>
        <Field label={t("common.note")}>
          {(id) => (
            <input
              id={id}
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("moves.cancelNotePlaceholder")}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t(text.keep)}
          </button>
          <button type="submit" className="btn danger" disabled={save.isPending}>
            {t(text.title)}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DropDialog({ car, onClose }: { car: MovableCar; onClose: () => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const reasonInput = useRef<HTMLInputElement>(null);
  const [error, setErr] = useState<string | null>(null);
  useMessageLanguageReset(setErr);
  const save = useAction((body: unknown) => api.post<Car>(`/cars/${car.id}/drop`, body), {
    quiet422: true,
    success: t("moves.dropped", { car: name(car) }),
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setErr("validation.reason");
    try {
      await save.mutateAsync({ reason });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : GENERIC_ERROR_MESSAGE);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("moves.dropTitle", { car: name(car) })}
      description={t("moves.dropDescription")}
      onOpenFocus={() => reasonInput.current?.focus()}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t("moves.reason")} error={error ?? undefined}>
          {(id, inv) => (
            <input
              id={id}
              ref={reasonInput}
              className="input"
              aria-invalid={inv}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("moves.reasonPlaceholder")}
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.keepIt")}
          </button>
          <button type="submit" className="btn danger" disabled={save.isPending}>
            {t("moves.dropSubmit")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
