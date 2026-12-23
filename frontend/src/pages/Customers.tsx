import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordAuthors } from "../components/RecordAuthors";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { formatMoney } from "../lib/money";
import { useAction } from "../lib/queries";
import type { Customer, Lead } from "../lib/types";
import { LeadDialog, leadStatusLabel } from "./CarDetail";

const customerFields = (): FieldDef[] => [
  { name: "name", label: translate("common.name"), required: true },
  { name: "city", label: translate("common.city") },
  { name: "phone", label: translate("common.phone"), type: "tel" },
  { name: "email", label: translate("common.email"), type: "email" },
  { name: "notes", label: translate("common.notes"), type: "textarea" },
];

export function Customers() {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Customer>("/customers", b), {
    success: t("customers.added"),
    onSuccess: (c) => nav(`/customers/${c.id}`),
  });
  return (
    <>
      <PageHeader
        title={t("customers.title")}
        sub={t("customers.sub")}
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t("customers.add")}
          </button>
        }
      />
      <SimpleList<Customer>
        path="/customers"
        searchLabel={t("customers.searchPlaceholder")}
        empty={t("customers.empty")}
        defaultSort="name"
        href={(c) => `/customers/${c.id}`}
        columns={[
          {
            key: "name",
            label: t("common.name"),
            sort: "name",
            render: (c) => <span className="font-semibold text-strong">{c.name}</span>,
          },
          { key: "city", label: t("common.city"), sort: "city", render: (c) => c.city ?? "—" },
          {
            key: "phone",
            label: t("common.phone"),
            render: (c) => <span className="mono">{c.phone ?? "—"}</span>,
            phoneHidden: true,
          },
          {
            key: "email",
            label: t("common.email"),
            render: (c) => c.email ?? "—",
            phoneHidden: true,
          },
        ]}
      />
      {adding && (
        <RecordForm
          title={t("customers.add")}
          fields={customerFields()}
          initial={blankFrom(customerFields())}
          submitLabel={t("customers.add")}
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function CustomerDetail() {
  const { t } = useTranslation();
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
    success: t("customers.saved"),
  });
  const del = useAction(() => api.del(`/customers/${id}`), {
    success: t("customers.deleted"),
    onSuccess: () => nav("/customers"),
  });
  if (isLoading) return <Loading />;
  if (error || !c) return <ErrorBox error={error} />;
  return (
    <>
      <PageHeader
        title={c.name}
        sub={[c.city, c.phone, c.email].filter(Boolean).join(" · ") || t("customers.fallbackSub")}
        actions={
          <>
            <button className="btn ghost" onClick={() => setEditing(true)}>
              {t("common.edit")}
            </button>
            <button
              className="btn ghost"
              onClick={() => del.mutate(undefined)}
              title={t("customers.deleteHint")}
            >
              {t("common.delete")}
            </button>
          </>
        }
      />
      <RecordAuthors record={c} className="-mt-2" />
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-2 items-start">
        <section className="panel">
          <h2 className="panel-title">
            {t("customers.leads")}{" "}
            <button className="btn ghost small" onClick={() => setLead("new")}>
              <Icon name="plus" />
              {t("leads.add")}
            </button>
          </h2>
          {c.leads?.length === 0 ? (
            <Empty>{t("customers.noLeads")}</Empty>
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
                      {l.car ? l.car.label : t("customers.noCarPicked")}
                    </span>
                    <span className="badge neutral">{leadStatusLabel(l.status)}</span>
                    <span className={`text-[12px] ${l.overdue ? "text-over" : "text-muted"}`}>
                      {l.follow_up_on
                        ? t("sale.followUp", { date: formatDate(l.follow_up_on) })
                        : t("customers.noFollowUp")}
                      {l.notes ? ` · ${l.notes}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2 className="panel-title">{t("customers.purchases")}</h2>
          {c.purchases?.length === 0 ? (
            <Empty>{t("customers.nothingBought")}</Empty>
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
                        {t(`sale.statuses.${p.status}`)}
                      </span>
                    </td>
                    <td className="mono">{formatDate(p.sold_on ?? p.reserved_on)}</td>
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
          title={t("customers.edit")}
          fields={customerFields()}
          initial={blankFrom(customerFields(), c)}
          submitLabel={t("customers.save")}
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
