import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { api } from "../lib/api";
import { formatMoney } from "../lib/money";
import { useAction } from "../lib/queries";
import type { Customer, Lead } from "../lib/types";
import { LeadDialog } from "./CarDetail";

const FIELDS: FieldDef[] = [
  { name: "name", label: "Name", required: true },
  { name: "city", label: "City" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "email", label: "Email", type: "email" },
  { name: "notes", label: "Notes", type: "textarea" },
];

export function Customers() {
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Customer>("/customers", b), {
    success: "Customer added.",
    onSuccess: (c) => nav(`/customers/${c.id}`),
  });
  return (
    <>
      <PageHeader
        title="Customers"
        sub="People who reserve and buy cars"
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            Add customer
          </button>
        }
      />
      <SimpleList<Customer>
        path="/customers"
        searchLabel="Name, phone or email"
        empty="No customers yet."
        defaultSort="name"
        href={(c) => `/customers/${c.id}`}
        columns={[
          {
            key: "name",
            label: "Name",
            sort: "name",
            render: (c) => <span className="font-semibold text-strong">{c.name}</span>,
          },
          { key: "city", label: "City", sort: "city", render: (c) => c.city ?? "—" },
          {
            key: "phone",
            label: "Phone",
            render: (c) => <span className="mono">{c.phone ?? "—"}</span>,
            phoneHidden: true,
          },
          { key: "email", label: "Email", render: (c) => c.email ?? "—", phoneHidden: true },
        ]}
      />
      {adding && (
        <RecordForm
          title="Add customer"
          fields={FIELDS}
          initial={blankFrom(FIELDS)}
          submitLabel="Add customer"
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function CustomerDetail() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [lead, setLead] = useState<Lead | "new" | null>(null);
  const {
    data: c,
    error,
    isLoading,
  } = useQuery({
    queryKey: ["customer", id],
    queryFn: () => api.get<Customer>(`/customers/${id}`),
  });
  const save = useAction((b: unknown) => api.patch(`/customers/${id}`, b), {
    success: "Customer saved.",
  });
  const del = useAction(() => api.del(`/customers/${id}`), {
    success: "Customer deleted.",
    onSuccess: () => nav("/customers"),
  });
  if (isLoading) return <Loading />;
  if (error || !c) return <ErrorBox error={error} />;
  return (
    <>
      <PageHeader
        title={c.name}
        sub={[c.city, c.phone, c.email].filter(Boolean).join(" · ") || "Customer"}
        actions={
          <>
            <button className="btn ghost" onClick={() => setEditing(true)}>
              Edit
            </button>
            <button
              className="btn ghost"
              onClick={() => del.mutate(undefined)}
              title="Only a customer with no leads or purchases can be deleted"
            >
              Delete
            </button>
          </>
        }
      />
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-2 items-start">
        <section className="panel">
          <h2 className="panel-title">
            Leads{" "}
            <button className="btn ghost small" onClick={() => setLead("new")}>
              <Icon name="plus" />
              Add lead
            </button>
          </h2>
          {c.leads?.length === 0 ? (
            <Empty>No leads yet.</Empty>
          ) : (
            <ul className="flex flex-col gap-1">
              {c.leads?.map((l, i) => (
                <li key={l.id}>
                  <button
                    type="button"
                    className="w-full text-left grid grid-cols-[1fr_auto] gap-x-3 px-3 py-2 rounded-[10px] cursor-pointer"
                    style={{ background: i % 2 === 0 ? "var(--faint)" : undefined }}
                    onClick={() => setLead(l)}
                  >
                    <span className="font-semibold text-strong">
                      {l.car ? l.car.label : "No car picked yet"}
                    </span>
                    <span className="badge neutral">{l.status}</span>
                    <span className={`text-[12px] ${l.overdue ? "text-over" : "text-muted"}`}>
                      {l.follow_up_on ? `Follow up ${l.follow_up_on}` : "No follow-up"}
                      {l.notes ? ` · ${l.notes}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2 className="panel-title">Reservations and purchases</h2>
          {c.purchases?.length === 0 ? (
            <Empty>Nothing bought yet.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {c.purchases?.map((p) => (
                  <tr
                    key={p.sale_id}
                    className="clickable"
                    onClick={() => nav(`/cars/${p.car_id}?tab=sale`)}
                  >
                    <td>
                      <Link className="ink-link" to={`/cars/${p.car_id}?tab=sale`}>
                        {p.car}
                      </Link>
                    </td>
                    <td>
                      <span className={`badge ${p.status === "cancelled" ? "stuck" : "selling"}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="mono">{p.sold_on ?? p.reserved_on ?? "—"}</td>
                    <td className="num">{formatMoney(p.sale_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {editing && (
        <RecordForm
          title="Edit customer"
          fields={FIELDS}
          initial={blankFrom(FIELDS, c)}
          submitLabel="Save customer"
          onSubmit={(v) => save.mutateAsync(v)}
          onClose={() => setEditing(false)}
        />
      )}
      {lead && (
        <LeadDialog
          customerId={c.id}
          lead={lead === "new" ? undefined : lead}
          onClose={() => setLead(null)}
        />
      )}
    </>
  );
}
