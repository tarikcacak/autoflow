import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { RecordAuthors } from "../components/RecordAuthors";
import { RecordForm, blankFrom, type FieldDef } from "../components/RecordForm";
import { SimpleList } from "../components/SimpleList";
import { Empty, ErrorBox, Loading } from "../components/States";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { useAction } from "../lib/queries";
import type { Supplier } from "../lib/types";

const KINDS = ["auction", "dealer", "private"];
const kindLabel = (k: string) => (KINDS.includes(k) ? translate(`suppliers.kinds.${k}`) : k);
const supplierFields = (): FieldDef[] => [
  { name: "name", label: translate("common.name"), required: true },
  {
    name: "kind",
    label: translate("suppliers.kind"),
    type: "select",
    options: KINDS.map((k) => ({ value: k, label: kindLabel(k) })),
    required: true,
  },
  { name: "country", label: translate("common.country") },
  { name: "contact_name", label: translate("common.contact") },
  { name: "phone", label: translate("common.phone"), type: "tel" },
  { name: "email", label: translate("common.email"), type: "email" },
  { name: "notes", label: translate("common.notes"), type: "textarea" },
];

export function Suppliers() {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const nav = useNavigate();
  const create = useAction((b: unknown) => api.post<Supplier>("/suppliers", b), {
    success: t("suppliers.added"),
    onSuccess: (s) => nav(`/suppliers/${s.id}`),
  });
  return (
    <>
      <PageHeader
        title={t("suppliers.title")}
        sub={t("suppliers.sub")}
        actions={
          <button className="btn ghost" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t("suppliers.add")}
          </button>
        }
      />
      <SimpleList<Supplier>
        path="/suppliers"
        searchLabel={t("suppliers.searchPlaceholder")}
        empty={t("suppliers.empty")}
        defaultSort="name"
        href={(s) => `/suppliers/${s.id}`}
        columns={[
          {
            key: "name",
            label: t("common.name"),
            sort: "name",
            render: (s) => <span className="font-semibold text-strong">{s.name}</span>,
          },
          {
            key: "kind",
            label: t("suppliers.kind"),
            sort: "kind",
            render: (s) => kindLabel(s.kind),
          },
          {
            key: "country",
            label: t("common.country"),
            sort: "country",
            render: (s) => s.country ?? "—",
            phoneHidden: true,
          },
          {
            key: "contact",
            label: t("common.contact"),
            render: (s) => s.contact_name ?? "—",
            phoneHidden: true,
          },
          {
            key: "phone",
            label: t("common.phone"),
            render: (s) => <span className="mono">{s.phone ?? "—"}</span>,
            phoneHidden: true,
          },
          { key: "cars", label: t("common.cars"), num: true, render: (s) => s.car_count ?? 0 },
        ]}
      />
      {adding && (
        <RecordForm
          title={t("suppliers.add")}
          fields={supplierFields()}
          initial={blankFrom(supplierFields(), null, { kind: "dealer" })}
          submitLabel={t("suppliers.add")}
          onSubmit={(v) => create.mutateAsync(v)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

export function SupplierDetail() {
  const { t } = useTranslation();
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
    success: t("suppliers.saved"),
  });
  const del = useAction(() => api.del(`/suppliers/${id}`), {
    success: t("suppliers.deleted"),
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
              {t("common.edit")}
            </button>
            <button
              className="btn ghost"
              onClick={() => del.mutate(undefined)}
              title={t("suppliers.deleteHint")}
            >
              {t("common.delete")}
            </button>
          </>
        }
      />
      <div className="grid gap-6 grid-cols-1 lg:grid-cols-[1fr_2fr] items-start">
        <section className="panel">
          <h2 className="panel-title">{t("common.contact")}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-muted">{t("common.contact")}</dt>
            <dd>{s.contact_name ?? "—"}</dd>
            <dt className="text-muted">{t("common.phone")}</dt>
            <dd className="mono">{s.phone ?? "—"}</dd>
            <dt className="text-muted">{t("common.email")}</dt>
            <dd>{s.email ?? "—"}</dd>
            <dt className="text-muted">{t("common.notes")}</dt>
            <dd>{s.notes ?? "—"}</dd>
          </dl>
          <RecordAuthors record={s} className="mt-4" />
        </section>
        <section className="panel">
          <h2 className="panel-title">
            {t("common.cars")} <small>{s.cars?.length ?? 0}</small>
          </h2>
          {s.cars?.length === 0 ? (
            <Empty>{t("suppliers.noCars")}</Empty>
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
                        <span className="badge neutral">{t("common.dropped")}</span>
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
          title={t("suppliers.edit")}
          fields={supplierFields()}
          initial={blankFrom(supplierFields(), s)}
          submitLabel={t("suppliers.save")}
          onSubmit={(v) => save.mutateAsync(v)}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
