import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable, type SortingState } from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { StageBadge } from "../components/Badge";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/Layout";
import { Empty, ErrorBox } from "../components/States";
import { api } from "../lib/api";
import { formatMoney } from "../lib/money";
import { STAGES } from "../lib/stages";
import type { Car, Page, StageKey } from "../lib/types";

const PAGE_SIZE = 25;
const col = createColumnHelper<Car>();

/** Read the inventory filters from the URL. Kept here so a reload or a shared link shows the same list. */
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

export function Inventory() {
  const [params, setParams] = useSearchParams();
  const f = readFilters(params);
  const nav = useNavigate();
  const [qText, setQText] = useState(f.q);
  const filters = useQuery({ queryKey: ["car-filters"], queryFn: () => api.get<{ makes: string[]; locations: string[] }>("/cars/filters") });

  const update = (changes: Record<string, string | string[] | null>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v) next.set(k, v);
    }
    if (!keepPage) next.delete("page");
    setParams(next, { replace: true });
  };

  // Debounce the search box into the URL.
  useEffect(() => {
    const t = setTimeout(() => { if (qText !== f.q) update({ q: qText || null }); }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qText]);

  const query = useQuery({
    queryKey: ["cars", f],
    queryFn: () => api.get<Page<Car>>("/cars", {
      q: f.q, stage: f.stage, make: f.make, year_from: f.year_from, year_to: f.year_to, location: f.location,
      stuck: f.stuck || undefined, status: f.dropped ? "all" : undefined, sort: f.sort || undefined, order: f.order,
      page: f.page, page_size: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo(() => [
    col.accessor("vin", { header: "VIN", cell: (c) => <span className="mono">{c.getValue() ?? "—"}</span> }),
    col.accessor((r) => `${r.make} ${r.model}`, {
      id: "make", header: "Make and model",
      cell: (c) => <span className="font-semibold text-strong">{c.getValue()}{c.row.original.status === "dropped" && <span className="badge neutral ml-2">Dropped</span>}</span>,
    }),
    col.accessor("year", { header: "Year", cell: (c) => <span className="mono">{c.getValue() ?? "—"}</span> }),
    col.accessor("stage", { id: "stage", header: "Stage", cell: (c) => <StageBadge stage={c.getValue()} short /> }),
    col.accessor("days_in_stage", {
      id: "days", header: "Days in stage",
      cell: (c) => {
        const r = c.row.original;
        return <span className={`mono ${r.stuck ? "text-over font-medium" : ""}`}>{r.days_in_stage}{r.stage_limit !== null ? ` / ${r.stage_limit}` : ""}{r.stuck ? " · stuck" : ""}</span>;
      },
    }),
    col.accessor("location", { header: "Location", cell: (c) => c.getValue() ?? "—" }),
    col.accessor("landed_cost", { id: "landed_cost", header: "Landed cost", cell: (c) => formatMoney(c.getValue()), meta: { num: true } }),
    col.accessor("asking_price", { id: "asking_price", header: "Asking price", cell: (c) => formatMoney(c.getValue()), meta: { num: true } }),
  ], []);

  const sorting: SortingState = f.sort ? [{ id: f.sort, desc: f.order === "desc" }] : [];
  const table = useReactTable({
    data: query.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    sortDescFirst: false,
    manualPagination: true,
    state: { sorting },
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      update({ sort: next[0]?.id ?? null, order: next[0] ? (next[0].desc ? "desc" : "asc") : null });
    },
  });

  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const toggleStage = (s: StageKey) => update({ stage: f.stage.includes(s) ? f.stage.filter((x) => x !== s) : [...f.stage, s] });
  const anyFilter = f.q || f.stage.length || f.make || f.year_from || f.year_to || f.location || f.stuck || f.dropped;
  // Key columns only on phones.
  const phoneHidden = new Set(["vin", "year", "location", "landed_cost", "asking_price"]);

  return (
    <>
      <PageHeader title="Inventory" sub={query.data ? `${total} car${total === 1 ? "" : "s"}${anyFilter ? " match the filters" : ""}` : "All cars"} />
      <section className="panel flex flex-col gap-4">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="field w-full sm:w-[260px]">
            <span className="field-label">Search</span>
            <input className="input" value={qText} onChange={(e) => setQText(e.target.value)} placeholder="VIN, make or model" aria-label="Filter by VIN, make or model" />
          </label>
          <label className="field w-[160px]">
            <span className="field-label">Make</span>
            <select className="input" value={f.make} onChange={(e) => update({ make: e.target.value || null })} aria-label="Make">
              <option value="">Any make</option>
              {filters.data?.makes.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="field w-[110px]">
            <span className="field-label">Year from</span>
            <input className="input mono" inputMode="numeric" value={f.year_from} onChange={(e) => update({ year_from: e.target.value.replace(/\D/g, "") || null })} placeholder="2015" />
          </label>
          <label className="field w-[110px]">
            <span className="field-label">Year to</span>
            <input className="input mono" inputMode="numeric" value={f.year_to} onChange={(e) => update({ year_to: e.target.value.replace(/\D/g, "") || null })} placeholder="2024" />
          </label>
          <label className="field w-[180px]">
            <span className="field-label">Location</span>
            <select className="input" value={f.location} onChange={(e) => update({ location: e.target.value || null })} aria-label="Location">
              <option value="">Any location</option>
              {filters.data?.locations.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="flex gap-2 pb-[2px]">
            <button className={`chip ${f.stuck ? "on" : ""}`} aria-pressed={f.stuck} onClick={() => update({ stuck: f.stuck ? null : "1" })}>Stuck only</button>
            <button className={`chip ${f.dropped ? "on" : ""}`} aria-pressed={f.dropped} onClick={() => update({ dropped: f.dropped ? null : "1" })}>Show dropped</button>
            {anyFilter ? <button className="link" onClick={() => { setQText(""); setParams(new URLSearchParams(), { replace: true }); }}>Clear filters</button> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Stage filter">
          {STAGES.map((s) => (
            <button key={s.key} className={`chip ${f.stage.includes(s.key) ? "on" : ""}`} aria-pressed={f.stage.includes(s.key)} onClick={() => toggleStage(s.key)}>
              <i className={`dot ${s.phase}`} />{s.short}
            </button>
          ))}
        </div>

        {query.error && <ErrorBox error={query.error} retry={query.refetch} />}
        <div className="overflow-x-auto">
          <table className="table" data-testid="inventory-table">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const s = h.column.getIsSorted();
                    const num = (h.column.columnDef.meta as { num?: boolean } | undefined)?.num;
                    return (
                      <th key={h.id} className={`${num ? "text-right" : ""} ${phoneHidden.has(h.id) ? "hidden md:table-cell" : ""}`}
                        aria-sort={s === "asc" ? "ascending" : s === "desc" ? "descending" : "none"}>
                        <button onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          <span aria-hidden className="mono">{s === "asc" ? "↑" : s === "desc" ? "↓" : ""}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="clickable" onClick={() => nav(`/cars/${row.original.id}`)} data-testid="inventory-row"
                  tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") nav(`/cars/${row.original.id}`); }}>
                  {row.getVisibleCells().map((cell) => {
                    const num = (cell.column.columnDef.meta as { num?: boolean } | undefined)?.num;
                    return (
                      <td key={cell.id} className={`${num ? "num" : ""} ${phoneHidden.has(cell.column.id) ? "hidden md:table-cell" : ""}`}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {query.data && query.data.items.length === 0 && <Empty>No cars match these filters.</Empty>}
        </div>
        <div className="flex items-center justify-between gap-3 text-[13px] text-muted">
          <span>Page {f.page} of {pages}</span>
          <div className="flex gap-2">
            <button className="btn ghost small" disabled={f.page <= 1} onClick={() => update({ page: String(f.page - 1) }, true)}>
              <Icon name="back" />Previous
            </button>
            <button className="btn ghost small" disabled={f.page >= pages} onClick={() => update({ page: String(f.page + 1) }, true)}>
              Next<Icon name="arrow" />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
