import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type SortDirection,
  type SortingState,
} from "@tanstack/react-table";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { Empty, ErrorBox } from "../components/States";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { formatMoney } from "../lib/money";
import { STAGES, stageShort } from "../lib/stages";
import type { Car, Page, StageKey } from "../lib/types";

const PAGE_SIZE = 25;
const col = createColumnHelper<Car>();

export function readFilters(p: URLSearchParams) {
  return {
    q: p.get("q") ?? "",
    stage: p.getAll("stage") as StageKey[],
    make: p.get("make") ?? "",
    year_from: p.get("year_from") ?? "",
    year_to: p.get("year_to") ?? "",
    location: p.get("location") ?? "",
    stuck: p.get("stuck") === "1",
    dropped: p.get("dropped") === "1",
    sort: p.get("sort") ?? "",
    order: (p.get("order") ?? "asc") as "asc" | "desc",
    page: Math.max(1, Number(p.get("page") ?? 1) || 1),
  };
}

type Filters = ReturnType<typeof readFilters>;
type FilterChanges = Record<string, string | string[] | null>;
type UpdateFilters = (changes: FilterChanges, keepPage?: boolean) => void;
type ColumnMeta = { num?: boolean } | undefined;

const SEARCH_DEBOUNCE_MS = 250;
const PHONE_HIDDEN = new Set(["vin", "year", "location", "landed_cost", "asking_price"]);
const SORT_ARROWS: Record<string, string> = { asc: "↑", desc: "↓" };
const ARIA_SORT: Record<string, "ascending" | "descending"> = {
  asc: "ascending",
  desc: "descending",
};

const COLUMNS = [
  col.accessor("vin", {
    header: () => translate("inventory.vin"),
    cell: (c) => <span className="mono">{c.getValue() ?? "—"}</span>,
  }),
  col.accessor((r) => `${r.make} ${r.model}`, {
    id: "make",
    header: () => translate("inventory.makeModel"),
    cell: (c) => (
      <span className="font-semibold text-strong">
        {c.getValue()}
        {c.row.original.status === "dropped" && (
          <span className="badge neutral ml-2">{translate("common.dropped")}</span>
        )}
      </span>
    ),
  }),
  col.accessor("year", {
    header: () => translate("inventory.year"),
    cell: (c) => <span className="mono">{c.getValue() ?? "—"}</span>,
  }),
  col.accessor("stage", {
    id: "stage",
    header: () => translate("common.stage"),
    cell: (c) => <StageBadge stage={c.getValue()} short />,
  }),
  col.accessor("days_in_stage", {
    id: "days",
    header: () => translate("inventory.daysInStage"),
    cell: (c) => {
      const r = c.row.original;
      return (
        <span className={`mono ${r.stuck ? "text-over font-medium" : ""}`}>
          {r.days_in_stage}
          {r.stage_limit !== null ? ` / ${r.stage_limit}` : ""}
          {r.stuck ? ` · ${translate("inventory.stuck")}` : ""}
        </span>
      );
    },
  }),
  col.accessor("location", {
    header: () => translate("common.location"),
    cell: (c) => c.getValue() ?? "—",
  }),
  col.accessor("landed_cost", {
    id: "landed_cost",
    header: () => translate("inventory.landedCost"),
    cell: (c) => formatMoney(c.getValue()),
    meta: { num: true },
  }),
  col.accessor("asking_price", {
    id: "asking_price",
    header: () => translate("inventory.askingPrice"),
    cell: (c) => formatMoney(c.getValue()),
    meta: { num: true },
  }),
];

const isNumeric = (meta: unknown) => !!(meta as ColumnMeta)?.num;
const phoneClass = (id: string) => (PHONE_HIDDEN.has(id) ? "hidden md:table-cell" : "");
const digitsOrNull = (value: string) => value.replace(/\D/g, "") || null;
const carPath = (id: number) => `/cars/${id}`;

const hasAnyFilter = (f: Filters) =>
  Boolean(
    f.q ||
    f.stage.length ||
    f.make ||
    f.year_from ||
    f.year_to ||
    f.location ||
    f.stuck ||
    f.dropped,
  );

const carsQuery = (f: Filters) => ({
  q: f.q,
  stage: f.stage,
  make: f.make,
  year_from: f.year_from,
  year_to: f.year_to,
  location: f.location,
  stuck: f.stuck || undefined,
  status: f.dropped ? "all" : undefined,
  sort: f.sort || undefined,
  order: f.order,
  page: f.page,
  page_size: PAGE_SIZE,
});

const carCount = (total: number, filtered: boolean) =>
  translate(filtered ? "inventory.countFiltered" : "inventory.count", { count: total });

function applyFilterChanges(params: URLSearchParams, changes: FilterChanges, keepPage: boolean) {
  const next = new URLSearchParams(params);
  for (const [k, v] of Object.entries(changes)) {
    next.delete(k);
    if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
    else if (v) next.set(k, v);
  }
  if (!keepPage) next.delete("page");
  return next;
}

function useFilterUpdater(setParams: ReturnType<typeof useSearchParams>[1]) {
  return useCallback(
    (changes: FilterChanges, keepPage = false) =>
      setParams((prev) => applyFilterChanges(prev, changes, keepPage), { replace: true }),
    [setParams],
  );
}

function useDebouncedSearch(initial: string, update: ReturnType<typeof useFilterUpdater>) {
  const [qText, setQText] = useState(initial);
  const timer = useRef({ id: 0 });
  useEffect(() => {
    const pending = timer.current;
    return () => window.clearTimeout(pending.id);
  }, []);
  const changeSearch = (text: string) => {
    setQText(text);
    window.clearTimeout(timer.current.id);
    timer.current.id = window.setTimeout(() => update({ q: text || null }), SEARCH_DEBOUNCE_MS);
  };
  const clearSearch = () => {
    window.clearTimeout(timer.current.id);
    setQText("");
  };
  return { qText, changeSearch, clearSearch };
}

export function Inventory() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const f = readFilters(params);
  const update = useFilterUpdater(setParams);
  const { qText, changeSearch, clearSearch } = useDebouncedSearch(f.q, update);

  const query = useQuery({
    queryKey: ["cars", f],
    queryFn: () => api.get<Page<Car>>("/cars", carsQuery(f)),
    placeholderData: keepPreviousData,
  });

  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const clearFilters = () => {
    clearSearch();
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <>
      <PageHeader
        title={t("inventory.title")}
        sub={query.data ? carCount(total, hasAnyFilter(f)) : t("inventory.all")}
      />
      <section className="panel flex flex-col gap-4">
        <FilterBar
          f={f}
          qText={qText}
          onQText={changeSearch}
          update={update}
          onClear={clearFilters}
        />
        <StageFilter f={f} update={update} />
        {query.error && <ErrorBox error={query.error} retry={query.refetch} />}
        <div className="overflow-x-auto">
          <CarsTable cars={query.data?.items ?? []} f={f} update={update} />
          {query.data && query.data.items.length === 0 && <Empty>{t("inventory.noMatch")}</Empty>}
        </div>
        <Pager page={f.page} pages={pages} update={update} />
      </section>
    </>
  );
}

function FilterBar({
  f,
  qText,
  onQText,
  update,
  onClear,
}: {
  f: Filters;
  qText: string;
  onQText: (value: string) => void;
  update: UpdateFilters;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const filters = useQuery({
    queryKey: ["car-filters"],
    queryFn: () => api.get<{ makes: string[]; locations: string[] }>("/cars/filters"),
  });
  return (
    <div className="flex flex-wrap gap-3 items-end">
      <label className="field w-full sm:w-[260px]">
        <span className="field-label">{t("common.search")}</span>
        <input
          className="input"
          value={qText}
          onChange={(e) => onQText(e.target.value)}
          placeholder={t("inventory.searchPlaceholder")}
          aria-label={t("inventory.searchAria")}
        />
      </label>
      <OptionFilter
        label={t("inventory.make")}
        width="w-[160px]"
        anyLabel={t("inventory.anyMake")}
        value={f.make}
        options={filters.data?.makes}
        onChange={(v) => update({ make: v || null })}
      />
      <YearFilter
        label={t("inventory.yearFrom")}
        value={f.year_from}
        placeholder="2015"
        onChange={(v) => update({ year_from: digitsOrNull(v) })}
      />
      <YearFilter
        label={t("inventory.yearTo")}
        value={f.year_to}
        placeholder="2024"
        onChange={(v) => update({ year_to: digitsOrNull(v) })}
      />
      <OptionFilter
        label={t("common.location")}
        width="w-[180px]"
        anyLabel={t("inventory.anyLocation")}
        value={f.location}
        options={filters.data?.locations}
        onChange={(v) => update({ location: v || null })}
      />
      <div className="flex gap-2 pb-[2px]">
        <ToggleChip
          label={t("inventory.stuckOnly")}
          on={f.stuck}
          onToggle={() => update({ stuck: f.stuck ? null : "1" })}
        />
        <ToggleChip
          label={t("inventory.showDropped")}
          on={f.dropped}
          onToggle={() => update({ dropped: f.dropped ? null : "1" })}
        />
        {hasAnyFilter(f) ? (
          <button className="link" onClick={onClear}>
            {t("inventory.clearFilters")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function OptionFilter({
  label,
  width,
  anyLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  width: string;
  anyLabel: string;
  value: string;
  options?: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className={`field ${width}`}>
      <span className="field-label">{label}</span>
      <select
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      >
        <option value="">{anyLabel}</option>
        {options?.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </label>
  );
}

function YearFilter({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field w-[110px]">
      <span className="field-label">{label}</span>
      <input
        className="input mono"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

function ToggleChip({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button className={`chip ${on ? "on" : ""}`} aria-pressed={on} onClick={onToggle}>
      {label}
    </button>
  );
}

function StageFilter({ f, update }: { f: Filters; update: UpdateFilters }) {
  const { t } = useTranslation();
  const toggleStage = (s: StageKey) =>
    update({ stage: f.stage.includes(s) ? f.stage.filter((x) => x !== s) : [...f.stage, s] });
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("inventory.stageFilter")}>
      {STAGES.map((s) => (
        <button
          key={s.key}
          className={`chip ${f.stage.includes(s.key) ? "on" : ""}`}
          aria-pressed={f.stage.includes(s.key)}
          onClick={() => toggleStage(s.key)}
        >
          <i className={`dot ${s.phase}`} />
          {stageShort(s.key)}
        </button>
      ))}
    </div>
  );
}

function CarsTable({ cars, f, update }: { cars: Car[]; f: Filters; update: UpdateFilters }) {
  const nav = useNavigate();
  const sorting: SortingState = f.sort ? [{ id: f.sort, desc: f.order === "desc" }] : [];
  const table = useReactTable({
    data: cars,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    sortDescFirst: false,
    manualPagination: true,
    state: { sorting },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      update({
        sort: next[0]?.id ?? null,
        order: next[0] ? (next[0].desc ? "desc" : "asc") : null,
      });
    },
  });
  return (
    <table className="table" data-testid="inventory-table">
      <thead>
        {table.getHeaderGroups().map((hg) => (
          <tr key={hg.id}>
            {hg.headers.map((h) => {
              const s = h.column.getIsSorted();
              return (
                <th
                  key={h.id}
                  className={`${isNumeric(h.column.columnDef.meta) ? "text-right" : ""} ${phoneClass(h.id)}`}
                  aria-sort={ariaSort(s)}
                >
                  <button onClick={h.column.getToggleSortingHandler()}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                    <span aria-hidden className="mono">
                      {sortArrow(s)}
                    </span>
                  </button>
                </th>
              );
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((row) => (
          <tr
            key={row.id}
            className="clickable"
            onClick={() => nav(carPath(row.original.id))}
            data-testid="inventory-row"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter") nav(carPath(row.original.id));
            }}
          >
            {row.getVisibleCells().map((cell) => (
              <td
                key={cell.id}
                className={`${isNumeric(cell.column.columnDef.meta) ? "num" : ""} ${phoneClass(cell.column.id)}`}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ariaSort = (s: false | SortDirection) => (s ? ARIA_SORT[s] : "none");
const sortArrow = (s: false | SortDirection) => (s ? SORT_ARROWS[s] : "");

function Pager({ page, pages, update }: { page: number; pages: number; update: UpdateFilters }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-3 text-[13px] text-muted">
      <span>{t("common.pageOf", { page, pages })}</span>
      <div className="flex gap-2">
        <button
          className="btn ghost small"
          disabled={page <= 1}
          onClick={() => update({ page: String(page - 1) }, true)}
        >
          <Icon name="back" />
          {t("common.previous")}
        </button>
        <button
          className="btn ghost small"
          disabled={page >= pages}
          onClick={() => update({ page: String(page + 1) }, true)}
        >
          {t("common.next")}
          <Icon name="arrow" />
        </button>
      </div>
    </div>
  );
}
