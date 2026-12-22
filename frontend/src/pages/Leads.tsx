import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { SimpleList } from "../components/SimpleList";
import type { Lead } from "../lib/types";
import { LeadDialog } from "./CarDetail";

const STATUSES = ["new", "contacted", "viewing", "negotiating", "won", "lost"];

export function Leads() {
  const [status, setStatus] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [editing, setEditing] = useState<Lead | "new" | null>(null);
  return (
    <>
      <PageHeader
        title="Leads"
        sub="Who is interested in which car, and when to follow up"
        actions={
          <button className="btn ghost" onClick={() => setEditing("new")}>
            <Icon name="plus" />
            Add lead
          </button>
        }
      />
      <SimpleList<Lead>
        path="/leads"
        searchLabel="Customer or note"
        empty="No leads match."
        defaultSort="follow_up_on"
        extraParams={{ status: status || undefined, overdue: overdue || undefined }}
        toolbar={
          <div className="flex flex-wrap gap-2 pb-[2px]">
            <select
              className="input !w-[160px]"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label="Status"
            >
              <option value="">Any status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s[0].toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
            <button
              className={`chip ${overdue ? "on" : ""}`}
              aria-pressed={overdue}
              onClick={() => setOverdue(!overdue)}
            >
              Overdue only
            </button>
          </div>
        }
        columns={[
          {
            key: "customer",
            label: "Customer",
            render: (l) => (
              <Link
                className="ink-link"
                to={`/customers/${l.customer.id}`}
                onClick={(e) => e.stopPropagation()}
              >
                {l.customer.name}
              </Link>
            ),
          },
          {
            key: "car",
            label: "Car",
            render: (l) =>
              l.car ? (
                <Link
                  className="ink-link font-normal"
                  to={`/cars/${l.car.id}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {l.car.label}
                </Link>
              ) : (
                <span className="text-muted">Any</span>
              ),
          },
          {
            key: "status",
            label: "Status",
            sort: "status",
            render: (l) => <span className="badge neutral">{l.status}</span>,
          },
          {
            key: "follow",
            label: "Follow up",
            sort: "follow_up_on",
            render: (l) => (
              <span className={`mono ${l.overdue ? "text-over font-medium" : ""}`}>
                {l.follow_up_on ?? "—"}
                {l.overdue ? " · overdue" : l.due ? " · today" : ""}
              </span>
            ),
          },
          { key: "notes", label: "Notes", render: (l) => l.notes ?? "", phoneHidden: true },
          {
            key: "edit",
            label: "",
            render: (l) => (
              <button className="link" onClick={() => setEditing(l)}>
                Edit
              </button>
            ),
          },
        ]}
      />
      {editing && (
        <LeadDialog
          lead={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
