import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { translate } from "../i18n";
import { StageBadge, StuckBadge } from "../components/Badge";
import { PageHeader } from "../components/Layout";
import { Empty, ErrorBox, Loading } from "../components/States";
import {
  formatDate,
  formatDecimalText,
  formatLongDate,
  formatMoney,
  formatMonth,
} from "../lib/format";
import { useDashboard } from "../lib/queries";
import { phaseLabel, stageShort } from "../lib/stages";
import type { Dashboard as D } from "../lib/types";

const FLOW_COLUMNS = "3fr 3fr 2.3fr 1.8fr 4fr";
const NOON = 12;
const EVENING = 18;
const MS_PER_DAY = 86_400_000;

export function greeting(hour: number): string {
  if (hour < NOON) return translate("dashboard.morning");
  if (hour < EVENING) return translate("dashboard.afternoon");
  return translate("dashboard.evening");
}

export function dueLabel(dateISO: string | null, todayISO: string): string {
  if (!dateISO) return "";
  const days = Math.round((Date.parse(todayISO) - Date.parse(dateISO)) / MS_PER_DAY);
  if (days < 0) return formatDate(dateISO);
  if (days === 0) return translate("dashboard.today");
  if (days === 1) return translate("dashboard.yesterday");
  return translate("dashboard.daysAgo", { count: days });
}

const monthRange = (months: { month: string }[]) => {
  const first = months[0]?.month;
  const last = months[months.length - 1]?.month;
  return first && last
    ? translate("dashboard.range", { from: formatMonth(first), to: formatMonth(last) })
    : "";
};

const phaseAria = (p: { key: D["phases"][number]["key"]; count: number; stuck: number }) =>
  translate(p.stuck ? "dashboard.phaseAriaStuck" : "dashboard.phaseAria", {
    phase: phaseLabel(p.key),
    count: p.count,
    stuck: p.stuck,
  });

export function Dashboard() {
  const { t } = useTranslation();
  const { data, error, isLoading, refetch } = useDashboard();
  const now = new Date();
  const dateText = formatLongDate(now);
  return (
    <>
      <PageHeader
        title={greeting(now.getHours())}
        sub={`${dateText}${data ? ` · ${t("dashboard.inPipeline", { count: data.total_cars })}` : ""}`}
      />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} retry={refetch} />}
      {data && <DashboardBody d={data} />}
    </>
  );
}

function DashboardBody({ d }: { d: D }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const stagesByPhase = (p: string) => d.stages.filter((s) => s.phase === p);
  const range = monthRange(d.sold_per_month);

  return (
    <>
      <section className="panel" aria-labelledby="where">
        <h2 id="where" className="panel-title">
          {t("dashboard.whereCars")}{" "}
          <small className="hidden sm:inline">{t("dashboard.whereHint")}</small>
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
              aria-label={phaseAria(p)}
              data-testid={`phase-${p.key}`}
            >
              <span
                className={`text-[13px] font-semibold uppercase tracking-[.06em] text-${p.key}`}
              >
                {phaseLabel(p.key)}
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
                    {stageShort(s.key)} <b className="mono font-medium text-ink">{s.count}</b>
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
        <section className="panel">
          <div className="text-muted">{t("dashboard.moneyTiedUp")}</div>
          <div className="mono text-[30px] text-strong mt-[10px] mb-1" data-testid="money-tied-up">
            {formatMoney(d.money_tied_up)}
          </div>
          <div className="text-[13px] text-muted">
            {t("dashboard.tiedUpCars", { count: d.money_tied_up_cars })}
          </div>
        </section>
        <section className="panel">
          <div className="text-muted">{t("dashboard.profitThisMonth")}</div>
          <div
            className="mono text-[30px] mt-[10px] mb-1"
            data-testid="profit-this-month"
            style={{ color: d.profit_this_month.cents < 0 ? "var(--over)" : "var(--strong)" }}
          >
            {formatMoney(d.profit_this_month)}
          </div>
          <div className="text-[13px] text-muted">
            <b className="font-semibold text-green-text" data-testid="sold-this-month">
              {t("dashboard.sold", { count: d.sold_this_month })}
            </b>
            {d.average_margin !== null && (
              <>
                {" "}
                · {t("dashboard.averageMargin", { margin: formatDecimalText(d.average_margin) })}
              </>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="text-muted">{t("dashboard.soldPerMonth")}</div>
          <div
            className="h-[36px] mt-3"
            aria-label={t("dashboard.soldPerMonthAria", { range })}
            role="img"
          >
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
                  labelFormatter={(m) => formatMonth(String(m))}
                  formatter={(v) => [t("dashboard.sold", { count: Number(v) }), ""]}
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
            {t("dashboard.stuckCars")}{" "}
            <small>{t("dashboard.overLimit", { count: d.stuck_total })}</small>
          </h2>
          {d.stuck.length === 0 ? (
            <Empty>{t("dashboard.nothingStuck")}</Empty>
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
                  <span className="mono font-medium text-right text-over">
                    {t("dashboard.overDays", { count: c.over })}
                  </span>
                  <span className="col-span-2 flex flex-wrap gap-x-2 gap-y-1 items-center text-[12px] text-muted">
                    <StageBadge stage={c.stage} />
                    <span className="whitespace-nowrap">
                      {t("dashboard.daysOfLimit", { days: c.days, limit: c.limit })}
                    </span>
                  </span>
                  {c.location && (
                    <span className="col-span-2 text-[12px] text-muted">{c.location}</span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="panel" aria-labelledby="fu-h">
          <h2 id="fu-h" className="panel-title">
            {t("dashboard.followUps")} <small>{d.follow_ups.length}</small>
          </h2>
          {d.follow_ups.length === 0 ? (
            <Empty>{t("dashboard.noFollowUps")}</Empty>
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
