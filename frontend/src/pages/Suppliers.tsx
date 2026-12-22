import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { api } from "../lib/api";
import { useAction } from "../lib/queries";
import type { Supplier } from "../lib/types";

const KINDS = [
  { value: "auction", label: "Auction" },
  { value: "dealer", label: "Dealer" },
  { value: "private", label: "Private seller" },
];
const FIELDS: FieldDef[] = [
  { name: "name", label: "Name", required: true },
  { name: "kind", label: "Kind", type: "select", options: KINDS, required: true },
  { name: "country", label: "Country" },
  { name: "contact_name", label: "Contact" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "email", label: "Email", type: "email" },
  { name: "notes", label: "Notes", type: "textarea" },
];
const kindLabel = (k: string) => KINDS.find((x) => x.value === k)?.label ?? k;

export function Suppliers() {
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Supplier>("/suppliers", b), {
    success: "Supplier added.",
    onSuccess: (s) => nav(`/suppliers/${s.id}`),
  });
  return (
    <>
      <PageHeader
        title="Suppliers"
        sub="Auctions, dealers and private sellers you buy from"
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            Add supplier
          </button>
        }
      />
      <SimpleList<Supplier>
        path="/suppliers"
        searchLabel="Name, phone or email"
        empty="No suppliers yet."
        defaultSort="name"
        href={(s) => `/suppliers/${s.id}`}
        columns={[
          {
            key: "name",
            label: "Name",
            sort: "name",
            render: (s) => <span className="font-semibold text-strong">{s.name}</span>,
          },
          { key: "kind", label: "Kind", sort: "kind", render: (s) => kindLabel(s.kind) },
          {
            key: "country",
            label: "Country",
            sort: "country",
            render: (s) => s.country ?? "—",
            phoneHidden: true,
          },
          {
            key: "contact",
            label: "Contact",
            render: (s) => s.contact_name ?? "—",
            phoneHidden: true,
          },
          {
            key: "phone",
            label: "Phone",
            render: (s) => <span className="mono">{s.phone ?? "—"}</span>,
            phoneHidden: true,
          },
          { key: "cars", label: "Cars", num: true, render: (s) => s.car_count ?? 0 },
        ]}
      />
      {adding && (
        <RecordForm
          title="Add supplier"
          fields={FIELDS}
          initial={blankFrom(FIELDS, null, { kind: "dealer" })}
          submitLabel="Add supplier"
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function SupplierDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const {
    data: s,
    error,
    isLoading,
  } = useQuery({
    queryKey: ["supplier", id],
    queryFn: () => api.get<Supplier>(`/suppliers/${id}`),
  });
  const save = useAction((b: unknown) => api.patch(`/suppliers/${id}`, b), {
    success: "Supplier saved.",
  });
  const del = useAction(() => api.del(`/suppliers/${id}`), {
    success: "Supplier deleted.",
    onSuccess: () => nav("/suppliers"),
  });
  if (isLoading) return <Loading />;
  if (error || !s) return <ErrorBox error={error} />;
  return (
    <>
      <PageHeader
        title={s.name}
        sub={`${kindLabel(s.kind)}${s.country ? ` · ${s.country}` : ""}`}
        actions={
          <>
            <button className="btn ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button
              className="btn ghost"
              onClick={() => del.mutate(undefined)}
              title="Only a supplier with no cars can be deleted"
            >
              Delete
            </button>
          </>
        }
      />
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-[1fr_2fr] items-start">
        <section className="panel">
          <h2 className="panel-title">Contact</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">Contact</dt>
            <dd>{s.contact_name ?? "—"}</dd>
            <dt className="text-muted">Phone</dt>
            <dd className="mono">{s.phone ?? "—"}</dd>
            <dt className="text-muted">Email</dt>
            <dd>{s.email ?? "—"}</dd>
            <dt className="text-muted">Notes</dt>
            <dd>{s.notes ?? "—"}</dd>
          </dl>
        </section>
        <section className="panel">
          <h2 className="panel-title">
            Cars <small>{s.cars?.length ?? 0}</small>
          </h2>
          {s.cars?.length === 0 ? (
            <Empty>No cars from this supplier yet.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {s.cars?.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => nav(`/cars/${c.id}`)}>
                    <td>
                      <Link className="ink-link" to={`/cars/${c.id}`}>
                        {c.make} {c.model}
                      </Link>{" "}
                      <span className="text-muted">{c.year}</span>
                    </td>
                    <td className="mono hidden md:table-cell">{c.vin ?? "—"}</td>
                    <td>
                      {c.status === "dropped" ? (
                        <span className="badge neutral">Dropped</span>
                      ) : (
                        <StageBadge stage={c.stage} short />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {editing && (
        <RecordForm
          title="Edit supplier"
          fields={FIELDS}
          initial={blankFrom(FIELDS, s)}
          submitLabel="Save supplier"
          onSubmit={(v) => save.mutateAsync(v)}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
