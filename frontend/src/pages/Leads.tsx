import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { SimpleList } from "../components/SimpleList";
import { ErrorBox } from "../components/States";
import { translate } from "../i18n";
import { api, ApiError } from "../lib/api";
import { formatDate } from "../lib/format";
import type { Lead } from "../lib/types";
import { LEAD_STATUSES, LeadDialog, leadStatusLabel } from "./CarDetail";

const LEAD_PARAM = "lead";
const RECORD_ID = /^[1-9]\d*$/;
const NOT_FOUND = 404;

const isNotFound = (error: unknown) => error instanceof ApiError && error.status === NOT_FOUND;

function useLeadInAddress() {
  const [params, setParams] = useSearchParams();
  const id = params.get(LEAD_PARAM) ?? "";
  const isValid = RECORD_ID.test(id);
  const { data, error, refetch } = useQuery({
    queryKey: ["lead", id],
    queryFn: () => api.get<Lead>(`/leads/${id}`),
    enabled: isValid,
    gcTime: 0,
  });
  const clear = () => {
    if (!params.has(LEAD_PARAM)) return;
    const rest = new URLSearchParams(params);
    rest.delete(LEAD_PARAM);
    setParams(rest, { replace: true });
  };
  if (id && !isValid) return { error: new Error(translate("leads.notFound", { id })), clear };
  return {
    lead: data,
    error: data ? null : error,
    retry: isNotFound(error) ? undefined : refetch,
    clear,
  };
}

export function Leads() {
  const { t } = useTranslation();
  const [status, setStatus] = useState("");
  const [overdue, setOverdue] = useState(false);
  const [editing, setEditing] = useState<Lead | "new" | null>(null);
  const addressed = useLeadInAddress();
  const shown = addressed.lead ?? editing;
  const closeForm = () => {
    setEditing(null);
    addressed.clear();
  };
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
      {addressed.error && <ErrorBox error={addressed.error} retry={addressed.retry} />}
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
      {shown && (
        <LeadDialog
          key={shown === "new" ? shown : shown.id}
          lead={shown === "new" ? undefined : shown}
          onClose={closeForm}
        />
      )}
    </>
  );
}
