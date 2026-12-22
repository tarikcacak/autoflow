import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Page } from "../lib/types";
import { Icon } from "./Icon";
import { Empty, ErrorBox } from "./States";

export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  num?: boolean;
  phoneHidden?: boolean;
  sort?: string;
};

export function SimpleList<T extends { id: number }>({
  path,
  columns,
  href,
  searchLabel,
  extraParams = {},
  empty,
  defaultSort,
  toolbar,
}: {
  path: string;
  columns: Column<T>[];
  href?: (row: T) => string;
  searchLabel: string;
  extraParams?: Record<string, string | number | boolean | undefined>;
  empty: string;
  defaultSort?: string;
  toolbar?: ReactNode;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; order: "asc" | "desc" } | null>(
    defaultSort ? { key: defaultSort, order: "asc" } : null,
  );
  const nav = useNavigate();
  const size = 25;
  const query = useQuery({
    queryKey: [path, q, page, sort, extraParams],
    queryFn: () =>
      api.get<Page<T>>(path, {
        q,
        page,
        page_size: size,
        sort: sort?.key,
        order: sort?.order,
        ...extraParams,
      }),
    placeholderData: keepPreviousData,
  });
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / size));
  return (
    <section className="panel flex flex-col gap-4">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="field w-full sm:w-[280px]">
          <span className="field-label">{t("common.search")}</span>
          <input
            className="input"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={searchLabel}
          />
        </label>
        {toolbar}
      </div>
      {query.error && <ErrorBox error={query.error} retry={query.refetch} />}
      <div className="overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`${c.num ? "text-right" : ""} ${c.phoneHidden ? "hidden md:table-cell" : ""}`}
                >
                  {c.sort ? (
                    <button
                      onClick={() =>
                        setSort((s) => ({
                          key: c.sort!,
                          order: s && s.key === c.sort && s.order === "asc" ? "desc" : "asc",
                        }))
                      }
                    >
                      {c.label}
                      <span aria-hidden className="mono">
                        {sort?.key === c.sort ? (sort.order === "asc" ? "↑" : "↓") : ""}
                      </span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {query.data?.items.map((row) => (
              <tr
                key={row.id}
                className={href ? "clickable" : ""}
                onClick={href ? () => nav(href(row)) : undefined}
                tabIndex={href ? 0 : undefined}
                onKeyDown={
                  href
                    ? (e) => {
                        if (e.key === "Enter") nav(href(row));
                      }
                    : undefined
                }
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={`${c.num ? "num" : ""} ${c.phoneHidden ? "hidden md:table-cell" : ""}`}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {query.data?.items.length === 0 && <Empty>{empty}</Empty>}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>{t("common.pageOf", { page, pages })}</span>
          <div className="flex gap-2">
            <button
              className="btn ghost small"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <Icon name="back" />
              {t("common.previous")}
            </button>
            <button
              className="btn ghost small"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              {t("common.next")}
              <Icon name="arrow" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
