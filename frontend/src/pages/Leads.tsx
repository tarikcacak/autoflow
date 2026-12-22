import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { SimpleList } from "../components/SimpleList";
import { formatDate } from "../lib/format";
import type { Lead } from "../lib/types";
import { LEAD_STATUSES, LeadDialog, leadStatusLabel } from "./CarDetail";

export function Leads() {
  const { t } = useTranslation();
  const [status, setStatus] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [editing, setEditing] = useState<Lead | "new" | null>(null);
  return (
    <>
      <PageHeader
        title={t("leads.title")}
        sub={t("leads.sub")}
        actions={
          <button className="btn ghost" onClick={() => setEditing("new")}>
            <Icon name="plus" />
            {t("leads.add")}
          </button>
        }
      />
      <SimpleList<Lead>
        path="/leads"
        searchLabel={t("leads.searchPlaceholder")}
        empty={t("leads.empty")}
        defaultSort="follow_up_on"
        extraParams={{ status: status || undefined, overdue: overdue || undefined }}
        toolbar={
          <div className="flex flex-wrap gap-2 pb-[2px]">
            <select
              className="input !w-[160px]"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-label={t("common.status")}
            >
              <option value="">{t("leads.anyStatus")}</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {leadStatusLabel(s)}
                </option>
              ))}
            </select>
            <button
              className={`chip ${overdue ? "on" : ""}`}
              aria-pressed={overdue}
              onClick={() => setOverdue(!overdue)}
            >
              {t("leads.overdueOnly")}
            </button>
          </div>
        }
        columns={[
          {
            key: "customer",
            label: t("common.customer"),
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
            label: t("common.car"),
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
                <span className="text-muted">{t("leads.anyCar")}</span>
              ),
          },
          {
            key: "status",
            label: t("common.status"),
            sort: "status",
            render: (l) => <span className="badge neutral">{leadStatusLabel(l.status)}</span>,
          },
          {
            key: "follow",
            label: t("leads.followUp"),
            sort: "follow_up_on",
            render: (l) => (
              <span className={`mono ${l.overdue ? "text-over font-medium" : ""}`}>
                {formatDate(l.follow_up_on)}
                {l.overdue ? ` · ${t("leads.overdue")}` : l.due ? ` · ${t("leads.today")}` : ""}
              </span>
            ),
          },
          {
            key: "notes",
            label: t("common.notes"),
            render: (l) => l.notes ?? "",
            phoneHidden: true,
          },
          {
            key: "edit",
            label: "",
            render: (l) => (
              <button className="link" onClick={() => setEditing(l)}>
                {t("common.edit")}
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
