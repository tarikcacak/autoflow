import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Dialog } from "../components/Dialog";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { api } from "../lib/api";
import { useAction } from "../lib/queries";
import { SHIPMENT_STAGES, nextStage, prevStage, stageLabel } from "../lib/stages";
import type { Shipment } from "../lib/types";

const MODES = [
  { value: "truck", label: "Truck" },
  { value: "container", label: "Container" },
];
const FIELDS: FieldDef[] = [
  { name: "reference", label: "Reference", required: true, placeholder: "TR-0152" },
  { name: "mode", label: "Mode", type: "select", options: MODES, required: true },
  { name: "carrier", label: "Carrier" },
  { name: "tracking_number", label: "Tracking number" },
  { name: "origin", label: "Origin", placeholder: "Antwerp, BE" },
  { name: "destination", label: "Destination", placeholder: "Sarajevo, BA" },
  { name: "departed_on", label: "Departure", type: "date" },
  { name: "expected_arrival_on", label: "Expected arrival", type: "date" },
  { name: "notes", label: "Notes", type: "textarea" },
];

export function Shipments() {
  const [adding, setAdding] = useState(false);
  const [stage, setStage] = useState("");
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Shipment>("/shipments", b), {
    success: (s) => `Shipment ${s.reference} added.`,
    onSuccess: (s) => nav(`/shipments/${s.id}`),
  });
  return (
    <>
      <PageHeader
        title="Shipments"
        sub="Trucks and containers. Moving a shipment moves all of its cars."
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            Add shipment
          </button>
        }
      />
      <SimpleList<Shipment>
        path="/shipments"
        searchLabel="Reference, carrier or tracking number"
        empty="No shipments yet."
        href={(s) => `/shipments/${s.id}`}
        extraParams={{ stage: stage || undefined }}
        toolbar={
          <select
            className="input !w-[180px]"
            value={stage}
            onChange={(e) => setStage(e.target.value)}
            aria-label="Stage"
          >
            <option value="">Any stage</option>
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
            label: "Reference",
            sort: "reference",
            render: (s) => <span className="mono font-medium text-strong">{s.reference}</span>,
          },
          {
            key: "mode",
            label: "Mode",
            sort: "mode",
            render: (s) => (s.mode === "truck" ? "Truck" : "Container"),
            phoneHidden: true,
          },
          {
            key: "carrier",
            label: "Carrier",
            sort: "carrier",
            render: (s) => s.carrier ?? "—",
            phoneHidden: true,
          },
          {
            key: "stage",
            label: "Stage",
            sort: "stage",
            render: (s) => <StageBadge stage={s.stage} />,
          },
          { key: "cars", label: "Cars", num: true, sort: "car_count", render: (s) => s.car_count },
          {
            key: "dep",
            label: "Departure",
            sort: "departed_on",
            render: (s) => <span className="mono">{s.departed_on ?? "—"}</span>,
            phoneHidden: true,
          },
          {
            key: "eta",
            label: "Expected arrival",
            sort: "expected_arrival_on",
            render: (s) => (
              <span className="mono">
                {s.arrived_on ? `Arrived ${s.arrived_on}` : (s.expected_arrival_on ?? "—")}
              </span>
            ),
            phoneHidden: true,
          },
        ]}
      />
      {adding && (
        <RecordForm
          title="Add shipment"
          fields={FIELDS}
          initial={blankFrom(FIELDS, null, { mode: "truck", destination: "Sarajevo, BA" })}
          submitLabel="Add shipment"
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

const DASH = "—";
const UNKNOWN_PLACE = "?";
const shipmentModeLabel = (mode: string) => (mode === "truck" ? "Truck" : "Container");
const carsMoved = (n: number) => `${n} car${n === 1 ? "" : "s"} moved with it.`;

export function ShipmentDetail() {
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
    success: "Shipment saved.",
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
          title="Edit shipment"
          fields={FIELDS}
          initial={blankFrom(FIELDS, s as unknown as Record<string, unknown>)}
          submitLabel="Save shipment"
          onSubmit={(v) => save.mutateAsync(v)}
          onClose={() => setEditing(false)}
        />
      )}
      {adding && <AddCarsDialog shipment={s} onClose={() => setAdding(false)} />}
    </>
  );
}

function ShipmentHeader({ shipment: s }: { shipment: Shipment }) {
  const move = useAction(
    (to: string) => api.post<Shipment>(`/shipments/${s.id}/move`, { to_stage: to }),
    {
      success: (r) => `Shipment ${r.reference} is now ${r.stage_label}. ${carsMoved(r.car_count)}`,
    },
  );
  const nxt = s.stage !== "arrived" ? nextStage(s.stage) : null;
  const prv = s.stage !== "awaiting_pickup" ? prevStage(s.stage) : null;
  return (
    <PageHeader
      title={
        <>
          Shipment <span className="mono">{s.reference}</span>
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
              Mark {stageLabel(nxt).toLowerCase()} <Icon name="arrow" />
            </button>
          )}
          {prv && (
            <button
              className="btn ghost"
              onClick={() => move.mutate(prv)}
              disabled={move.isPending}
            >
              Back to {stageLabel(prv)}
            </button>
          )}
        </>
      }
    />
  );
}

function ShipmentDetailsPanel({ shipment: s, onEdit }: { shipment: Shipment; onEdit: () => void }) {
  const nav = useNavigate();
  const del = useAction(() => api.del(`/shipments/${s.id}`), {
    success: "Shipment deleted.",
    onSuccess: () => nav("/shipments"),
  });
  return (
    <section className="panel">
      <h2 className="panel-title">
        Details{" "}
        <span className="flex gap-2">
          <button className="btn ghost small" onClick={onEdit}>
            Edit
          </button>
          {s.car_count === 0 && (
            <button className="btn ghost small" onClick={() => del.mutate(undefined)}>
              Delete
            </button>
          )}
        </span>
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="text-muted">Tracking</dt>
        <dd className="mono">{s.tracking_number ?? DASH}</dd>
        <dt className="text-muted">Route</dt>
        <dd>
          {s.origin ?? UNKNOWN_PLACE} → {s.destination ?? UNKNOWN_PLACE}
        </dd>
        <dt className="text-muted">Departure</dt>
        <dd className="mono">{s.departed_on ?? DASH}</dd>
        <dt className="text-muted">Expected</dt>
        <dd className="mono">{s.expected_arrival_on ?? DASH}</dd>
        <dt className="text-muted">Arrived</dt>
        <dd className="mono">{s.arrived_on ?? DASH}</dd>
        <dt className="text-muted">Notes</dt>
        <dd>{s.notes ?? DASH}</dd>
      </dl>
      <p className="text-[12px] text-muted mt-4">
        {s.open
          ? "While the shipment has not arrived, its cars move only with it."
          : "The shipment has arrived. Its cars now move on their own."}
      </p>
    </section>
  );
}

function ShipmentCarsPanel({ shipment: s, onAdd }: { shipment: Shipment; onAdd: () => void }) {
  const remove = useAction((carId: number) => api.del(`/shipments/${s.id}/cars/${carId}`), {
    success: "Car removed from the shipment. Its stage did not change.",
  });
  return (
    <section className="panel">
      <h2 className="panel-title">
        Cars <small>{s.car_count}</small>
        {s.open && (
          <button className="btn ghost small" onClick={onAdd}>
            <Icon name="plus" />
            Add car
          </button>
        )}
      </h2>
      {s.cars?.length === 0 ? (
        <Empty>No cars in this shipment yet.</Empty>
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
                    Remove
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
    success: "Car added to the shipment.",
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Add cars to ${shipment.reference}`}
      description={`Only cars in ${stageLabel(shipment.stage)} that are not in another open shipment can be added.`}
    >
      {cands.data?.length === 0 && (
        <Empty>No cars are waiting in {stageLabel(shipment.stage)}.</Empty>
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
                {c.vin ?? "No VIN"}
                {c.location ? ` · ${c.location}` : ""}
              </span>
            </span>
            <button
              className="btn primary small"
              onClick={() => add.mutate(c.id)}
              disabled={add.isPending}
            >
              Add
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
