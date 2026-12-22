import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Link, useNavigate } from "react-router-dom";
import { StageBadge, StuckBadge } from "../components/Badge";
import { PageHeader } from "../components/Layout";
import { Empty, ErrorBox, Loading } from "../components/States";
import { formatMoney } from "../lib/money";
import { useDashboard } from "../lib/queries";
import { STAGES } from "../lib/stages";
import type { Dashboard as D } from "../lib/types";

const FLOW_COLUMNS = "3fr 3fr 2.3fr 1.8fr 4fr";

export function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function dueLabel(dateISO: string | null, todayISO: string): string {
  if (!dateISO) return "";
  const days = Math.round((Date.parse(todayISO) - Date.parse(dateISO)) / 86_400_000);
  if (days <= 0) return days === 0 ? "Today" : dateISO;
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export function Dashboard() {
  const { data, error, isLoading, refetch } = useDashboard();
  const now = new Date();
  const dateText = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (
    <>
      <PageHeader
        title={greeting(now.getHours())}
        sub={`${dateText}${data ? ` · ${data.total_cars} cars in the pipeline` : ""}`}
      />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} retry={refetch} />}
      {data && <DashboardBody d={data} />}
    </>
  );
}

function DashboardBody({ d }: { d: D }) {
  const nav = useNavigate();
  const stagesByPhase = (p: string) => d.stages.filter((s) => s.phase === p);
  const first = d.sold_per_month[0]?.month;
  const last = d.sold_per_month[d.sold_per_month.length - 1]?.month;
  const range =
    first && last
      ? `${new Date(`${first}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })} to ${new Date(`${last}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`
      : "";

  return (
    <>
      <section className="panel" aria-labelledby="where">
        <h2 id="where" className="panel-title">
          Where the cars are{" "}
          <small className="hidden sm:inline">Click a phase to open it on the board</small>
        </h2>
        <div
          className="grid gap-[6px] grid-cols-1 sm:grid-cols-2 lg:[grid-template-columns:var(--flow)]"
          style={{ ["--flow" as string]: FLOW_COLUMNS }}
        >
          {d.phases.map((p) => (
            <button
              key={p.key}
              onClick={() => nav(`/pipeline?phase=${p.key}`)}
              className={`tint-${p.key} rounded-xl p-4 flex flex-col gap-[10px] min-h-[150px] text-left cursor-pointer border-0 font-[inherit] text-ink`}
              aria-label={`${p.label}: ${p.count} cars${p.stuck ? `, ${p.stuck} stuck` : ""}. Open on the board.`}
              data-testid={`phase-${p.key}`}
            >
              <span
                className={`text-[13px] font-semibold uppercase tracking-[.06em] text-${p.key}`}
              >
                {p.label}
              </span>
              <span className="flex items-center gap-[10px]">
                <span
                  className="text-[40px] font-semibold leading-none text-strong"
                  data-testid={`phase-count-${p.key}`}
                >
                  {p.count}
                </span>
                <StuckBadge count={p.stuck} />
              </span>
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted mt-auto">
                {stagesByPhase(p.key).map((s) => (
                  <span key={s.key} data-testid={`stage-count-${s.key}`}>
                    {STAGES.find((x) => x.key === s.key)!.short}{" "}
                    <b className="mono font-medium text-ink">{s.count}</b>
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
        <section className="panel">
          <div className="text-muted">Money tied up</div>
          <div className="mono text-[30px] text-strong mt-[10px] mb-1" data-testid="money-tied-up">
            {formatMoney(d.money_tied_up)}
          </div>
          <div className="text-[13px] text-muted">
            {d.money_tied_up_cars} cars from Purchased to Reserved
          </div>
        </section>
        <section className="panel">
          <div className="text-muted">Profit this month</div>
          <div
            className="mono text-[30px] mt-[10px] mb-1"
            data-testid="profit-this-month"
            style={{ color: d.profit_this_month.cents < 0 ? "var(--over)" : "var(--strong)" }}
          >
            {formatMoney(d.profit_this_month)}
          </div>
          <div className="text-[13px] text-muted">
            <b className="font-semibold text-green-text" data-testid="sold-this-month">
              {d.sold_this_month} sold
            </b>
            {d.average_margin !== null && <> · average margin {d.average_margin}%</>}
          </div>
        </section>
        <section className="panel">
          <div className="text-muted">Sold per month</div>
          <div className="h-[36px] mt-3" aria-label={`Cars sold per month, ${range}`} role="img">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={d.sold_per_month}
                margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
                barCategoryGap={3}
              >
                <XAxis dataKey="month" hide />
                <Tooltip
                  cursor={{ fill: "var(--faint)" }}
                  contentStyle={{
                    background: "var(--panel)",
                    border: 0,
                    borderRadius: 10,
                    color: "var(--ink)",
                    boxShadow: "0 4px 16px rgb(7 59 76 / 15%)",
                  }}
                  labelFormatter={(m) =>
                    new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", {
                      month: "long",
                      year: "numeric",
                    })
                  }
                  formatter={(v) => [`${v} sold`, ""]}
                  separator=""
                />
                <Bar
                  dataKey="count"
                  radius={[3, 3, 3, 3]}
                  minPointSize={4}
                  isAnimationActive={false}
                >
                  {d.sold_per_month.map((m, i) => (
                    <Cell
                      key={m.month}
                      fill={
                        i === d.sold_per_month.length - 1
                          ? "var(--sea-green)"
                          : "rgb(6 214 160 / 35%)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-[13px] text-muted mt-2">{range}</div>
        </section>
      </div>

      <div className="grid gap-6 grid-cols-1 lg:[grid-template-columns:1.6fr_1fr]">
        <section className="panel" aria-labelledby="stuck-h">
          <h2 id="stuck-h" className="panel-title">
            Stuck cars <small>{d.stuck_total} over their stage limit</small>
          </h2>
          {d.stuck.length === 0 ? (
            <Empty>Nothing is stuck. Every car is within its stage limit.</Empty>
          ) : (
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2" data-testid="stuck-list">
              {d.stuck.map((c) => (
                <Link
                  key={c.id}
                  to={`/cars/${c.id}`}
                  className="plain rounded-xl px-4 py-[14px] grid grid-cols-[1fr_auto] content-start gap-x-[10px] gap-y-[6px]"
                  style={{ background: "var(--stuck-bg)" }}
                  data-testid="stuck-card"
                >
                  <span className="font-semibold text-strong">
                    {c.make} {c.model}
                  </span>
                  <span className="mono font-medium text-right text-over">+{c.over} d</span>
                  <span className="col-span-2 text-[12px] text-muted flex gap-2 items-center">
                    <StageBadge stage={c.stage} />
                    <span className="min-w-0">
                      {c.days} of {c.limit} days{c.location ? ` · ${c.location}` : ""}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="panel" aria-labelledby="fu-h">
          <h2 id="fu-h" className="panel-title">
            Follow-ups due <small>{d.follow_ups.length}</small>
          </h2>
          {d.follow_ups.length === 0 ? (
            <Empty>No follow-ups due today.</Empty>
          ) : (
            <div className="flex flex-col gap-1">
              {d.follow_ups.map((f, i) => (
                <Link
                  key={f.id}
                  to={`/customers/${f.customer.id}`}
                  className="plain grid grid-cols-[1fr_auto] gap-x-[10px] gap-y-[2px] px-3 py-[10px] rounded-[10px]"
                  style={{ background: i % 2 === 0 ? "var(--faint)" : undefined }}
                >
                  <b className="font-semibold text-strong">{f.customer.name}</b>
                  <span
                    className={`text-[12px] font-semibold text-right ${f.overdue ? "text-over" : "text-ink"}`}
                  >
                    {dueLabel(f.follow_up_on, d.today)}
                  </span>
                  <span className="text-[12px] text-muted">{f.car?.label ?? f.notes}</span>
                  <span className="text-[12px] text-muted text-right">{f.car ? f.notes : ""}</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
