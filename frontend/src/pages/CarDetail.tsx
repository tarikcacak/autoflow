import * as Menu from "@radix-ui/react-dropdown-menu";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { StageBadge, StuckBadge } from "../components/Badge";
import { Dialog } from "../components/Dialog";
import { Field, FormError } from "../components/Field";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { MoneyInput } from "../components/MoneyInput";
import { useMoves } from "../components/MoveController";
import { RecordAuthors, personName } from "../components/RecordAuthors";
import { Empty, ErrorBox, Loading } from "../components/States";
import { useToast } from "../components/Toast";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { useFileOpener, useFileUrl } from "../lib/file-url";
import { applyServerErrors, moneyIn, todayISO } from "../lib/forms";
import { formatDate, formatDateTime, formatDecimalText, formatNumber } from "../lib/format";
import { centsToInput, formatMoney, rateToInput } from "../lib/money";
import { useAction, useCar, useCustomerOptions, useSupplierOptions } from "../lib/queries";
import { cardMoves, stageLabel } from "../lib/stages";
import type { Car, Cost, Doc, Financials, Lead, Page, Sale, TimelineEvent } from "../lib/types";
import { costSchema, vinField, yearField, type CostForm } from "../lib/validation";
import { z } from "zod";

const TABS = ["overview", "timeline", "costs", "documents", "sale"] as const;
const BYTES_PER_KB = 1024;
const MAX_UPLOAD_MB = 20;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * BYTES_PER_KB * BYTES_PER_KB;
const FUELS = ["petrol", "diesel", "hybrid", "electric", "lpg", "other"] as const;

export function CarDetail() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const { data: car, error, isLoading, refetch } = useCar(id);
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") ?? "overview") as (typeof TABS)[number];
  if (isLoading) return <Loading />;
  if (error || !car)
    return (
      <>
        <PageHeader title={t("car.title")} />
        <ErrorBox error={error} retry={refetch} />
      </>
    );
  return (
    <>
      <PageHeader
        title={
          <>
            {car.make} {car.model} <span className="text-muted font-normal">{car.year}</span>
          </>
        }
        sub={<CarSub car={car} />}
      />
      <CarActions car={car} />
      <div className="tabs-row" role="tablist" aria-label={t("car.tabsAria")}>
        {TABS.map((key) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className="tab-btn"
            onClick={() => setParams({ tab: key }, { replace: true })}
          >
            {t(`car.tabs.${key}`)}
          </button>
        ))}
      </div>
      {tab === "overview" && <Overview car={car} />}
      {tab === "timeline" && <Timeline carId={car.id} />}
      {tab === "costs" && <Costs car={car} />}
      {tab === "documents" && <Documents carId={car.id} />}
      {tab === "sale" && <SaleTab car={car} />}
    </>
  );
}

function CarSub({ car }: { car: Car }) {
  const { t } = useTranslation();
  const toast = useToast();
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {car.vin ? (
        <span className="inline-flex items-center gap-1">
          <span className="mono text-ink" data-testid="car-vin">
            {car.vin}
          </span>
          <button
            className="link inline-flex"
            aria-label={t("car.copyVin")}
            title={t("car.copyVin")}
            onClick={() =>
              navigator.clipboard?.writeText(car.vin!).then(() => toast(t("car.vinCopied")))
            }
          >
            <Icon name="copy" className="!w-[15px] !h-[15px]" />
          </button>
        </span>
      ) : (
        <span>{t("common.noVinYet")}</span>
      )}
      {car.status === "dropped" ? (
        <span className="badge neutral">{t("common.dropped")}</span>
      ) : (
        <StageBadge stage={car.stage} />
      )}
      {car.status === "active" && (
        <span className={car.stuck ? "text-over font-medium" : ""}>
          {car.stage_limit !== null
            ? t("car.daysInStageOfLimit", { count: car.days_in_stage, limit: car.stage_limit })
            : t("car.daysInStage", { count: car.days_in_stage })}
        </span>
      )}
      {car.stuck && <StuckBadge count={1} label={t("car.overBadge", { count: car.over })} />}
      {car.is_sample && <span className="badge neutral">{t("common.sampleData")}</span>}
    </span>
  );
}

function CarActions({ car }: { car: Car }) {
  const { t } = useTranslation();
  const { move, cancel, drop, busy } = useMoves();
  const nav = useNavigate();
  const m = cardMoves(car);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const restore = useAction(() => api.post<Car>(`/cars/${car.id}/restore`), {
    success: t("car.restored"),
  });
  const del = useAction(() => api.del(`/cars/${car.id}`), {
    success: t("car.deleted"),
    onSuccess: () => nav("/inventory"),
  });
  const canDelete = car.stage === "sourcing";
  return (
    <div className="flex flex-wrap items-center gap-2 -mt-2">
      {m.locked && (
        <span className="badge info">
          <Icon name="lock" className="!w-[13px] !h-[13px]" />
          {t("car.inShipment", { reference: m.locked })}
        </span>
      )}
      {car.status === "dropped" && (
        <>
          <span className="text-muted">
            {t("car.droppedReason", { reason: car.dropped_reason })}
          </span>
          <button
            className="btn primary"
            onClick={() => restore.mutate(undefined)}
            disabled={restore.isPending}
          >
            {t("car.restore")}
          </button>
        </>
      )}
      {m.next && (
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => move(car, m.next!.stage)}
          data-testid="primary-move"
        >
          {t("car.moveTo", { stage: m.next.label })} <Icon name="arrow" />
        </button>
      )}
      <Menu.Root>
        <Menu.Trigger className="btn ghost" aria-label={t("car.moreActions")}>
          <Icon name="more" />
          {t("car.more")}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="menu" align="start" sideOffset={6}>
            <Menu.Item
              className="menu-item"
              disabled={!m.back || m.back.cancel}
              onSelect={() => m.back && move(car, m.back.stage)}
            >
              <Icon name="back" />
              {m.back && !m.back.cancel
                ? t("car.moveBackTo", { stage: m.back.label })
                : t("car.moveBack")}
            </Menu.Item>
            <Menu.Item
              className="menu-item"
              disabled={!car.actions.cancel}
              onSelect={() => cancel(car)}
            >
              <Icon name="x" />
              {car.stage === "sold" ? t("car.cancelSale") : t("car.cancelReservation")}
            </Menu.Item>
            {car.actions.restore ? (
              <Menu.Item className="menu-item" onSelect={() => restore.mutate(undefined)}>
                <Icon name="arrow" />
                {t("car.restore")}
              </Menu.Item>
            ) : (
              <Menu.Item
                className="menu-item"
                disabled={!car.actions.drop}
                onSelect={() => drop(car)}
              >
                <Icon name="alert" />
                {t("car.dropCar")}
              </Menu.Item>
            )}
            <Menu.Item
              className="menu-item"
              disabled={!canDelete}
              onSelect={() => setConfirmDelete(true)}
            >
              <Icon name="trash" />
              {t("car.deleteCar")}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <Dialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("car.deleteTitle")}
        description={t("car.deleteDescription")}
      >
        <div className="flex justify-end gap-2">
          <button className="btn ghost" onClick={() => setConfirmDelete(false)}>
            {t("common.keepIt")}
          </button>
          <button
            className="btn danger"
            onClick={() => {
              setConfirmDelete(false);
              del.mutate(undefined);
            }}
          >
            {t("car.deleteCar")}
          </button>
        </div>
      </Dialog>
    </div>
  );
}

const overviewSchema = z.object({
  vin: vinField,
  make: z.string().trim().min(1, "validation.make"),
  model: z.string().trim().min(1, "validation.model"),
  year: yearField,
  mileage_km: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d+$/.test(v), "validation.wholeKm"),
  fuel: z.string(),
  color: z.string(),
  location: z.string(),
  supplier_id: z.string(),
  asking: z.string(),
  currency: z.enum(["EUR", "BAM", "USD"]),
  rate: z.string(),
  notes: z.string(),
});
type OverviewForm = z.input<typeof overviewSchema>;

const inputText = (n: number | null) => (n !== null ? String(n) : "");
const numberOrNull = (v: string) => (v ? Number(v) : null);

const overviewValues = (car: Car): OverviewForm => ({
  vin: car.vin ?? "",
  make: car.make,
  model: car.model,
  year: car.year ? String(car.year) : "",
  mileage_km: inputText(car.mileage_km),
  fuel: car.fuel ?? "",
  color: car.color ?? "",
  location: car.location ?? "",
  supplier_id: car.supplier_id ? String(car.supplier_id) : "",
  asking: centsToInput(car.asking_price?.cents),
  currency: car.asking_price?.currency ?? "EUR",
  rate: "",
  notes: car.notes ?? "",
});

const overviewBody = (v: OverviewForm) => ({
  vin: v.vin || null,
  make: v.make,
  model: v.model,
  year: numberOrNull(v.year),
  mileage_km: numberOrNull(v.mileage_km),
  fuel: v.fuel || null,
  color: v.color || null,
  location: v.location || null,
  supplier_id: numberOrNull(v.supplier_id),
  asking_price: v.asking.trim() ? moneyIn(v.asking, v.currency, v.rate) : null,
  notes: v.notes || null,
});

function Overview({ car }: { car: Car }) {
  const { t } = useTranslation();
  const suppliers = useSupplierOptions();
  const [formError, setFormError] = useState<string | null>(null);
  const values = overviewValues(car);
  // The saved supplier needs an option before the list arrives, or the browser shows "No supplier".
  const savedSupplier = car.supplier_id ? [{ id: car.supplier_id, name: car.supplier_name }] : [];
  const supplierOptions = suppliers.data ?? savedSupplier;
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    formState: { errors, isDirty, isSubmitting },
    reset,
  } = useForm<OverviewForm>({
    resolver: zodResolver(overviewSchema),
    values,
  });
  const save = useAction((body: unknown) => api.patch<Car>(`/cars/${car.id}`, body), {
    quiet422: true,
    success: t("overview.saved"),
  });
  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await save.mutateAsync(overviewBody(v));
    } catch (e) {
      setFormError(applyServerErrors(e, setError, { asking_price: "asking" }) || null);
    }
  });
  const e = (k: keyof OverviewForm) => errors[k]?.message;
  return (
    <div className="grid gap-6 grid-cols-1 lg:grid-cols-[2fr_1fr]">
      <form className="panel flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <h2 className="panel-title">{t("overview.details")}</h2>
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
          <Field label={t("addCar.vin")} error={e("vin")}>
            {(id, inv) => (
              <input
                id={id}
                className="input mono uppercase"
                maxLength={17}
                aria-invalid={inv}
                {...register("vin")}
              />
            )}
          </Field>
          <Field label={t("addCar.supplier")} error={e("supplier_id")}>
            {(id) => (
              <select id={id} className="input" {...register("supplier_id")}>
                <option value="">{t("overview.noSupplier")}</option>
                {supplierOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("addCar.make")} error={e("make")}>
            {(id, inv) => (
              <input id={id} className="input" aria-invalid={inv} {...register("make")} />
            )}
          </Field>
          <Field label={t("addCar.model")} error={e("model")}>
            {(id, inv) => (
              <input id={id} className="input" aria-invalid={inv} {...register("model")} />
            )}
          </Field>
          <Field label={t("addCar.year")} error={e("year")}>
            {(id, inv) => (
              <input
                id={id}
                className="input mono"
                inputMode="numeric"
                aria-invalid={inv}
                {...register("year")}
              />
            )}
          </Field>
          <Field label={t("overview.mileage")} error={e("mileage_km")}>
            {(id, inv) => (
              <input
                id={id}
                className="input mono"
                inputMode="numeric"
                aria-invalid={inv}
                {...register("mileage_km")}
              />
            )}
          </Field>
          <Field label={t("overview.fuel")}>
            {(id) => (
              <select id={id} className="input" {...register("fuel")}>
                <option value="">{t("common.notSet")}</option>
                {FUELS.map((f) => (
                  <option key={f} value={f}>
                    {t(`fuels.${f}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("overview.color")}>
            {(id) => <input id={id} className="input" {...register("color")} />}
          </Field>
          <Field label={t("common.location")} className="sm:col-span-2">
            {(id) => (
              <input
                id={id}
                className="input"
                placeholder={t("overview.locationPlaceholder")}
                {...register("location")}
              />
            )}
          </Field>
        </div>
        <MoneyInput
          label={t("overview.askingPrice")}
          amountName="asking"
          register={register}
          watch={watch}
          errors={errors}
          setValue={setValue}
        />
        <Field label={t("common.notes")}>
          {(id) => <textarea id={id} className="input" rows={3} {...register("notes")} />}
        </Field>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn ghost"
            disabled={!isDirty}
            onClick={() => reset(values)}
          >
            {t("overview.undo")}
          </button>
          <button type="submit" className="btn primary" disabled={!isDirty || isSubmitting}>
            {t("overview.save")}
          </button>
        </div>
      </form>
      <div className="flex flex-col gap-6">
        <section className="panel">
          <h2 className="panel-title">{t("overview.links")}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">{t("addCar.supplier")}</dt>
            <dd>
              {car.supplier_id ? (
                <Link className="ink-link" to={`/suppliers/${car.supplier_id}`}>
                  {car.supplier_name}
                </Link>
              ) : (
                "—"
              )}
            </dd>
            <dt className="text-muted">{t("overview.shipment")}</dt>
            <dd className="flex flex-col gap-1">
              {car.shipments?.length
                ? car.shipments.map((s) => (
                    <Link key={s.id} className="ink-link" to={`/shipments/${s.id}`}>
                      {s.reference}{" "}
                      <span className="text-muted font-normal">· {stageLabel(s.stage)}</span>
                    </Link>
                  ))
                : "—"}
            </dd>
            <dt className="text-muted">{t("overview.landedCost")}</dt>
            <dd className="mono">{formatMoney(car.landed_cost)}</dd>
          </dl>
          <RecordAuthors record={car} className="mt-4" />
        </section>
      </div>
    </div>
  );
}

function Timeline({ carId }: { carId: number }) {
  const { t } = useTranslation();
  const { data, error, isLoading } = useQuery({
    queryKey: ["timeline", carId],
    queryFn: () => api.get<TimelineEvent[]>(`/cars/${carId}/timeline`),
  });
  if (isLoading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <section className="panel" data-testid="timeline">
      <h2 className="panel-title">
        {t("timeline.title")} <small>{t("timeline.events", { count: data!.length })}</small>
      </h2>
      <ol className="flex flex-col">
        {data!.map((ev, i) => (
          <li key={ev.id} className="grid grid-cols-[18px_1fr] gap-3" data-testid="timeline-event">
            <div className="flex flex-col items-center">
              <span
                className="w-[10px] h-[10px] rounded-full mt-[5px]"
                style={{
                  background:
                    ev.kind === "cancel" || ev.kind === "drop"
                      ? "var(--raspberry)"
                      : "var(--sea-green)",
                }}
              />
              {i < data!.length - 1 && (
                <span className="flex-1 w-[2px] my-1" style={{ background: "var(--faint)" }} />
              )}
            </div>
            <div className="pb-5">
              <div className="flex flex-wrap gap-2 items-center">
                <b className="text-strong">{t(`timeline.kinds.${ev.kind}`)}</b>
                {ev.from_stage && <StageBadge stage={ev.from_stage} short />}
                {ev.from_stage && ev.to_stage && (
                  <Icon name="arrow" className="!w-[14px] !h-[14px] text-muted" />
                )}
                {ev.to_stage && <StageBadge stage={ev.to_stage} short />}
                <span className="text-muted text-[12px] mono">{formatDateTime(ev.at)}</span>
                <span className="text-muted text-[12px]">{personName(ev.created_by)}</span>
              </div>
              {ev.note && <p className="mt-1">{ev.note}</p>}
              {ev.shipment && (
                <Link className="ink-link text-[12px]" to={`/shipments/${ev.shipment.id}`}>
                  {t("timeline.shipment", { reference: ev.shipment.reference })}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const CATEGORIES = ["purchase", "transport", "customs_duty", "vat", "repair", "other"] as const;
const categoryLabel = (key: string) => translate(`categories.${key}`);

function Costs({ car }: { car: Car }) {
  const { t } = useTranslation();
  const costs = useQuery({
    queryKey: ["costs", car.id],
    queryFn: () => api.get<Cost[]>(`/cars/${car.id}/costs`),
  });
  const fin = useQuery({
    queryKey: ["financials", car.id],
    queryFn: () => api.get<Financials>(`/cars/${car.id}/financials`),
  });
  const remove = useAction((id: number) => api.del(`/costs/${id}`), {
    success: t("costs.removed"),
  });
  const f = fin.data;
  return (
    <div className="grid gap-6 grid-cols-1 lg:grid-cols-[2fr_1fr] items-start">
      <div className="flex flex-col gap-6">
        <section className="panel">
          <h2 className="panel-title">
            {t("costs.lines")} <small>{t("costs.linesHint")}</small>
          </h2>
          {costs.error && <ErrorBox error={costs.error} />}
          {costs.data && costs.data.length === 0 && <Empty>{t("costs.none")}</Empty>}
          {costs.data && costs.data.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table" data-testid="costs-table">
                <thead>
                  <tr>
                    <th>{t("costs.category")}</th>
                    <th>{t("costs.description")}</th>
                    <th>{t("costs.date")}</th>
                    <th className="text-right">{t("costs.amount")}</th>
                    <th className="text-right">{t("costs.inEur")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {costs.data.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {categoryLabel(c.category)}
                        {c.category === "vat" && (
                          <span className="badge neutral ml-2">
                            {c.vat_reclaimable ? t("costs.reclaimable") : t("costs.notReclaimable")}
                          </span>
                        )}
                      </td>
                      <td>
                        {c.description ?? "—"}
                        <RecordAuthors record={c} className="min-w-[220px]" />
                      </td>
                      <td className="mono">{formatDate(c.incurred_on)}</td>
                      <td className="num">
                        {formatMoney(c.amount)}
                        {c.amount.currency === "USD" && (
                          <div className="text-[11px] text-muted">
                            {t("costs.atRate", { rate: rateToInput(c.rate_to_eur) })}
                          </div>
                        )}
                      </td>
                      <td
                        className="num"
                        style={
                          !c.counts_in_landed_cost
                            ? { textDecoration: "line-through", color: "var(--muted)" }
                            : undefined
                        }
                        title={!c.counts_in_landed_cost ? t("costs.leftOut") : undefined}
                      >
                        {formatMoney(c.eur)}
                      </td>
                      <td className="text-right">
                        <button
                          className="link"
                          aria-label={t("costs.removeCost", {
                            category: categoryLabel(c.category),
                          })}
                          onClick={() => remove.mutate(c.id)}
                        >
                          <Icon name="trash" className="!w-[15px] !h-[15px]" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <AddCostForm carId={car.id} />
      </div>
      <section className="panel" data-testid="financials">
        <h2 className="panel-title">
          {t("costs.summary")} <small>EUR</small>
        </h2>
        {f && (
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 gap-x-4">
            {Object.entries(f.by_category)
              .filter(([, v]) => v.cents !== 0)
              .map(([k, v]) => (
                <div key={k} className="contents text-muted">
                  <dt>{categoryLabel(k)}</dt>
                  <dd className="mono text-right">{formatMoney(v)}</dd>
                </div>
              ))}
            <dt className="font-semibold text-strong pt-2">{t("costs.landedCost")}</dt>
            <dd
              className="mono text-right font-semibold text-strong pt-2"
              data-testid="landed-cost"
            >
              {formatMoney(f.landed_cost)}
            </dd>
            {f.reclaimable_vat.cents > 0 && (
              <>
                <dt className="text-muted text-[12px]">{t("costs.reclaimableNotCounted")}</dt>
                <dd className="mono text-right text-muted text-[12px]">
                  {formatMoney(f.reclaimable_vat)}
                </dd>
              </>
            )}
            {f.net_sale ? (
              <>
                <dt className="text-muted pt-3">{t("costs.salePrice")}</dt>
                <dd className="mono text-right pt-3">{formatMoney(f.sale_price)}</dd>
                <dt className="text-muted">{t("costs.saleVat")}</dt>
                <dd className="mono text-right">{formatMoney(f.sale_vat)}</dd>
                <dt className="text-muted">{t("costs.netSale")}</dt>
                <dd className="mono text-right">{formatMoney(f.net_sale)}</dd>
                <dt className="font-semibold text-strong pt-2">{t("costs.profit")}</dt>
                <dd
                  className="mono text-right font-semibold pt-2 text-[18px]"
                  data-testid="profit"
                  style={{ color: f.profit!.cents < 0 ? "var(--over)" : "var(--green-text)" }}
                >
                  {formatMoney(f.profit)}
                </dd>
                <dt className="text-muted">{t("costs.margin")}</dt>
                <dd className="mono text-right">{formatDecimalText(f.margin)}%</dd>
              </>
            ) : (
              <p className="col-span-2 text-muted text-[13px] pt-3">{t("costs.profitLater")}</p>
            )}
          </dl>
        )}
      </section>
    </div>
  );
}

function AddCostForm({ carId }: { carId: number }) {
  const { t } = useTranslation();
  const [formError, setFormError] = useState<string | null>(null);
  const blank: CostForm = {
    category: "transport",
    description: "",
    amount: "",
    currency: "EUR",
    rate: "",
    vat_reclaimable: "",
    incurred_on: todayISO(),
  };
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<CostForm>({
    resolver: zodResolver(costSchema),
    defaultValues: blank,
  });
  const save = useAction((body: unknown) => api.post<Cost>(`/cars/${carId}/costs`, body), {
    quiet422: true,
    success: t("costs.added"),
  });
  const category = useWatch({ control, name: "category" });
  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await save.mutateAsync({
        category: v.category,
        description: v.description || null,
        amount: moneyIn(v.amount, v.currency, v.rate),
        vat_reclaimable: v.category === "vat" ? v.vat_reclaimable === "yes" : null,
        incurred_on: v.incurred_on || null,
      });
      reset({ ...blank, currency: v.currency, rate: v.rate });
    } catch (e) {
      setFormError(applyServerErrors(e, setError) || null);
    }
  });
  return (
    <form
      className="panel flex flex-col gap-4"
      onSubmit={onSubmit}
      noValidate
      data-testid="add-cost"
    >
      <h2 className="panel-title">{t("costs.addTitle")}</h2>
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-3">
        <Field label={t("costs.category")} error={errors.category?.message}>
          {(id) => (
            <select id={id} className="input" {...register("category")}>
              {CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {categoryLabel(k)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("costs.description")} className="sm:col-span-2">
          {(id) => (
            <input
              id={id}
              className="input"
              {...register("description")}
              placeholder={t("costs.descriptionPlaceholder")}
            />
          )}
        </Field>
      </div>
      <MoneyInput
        label={t("costs.amount")}
        amountName="amount"
        register={register}
        watch={watch}
        errors={errors}
        setValue={setValue}
      />
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
        <Field label={t("costs.date")}>
          {(id) => <input id={id} type="date" className="input" {...register("incurred_on")} />}
        </Field>
        {category === "vat" && (
          <Field
            label={t("costs.reclaimQuestion")}
            error={errors.vat_reclaimable?.message}
            hint={t("costs.reclaimHint")}
          >
            {(id, inv) => (
              <select id={id} className="input" aria-invalid={inv} {...register("vat_reclaimable")}>
                <option value="">{t("costs.pickOne")}</option>
                <option value="yes">{t("costs.reclaimYes")}</option>
                <option value="no">{t("costs.reclaimNo")}</option>
              </select>
            )}
          </Field>
        )}
      </div>
      <FormError message={formError} />
      <div className="flex justify-end">
        <button type="submit" className="btn primary" disabled={isSubmitting}>
          <Icon name="plus" />
          {t("costs.addTitle")}
        </button>
      </div>
    </form>
  );
}

function Documents({ carId }: { carId: number }) {
  const { t } = useTranslation();
  const docs = useQuery({
    queryKey: ["documents", carId],
    queryFn: () => api.get<Doc[]>(`/cars/${carId}/documents`),
  });
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const upload = useAction((file: File) => api.upload<Doc>(`/cars/${carId}/documents`, file), {
    success: (d) => t("documents.uploaded", { name: d.original_name }),
  });
  const remove = useAction((id: number) => api.del(`/documents/${id}`), {
    success: t("documents.removed"),
  });
  const openFile = useFileOpener();
  const openDocument = (doc: Doc) =>
    openFile(doc).catch((error: Error) => toast(error.message, "error"));
  const send = (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      if (f.size > MAX_UPLOAD_BYTES) {
        toast(t("documents.tooLarge", { name: f.name }), "error");
        continue;
      }
      upload.mutate(f);
    }
  };
  const photos = docs.data?.filter((d) => d.kind === "photo") ?? [];
  const files = docs.data?.filter((d) => d.kind === "document") ?? [];
  return (
    <div className="flex flex-col gap-6">
      <section
        className="panel flex flex-col items-center gap-3 py-8 text-center"
        style={over ? { boxShadow: "inset 0 0 0 2px var(--sea-green)" } : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          send(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" className="!w-7 !h-7 text-muted" />
        <p className="text-muted">{t("documents.drag")}</p>
        <button className="btn ghost" onClick={() => input.current?.click()}>
          {t("documents.choose")}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv"
          onChange={(e) => {
            send(e.target.files);
            e.target.value = "";
          }}
          data-testid="file-input"
        />
        <p className="text-[12px] text-muted">{t("documents.types")}</p>
      </section>
      <section className="panel">
        <h2 className="panel-title">
          {t("documents.photos")} <small>{photos.length}</small>
        </h2>
        {photos.length === 0 ? (
          <Empty>{t("documents.noPhotos")}</Empty>
        ) : (
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((p) => (
              <PhotoTile key={p.id} photo={p} onRemove={() => remove.mutate(p.id)} />
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2 className="panel-title">
          {t("documents.documents")} <small>{files.length}</small>
        </h2>
        {files.length === 0 ? (
          <Empty>{t("documents.noDocuments")}</Empty>
        ) : (
          <ul className="flex flex-col gap-1">
            {files.map((d, i) => (
              <DocumentRow
                key={d.id}
                doc={d}
                shaded={i % 2 === 0}
                onOpen={() => openDocument(d)}
                onRemove={() => remove.mutate(d.id)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PhotoTile({ photo, onRemove }: { photo: Doc; onRemove: () => void }) {
  const { t } = useTranslation();
  const { objectUrl, error } = useFileUrl(photo.url);
  return (
    <figure className="relative group">
      {objectUrl ? (
        <a href={objectUrl} target="_blank" rel="noreferrer">
          <img
            src={objectUrl}
            alt={photo.original_name}
            className="w-full aspect-[4/3] object-cover rounded-[10px]"
          />
        </a>
      ) : (
        <div
          className="w-full aspect-[4/3] rounded-[10px] p-3 text-[12px] text-muted"
          style={{ background: "var(--faint)" }}
        >
          {error?.message}
        </div>
      )}
      <figcaption className="text-[12px] text-muted mt-1 truncate">
        {photo.original_name}
      </figcaption>
      <RecordAuthors record={photo} />
      <button
        className="btn danger small absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus:opacity-100"
        aria-label={t("documents.remove", { name: photo.original_name })}
        onClick={onRemove}
      >
        <Icon name="trash" />
      </button>
    </figure>
  );
}

function DocumentRow({
  doc,
  shaded,
  onOpen,
  onRemove,
}: {
  doc: Doc;
  shaded: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <li
      className="flex items-center gap-3 px-3 py-2 rounded-[10px]"
      style={{ background: shaded ? "var(--faint)" : undefined }}
    >
      <Icon name="file" />
      <div className="flex-1 min-w-0">
        <button
          type="button"
          className="block max-w-full truncate text-left font-semibold text-strong cursor-pointer hover:underline"
          onClick={onOpen}
        >
          {doc.original_name}
        </button>
        <RecordAuthors record={doc} />
      </div>
      <span className="mono text-[12px] text-muted">
        {t("documents.size", { size: formatNumber(doc.size_bytes / BYTES_PER_KB) })}
      </span>
      <button
        className="link"
        aria-label={t("documents.remove", { name: doc.original_name })}
        onClick={onRemove}
      >
        <Icon name="trash" className="!w-[15px] !h-[15px]" />
      </button>
    </li>
  );
}

function SaleTab({ car }: { car: Car }) {
  const { t } = useTranslation();
  const sales = useQuery({
    queryKey: ["sales", car.id],
    queryFn: () => api.get<Sale[]>(`/cars/${car.id}/sales`),
  });
  const leads = useQuery({
    queryKey: ["leads", { car: car.id }],
    queryFn: () => api.get<Page<Lead>>("/leads", { car_id: car.id, page_size: 100 }),
  });
  const { move } = useMoves();
  const [addLead, setAddLead] = useState(false);
  return (
    <div className="grid gap-6 grid-cols-1 lg:grid-cols-[2fr_1fr] items-start">
      <section className="panel" data-testid="sales">
        <h2 className="panel-title">{t("sale.title")}</h2>
        {sales.data?.length === 0 && (
          <div className="flex flex-col items-center gap-3">
            <Empty>{t("sale.none")}</Empty>
            {car.stage === "listed" && car.status === "active" && (
              <button className="btn primary" onClick={() => move(car, "reserved")}>
                {t("sale.reserve")}
              </button>
            )}
          </div>
        )}
        <div className="flex flex-col gap-4">
          {sales.data?.map((s) => (
            <div
              key={s.id}
              className="rounded-xl p-4"
              style={{ background: s.status === "cancelled" ? "var(--stuck-bg)" : "var(--faint)" }}
              data-testid={`sale-${s.status}`}
            >
              <div className="flex items-center gap-2 mb-3">
                <span className={`badge ${s.status === "cancelled" ? "stuck" : "selling"}`}>
                  {t(`sale.statuses.${s.status}`)}
                </span>
                {s.customer && (
                  <Link className="ink-link" to={`/customers/${s.customer.id}`}>
                    {s.customer.name}
                  </Link>
                )}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                <dt className="text-muted">{t("sale.deposit")}</dt>
                <dd className="mono">{formatMoney(s.deposit)}</dd>
                <dt className="text-muted">{t("sale.reservedOn")}</dt>
                <dd className="mono">{formatDate(s.reserved_on)}</dd>
                {s.sale_price && (
                  <>
                    <dt className="text-muted">{t("sale.salePrice")}</dt>
                    <dd className="mono">
                      {formatMoney(s.sale_price)}{" "}
                      <span className="text-muted">
                        {t("sale.inclVat", { vat: formatMoney(s.sale_vat) })}
                      </span>
                    </dd>
                  </>
                )}
                {s.net_sale && (
                  <>
                    <dt className="text-muted">{t("sale.netSale")}</dt>
                    <dd className="mono">{formatMoney(s.net_sale)}</dd>
                  </>
                )}
                {s.sold_on && (
                  <>
                    <dt className="text-muted">{t("sale.soldOn")}</dt>
                    <dd className="mono">{formatDate(s.sold_on)}</dd>
                  </>
                )}
                {s.delivered_on && (
                  <>
                    <dt className="text-muted">{t("sale.deliveredOn")}</dt>
                    <dd className="mono">{formatDate(s.delivered_on)}</dd>
                  </>
                )}
                {s.status === "cancelled" && (
                  <>
                    <dt className="text-muted">{t("sale.cancelledOn")}</dt>
                    <dd className="mono">{formatDate(s.cancelled_on)}</dd>
                    <dt className="text-muted">{t("sale.deposit")}</dt>
                    <dd className="font-semibold" data-testid="deposit-outcome">
                      {s.deposit_outcome === "kept"
                        ? t("sale.outcomes.kept")
                        : t("sale.outcomes.refunded")}
                    </dd>
                  </>
                )}
                {s.notes && (
                  <>
                    <dt className="text-muted">{t("common.notes")}</dt>
                    <dd>{s.notes}</dd>
                  </>
                )}
              </dl>
              <RecordAuthors record={s} className="mt-3" />
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2 className="panel-title">
          {t("sale.interested")}{" "}
          <button className="btn ghost small" onClick={() => setAddLead(true)}>
            <Icon name="plus" />
            {t("sale.addLead")}
          </button>
        </h2>
        {leads.data?.items.length === 0 && (
          <p className="text-muted text-[13px]">{t("sale.noLeads")}</p>
        )}
        <ul className="flex flex-col gap-2">
          {leads.data?.items.map((l) => (
            <li key={l.id} className="flex flex-col">
              <span className="flex gap-2 items-center">
                <Link className="ink-link" to={`/customers/${l.customer.id}`}>
                  {l.customer.name}
                </Link>
                <span className="badge neutral">{leadStatusLabel(l.status)}</span>
              </span>
              <span className={`text-[12px] ${l.overdue ? "text-over" : "text-muted"}`}>
                {l.follow_up_on
                  ? t("sale.followUp", { date: formatDate(l.follow_up_on) })
                  : t("sale.noFollowUp")}
                {l.notes ? ` · ${l.notes}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {addLead && <LeadDialog carId={car.id} onClose={() => setAddLead(false)} />}
    </div>
  );
}

export const LEAD_STATUSES = ["new", "contacted", "viewing", "negotiating", "won", "lost"];
export const leadStatusLabel = (status: string) => translate(`leadStatuses.${status}`);
const VIN_TAIL_LENGTH = 6;

type LeadValues = {
  customer_id: string;
  car_id: string;
  status: string;
  follow_up_on: string;
  notes: string;
};

const vinTail = (vin: string | null) =>
  vin ? `…${vin.slice(-VIN_TAIL_LENGTH)}` : translate("leads.noVin");

const initialLeadValues = (lead?: Lead, carId?: number, customerId?: number): LeadValues => ({
  customer_id: String(lead?.customer.id ?? customerId ?? ""),
  car_id: String(lead?.car?.id ?? carId ?? ""),
  status: lead?.status ?? "new",
  follow_up_on: lead?.follow_up_on ?? "",
  notes: lead?.notes ?? "",
});

const leadBody = (v: LeadValues) => ({
  customer_id: Number(v.customer_id),
  car_id: numberOrNull(v.car_id),
  status: v.status,
  follow_up_on: v.follow_up_on || null,
  notes: v.notes || null,
});

const leadFormError = (err: Record<string, string>) =>
  Object.keys(err).length && !err.customer_id ? Object.values(err)[0] : null;

export function LeadDialog({
  carId,
  customerId,
  lead,
  onClose,
}: {
  carId?: number;
  customerId?: number;
  lead?: Lead;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const customers = useCustomerOptions();
  const cars = useQuery({
    queryKey: ["cars", "lead-options"],
    queryFn: () => api.get<Page<Car>>("/cars", { page_size: 500, sort: "make" }),
  });
  const [v, setV] = useState(() => initialLeadValues(lead, carId, customerId));
  const [err, setErr] = useState<Record<string, string>>({});
  const save = useAction(
    (body: unknown) => (lead ? api.patch(`/leads/${lead.id}`, body) : api.post("/leads", body)),
    {
      quiet422: true,
      success: lead ? t("leads.saved") : t("leads.added"),
    },
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.customer_id) return setErr({ customer_id: "validation.customer" });
    try {
      await save.mutateAsync(leadBody(v));
      onClose();
    } catch (er) {
      setErr((er as { fields?: Record<string, string> }).fields ?? {});
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={lead ? t("leads.edit") : t("leads.add")}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label={t("common.customer")} error={err.customer_id}>
          {(id, inv) => (
            <select
              id={id}
              className="input"
              aria-invalid={inv}
              value={v.customer_id}
              onChange={(e) => setV({ ...v, customer_id: e.target.value })}
            >
              <option value="">{t("common.pickCustomer")}</option>
              {customers.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("common.car")} error={err.car_id}>
          {(id) => (
            <select
              id={id}
              className="input"
              value={v.car_id}
              onChange={(e) => setV({ ...v, car_id: e.target.value })}
            >
              <option value="">{t("leads.noCar")}</option>
              {cars.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.make} {c.model} {c.year} · {vinTail(c.vin)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("common.status")}>
            {(id) => (
              <select
                id={id}
                className="input"
                value={v.status}
                onChange={(e) => setV({ ...v, status: e.target.value })}
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {leadStatusLabel(s)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t("leads.followUpOn")}>
            {(id) => (
              <input
                id={id}
                type="date"
                className="input"
                value={v.follow_up_on}
                onChange={(e) => setV({ ...v, follow_up_on: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label={t("common.notes")}>
          {(id) => (
            <textarea
              id={id}
              className="input"
              rows={2}
              value={v.notes}
              onChange={(e) => setV({ ...v, notes: e.target.value })}
            />
          )}
        </Field>
        {lead && <RecordAuthors record={lead} />}
        <FormError message={leadFormError(err)} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={save.isPending}>
            {lead ? t("leads.save") : t("leads.add")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
