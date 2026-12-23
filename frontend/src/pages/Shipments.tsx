import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Dialog } from "../components/Dialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordAuthors } from "../components/RecordAuthors";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { useAction } from "../lib/queries";
import { SHIPMENT_STAGES, nextStage, prevStage, stageLabel } from "../lib/stages";
import type { Shipment } from "../lib/types";

const MODES = ["truck", "container"] as const;
const DEFAULT_DESTINATION = "Sarajevo, BA";
const shipmentModeLabel = (mode: string) => translate(`shipments.modes.${mode}`);
const shipmentFields = (): FieldDef[] => [
  {
    name: "reference",
    label: translate("shipments.reference"),
    required: true,
    placeholder: "TR-0152",
  },
  {
    name: "mode",
    label: translate("shipments.mode"),
    type: "select",
    options: MODES.map((m) => ({ value: m, label: shipmentModeLabel(m) })),
    required: true,
  },
  { name: "carrier", label: translate("shipments.carrier") },
  { name: "tracking_number", label: translate("shipments.trackingNumber") },
  { name: "origin", label: translate("shipments.origin"), placeholder: "Antwerp, BE" },
  {
    name: "destination",
    label: translate("shipments.destination"),
    placeholder: DEFAULT_DESTINATION,
  },
  { name: "departed_on", label: translate("shipments.departure"), type: "date" },
  { name: "expected_arrival_on", label: translate("shipments.expectedArrival"), type: "date" },
  { name: "notes", label: translate("common.notes"), type: "textarea" },
];

export function Shipments() {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [stage, setStage] = useState("");
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Shipment>("/shipments", b), {
    success: (s) => t("shipments.added", { reference: s.reference }),
    onSuccess: (s) => nav(`/shipments/${s.id}`),
  });
  return (
    <>
      <PageHeader
        title={t("shipments.title")}
        sub={t("shipments.sub")}
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t("shipments.add")}
          </button>
        }
      />
      <SimpleList<Shipment>
        path="/shipments"
        searchLabel={t("shipments.searchPlaceholder")}
        empty={t("shipments.empty")}
        href={(s) => `/shipments/${s.id}`}
        extraParams={{ stage: stage || undefined }}
        toolbar={
          <select
            className="input !w-[180px]"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            aria-label={t("common.stage")}
          >
            <option value="">{t("shipments.anyStage")}</option>
            {SHIPMENT_STAGES.map((s) => (
              <option key={s} value={s}>
                {stageLabel(s)}
              </option>
            ))}
          </select>
        }
        columns={[
          {
            key: "ref",
            label: t("shipments.reference"),
            sort: "reference",
            render: (s) => <span className="mono font-medium text-strong">{s.reference}</span>,
          },
          {
            key: "mode",
            label: t("shipments.mode"),
            sort: "mode",
            render: (s) => shipmentModeLabel(s.mode),
            phoneHidden: true,
          },
          {
            key: "carrier",
            label: t("shipments.carrier"),
            sort: "carrier",
            render: (s) => s.carrier ?? "—",
            phoneHidden: true,
          },
          {
            key: "stage",
            label: t("common.stage"),
            sort: "stage",
            render: (s) => <StageBadge stage={s.stage} />,
          },
          {
            key: "cars",
            label: t("common.cars"),
            num: true,
            sort: "car_count",
            render: (s) => s.car_count,
          },
          {
            key: "dep",
            label: t("shipments.departure"),
            sort: "departed_on",
            render: (s) => <span className="mono">{formatDate(s.departed_on)}</span>,
            phoneHidden: true,
          },
          {
            key: "eta",
            label: t("shipments.expectedArrival"),
            sort: "expected_arrival_on",
            render: (s) => (
              <span className="mono">
                {s.arrived_on
                  ? t("shipments.arrivedOn", { date: formatDate(s.arrived_on) })
                  : formatDate(s.expected_arrival_on)}
              </span>
            ),
            phoneHidden: true,
          },
        ]}
      />
      {adding && (
        <RecordForm
          title={t("shipments.add")}
          fields={shipmentFields()}
          initial={blankFrom(shipmentFields(), null, {
            mode: "truck",
            destination: DEFAULT_DESTINATION,
          })}
          submitLabel={t("shipments.add")}
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

const DASH = "—";
const UNKNOWN_PLACE = "?";
const carsMoved = (n: number) => translate("shipments.carsMoved", { count: n });

export function ShipmentDetail() {
  const { t } = useTranslation();
  const id = Number(useParams().id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const {
    data: s,
    error,
    isLoading,
  } = useQuery({
    queryKey: ["shipment", id],
    queryFn: () => api.get<Shipment>(`/shipments/${id}`),
  });
  const save = useAction((b: unknown) => api.patch(`/shipments/${id}`, b), {
    success: t("shipments.saved"),
  });
  if (isLoading) return <Loading />;
  if (error || !s) return <ErrorBox error={error} />;
  return (
    <>
      <ShipmentHeader shipment={s} />
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-[1fr_2fr] items-start">
        <ShipmentDetailsPanel shipment={s} onEdit={() => setEditing(true)} />
        <ShipmentCarsPanel shipment={s} onAdd={() => setAdding(true)} />
      </div>
      {editing && (
        <RecordForm
          title={t("shipments.edit")}
          fields={shipmentFields()}
          initial={blankFrom(shipmentFields(), s as unknown as Record<string, unknown>)}
          submitLabel={t("shipments.save")}
          onSubmit={(v) => save.mutateAsync(v)}
          onClose={() => setEditing(false)}
        />
      )}
      {adding && <AddCarsDialog shipment={s} onClose={() => setAdding(false)} />}
    </>
  );
}

function ShipmentHeader({ shipment: s }: { shipment: Shipment }) {
  const { t } = useTranslation();
  const move = useAction(
    (to: string) => api.post<Shipment>(`/shipments/${s.id}/move`, { to_stage: to }),
    {
      success: (r) =>
        t("shipments.nowStage", {
          reference: r.reference,
          stage: stageLabel(r.stage),
          moved: carsMoved(r.car_count),
        }),
    },
  );
  const nxt = s.stage !== "arrived" ? nextStage(s.stage) : null;
  const prv = s.stage !== "awaiting_pickup" ? prevStage(s.stage) : null;
  return (
    <PageHeader
      title={
        <>
          {t("shipments.titlePrefix")} <span className="mono">{s.reference}</span>
        </>
      }
      sub={
        <span className="flex gap-3 items-center flex-wrap">
          <StageBadge stage={s.stage} />
          {shipmentModeLabel(s.mode)}
          {s.carrier ? ` · ${s.carrier}` : ""}
        </span>
      }
      actions={
        <>
          {nxt && (
            <button
              className="btn info"
              onClick={() => move.mutate(nxt)}
              disabled={move.isPending}
              data-testid="shipment-next"
            >
              {t(`markStage.${nxt}`)} <Icon name="arrow" />
            </button>
          )}
          {prv && (
            <button
              className="btn ghost"
              onClick={() => move.mutate(prv)}
              disabled={move.isPending}
            >
              {t("shipments.backTo", { stage: stageLabel(prv) })}
            </button>
          )}
        </>
      }
    />
  );
}

function ShipmentDetailsPanel({ shipment: s, onEdit }: { shipment: Shipment; onEdit: () => void }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const del = useAction(() => api.del(`/shipments/${s.id}`), {
    success: t("shipments.deleted"),
    onSuccess: () => nav("/shipments"),
  });
  return (
    <section className="panel">
      <h2 className="panel-title">
        {t("shipments.details")}{" "}
        <span className="flex gap-2">
          <button className="btn ghost small" onClick={onEdit}>
            {t("common.edit")}
          </button>
          {s.car_count === 0 && (
            <button className="btn ghost small" onClick={() => del.mutate(undefined)}>
              {t("common.delete")}
            </button>
          )}
        </span>
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted">{t("shipments.tracking")}</dt>
        <dd className="mono">{s.tracking_number ?? DASH}</dd>
        <dt className="text-muted">{t("shipments.route")}</dt>
        <dd>
          {s.origin ?? UNKNOWN_PLACE} → {s.destination ?? UNKNOWN_PLACE}
        </dd>
        <dt className="text-muted">{t("shipments.departure")}</dt>
        <dd className="mono">{formatDate(s.departed_on)}</dd>
        <dt className="text-muted">{t("shipments.expected")}</dt>
        <dd className="mono">{formatDate(s.expected_arrival_on)}</dd>
        <dt className="text-muted">{t("shipments.arrived")}</dt>
        <dd className="mono">{formatDate(s.arrived_on)}</dd>
        <dt className="text-muted">{t("common.notes")}</dt>
        <dd>{s.notes ?? DASH}</dd>
      </dl>
      <p className="text-[12px] text-muted mt-4">
        {s.open ? t("shipments.openNote") : t("shipments.arrivedNote")}
      </p>
      <RecordAuthors record={s} className="mt-2" />
    </section>
  );
}

function ShipmentCarsPanel({ shipment: s, onAdd }: { shipment: Shipment; onAdd: () => void }) {
  const { t } = useTranslation();
  const remove = useAction((carId: number) => api.del(`/shipments/${s.id}/cars/${carId}`), {
    success: t("shipments.carRemoved"),
  });
  return (
    <section className="panel">
      <h2 className="panel-title">
        {t("common.cars")} <small>{s.car_count}</small>
        {s.open && (
          <button className="btn ghost small" onClick={onAdd}>
            <Icon name="plus" />
            {t("shipments.addCar")}
          </button>
        )}
      </h2>
      {s.cars?.length === 0 ? (
        <Empty>{t("shipments.noCars")}</Empty>
      ) : (
        <table className="table" data-testid="shipment-cars">
          <tbody>
            {s.cars?.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link className="ink-link" to={`/cars/${c.id}`}>
                    {c.make} {c.model}
                  </Link>{" "}
                  <span className="text-muted">{c.year}</span>
                </td>
                <td className="mono hidden md:table-cell">{c.vin ?? DASH}</td>
                <td>
                  <StageBadge stage={c.stage} short />
                </td>
                <td className="text-right">
                  <button className="link" onClick={() => remove.mutate(c.id)}>
                    {t("common.remove")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AddCarsDialog({ shipment, onClose }: { shipment: Shipment; onClose: () => void }) {
  const { t } = useTranslation();
  const cands = useQuery({
    queryKey: ["shipment-candidates", shipment.id],
    queryFn: () =>
      api.get<
        {
          id: number;
          vin: string | null;
          make: string;
          model: string;
          year: number | null;
          location: string | null;
        }[]
      >(`/shipments/${shipment.id}/candidates`),
  });
  const add = useAction((carId: number) => api.post(`/shipments/${shipment.id}/cars/${carId}`), {
    success: t("shipments.carAdded"),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("shipments.addCarsTitle", { reference: shipment.reference })}
      description={t("shipments.addCarsDescription", { stage: stageLabel(shipment.stage) })}
    >
      {cands.data?.length === 0 && (
        <Empty>{t("shipments.noneWaiting", { stage: stageLabel(shipment.stage) })}</Empty>
      )}
      <ul className="flex flex-col gap-1">
        {cands.data?.map((c, i) => (
          <li
            key={c.id}
            className="flex items-center gap-3 px-3 py-2 rounded-[10px]"
            style={{ background: i % 2 === 0 ? "var(--faint)" : undefined }}
          >
            <span className="flex-1">
              <b className="text-strong">
                {c.make} {c.model}
              </b>{" "}
              <span className="text-muted">{c.year}</span>
              <br />
              <span className="mono text-[12px] text-muted">
                {c.vin ?? t("common.noVin")}
                {c.location ? ` · ${c.location}` : ""}
              </span>
            </span>
            <button
              className="btn primary small"
              onClick={() => add.mutate(c.id)}
              disabled={add.isPending}
            >
              {t("common.add")}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
