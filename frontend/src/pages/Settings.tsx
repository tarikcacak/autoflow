import { useState } from "react";
import { Dialog } from "../components/Dialog";
import { PageHeader } from "../components/Layout";
import { ErrorBox, Loading } from "../components/States";
import { api } from "../lib/api";
import { useAction, useSettings } from "../lib/queries";
import { STAGES } from "../lib/stages";
import type { Settings, StageKey } from "../lib/types";

export function SettingsPage() {
  const { data, error, isLoading } = useSettings();
  return (
    <>
      <PageHeader title="Settings" sub="Stuck limits, money and backups" />
      {isLoading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (
        <div className="grid gap-6 grid-cols-1 lg:grid-cols-[3fr_2fr] items-start">
          <Limits key={JSON.stringify(data.stage_limits)} settings={data} />
          <div className="flex flex-col gap-6">
            <Money settings={data} />
            <Backup settings={data} />
            <SampleData settings={data} />
          </div>
        </div>
      )}
    </>
  );
}

const MS_PER_DAY = 86_400_000;

const limitsAsText = (s: Settings) =>
  Object.fromEntries(
    STAGES.map((x) => [x.key, s.stage_limits[x.key] === null ? "" : String(s.stage_limits[x.key])]),
  );

function Limits({ settings }: { settings: Settings }) {
  const [values, setValues] = useState<Record<string, string>>(() => limitsAsText(settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAction((b: unknown) => api.patch<Settings>("/settings", b), {
    quiet422: true,
    success: "Stuck limits saved.",
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const limits: Record<string, number | null> = {};
    for (const s of STAGES) {
      const v = values[s.key].trim();
      if (v === "") limits[s.key] = null;
      else if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 3650)
        errs[s.key] = "Whole days from 1 to 3650, or empty.";
      else limits[s.key] = Number(v);
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await save.mutateAsync({ stage_limits: limits });
    } catch (er) {
      const f = (er as { fields?: Record<string, string> }).fields ?? {};
      setErrors(
        Object.fromEntries(Object.entries(f).map(([k, m]) => [k.replace("stage_limits.", ""), m])),
      );
    }
  };
  return (
    <form className="panel" onSubmit={submit} noValidate>
      <h2 className="panel-title">
        Stuck limits <small>Days a car may stay in a stage</small>
      </h2>
      <p className="text-muted mb-4">
        A car counts as stuck when it stays longer than its stage's limit. Leave a limit empty and
        that stage is never stuck.
      </p>
      <div className="flex flex-col gap-1">
        {STAGES.map((s, i) => (
          <label
            key={s.key}
            className="grid grid-cols-[1fr_120px] items-center gap-3 px-3 py-2 rounded-[10px]"
            style={{ background: i % 2 === 0 ? "var(--faint)" : undefined }}
          >
            <span className="flex items-center gap-2">
              <i className={`dot ${s.phase}`} />
              {s.label}
            </span>
            <span className="flex flex-col">
              <span className="flex items-center gap-2">
                <input
                  className="input mono !h-[32px]"
                  inputMode="numeric"
                  value={values[s.key]}
                  aria-invalid={!!errors[s.key]}
                  aria-label={`${s.label} limit in days`}
                  placeholder="none"
                  onChange={(e) => setValues({ ...values, [s.key as StageKey]: e.target.value })}
                />
                <span className="text-muted text-[12px]">d</span>
              </span>
              {errors[s.key] && (
                <span className="err text-[11px]" style={{ color: "var(--over)" }}>
                  {errors[s.key]}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <div className="flex justify-end mt-4">
        <button className="btn primary" type="submit" disabled={save.isPending}>
          Save limits
        </button>
      </div>
    </form>
  );
}

function Money({ settings }: { settings: Settings }) {
  return (
    <section className="panel">
      <h2 className="panel-title">Money</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <dt className="text-muted">Reporting currency</dt>
        <dd>EUR. Landed cost, profit and every total are shown in EUR.</dd>
        <dt className="text-muted">BAM rate</dt>
        <dd>
          Fixed at <span className="mono">{settings.bam_per_eur} KM = €1</span>. The convertible
          mark is pegged to the euro, so this rate never changes and is never typed in.
        </dd>
        <dt className="text-muted">Last USD rate</dt>
        <dd>
          <span className="mono">{settings.last_usd_rate ?? "None yet"}</span>
          <br />
          <span className="text-[12px] text-muted">
            Each USD amount keeps the rate typed in with it. New USD amounts start with this rate.
          </span>
        </dd>
      </dl>
    </section>
  );
}

function Backup({ settings }: { settings: Settings }) {
  const [now] = useState(Date.now);
  const last = settings.last_backup_at ? new Date(settings.last_backup_at) : null;
  const days = last ? Math.floor((now - last.getTime()) / MS_PER_DAY) : null;
  return (
    <section className="panel">
      <h2 className="panel-title">Backups</h2>
      <p className="mb-3">
        Last backup:{" "}
        <b
          className={days === null || days > 7 ? "text-over" : "text-strong"}
          data-testid="last-backup"
        >
          {last
            ? `${last.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}${days !== null ? ` (${days === 0 ? "today" : `${days} days ago`})` : ""}`
            : "never"}
        </b>
      </p>
      <p className="text-muted text-[13px]">
        The database and uploaded files are the only copy of the company's data. To back them up,
        run <code className="mono text-ink">npm run backup</code> in the AutoFlow folder. It writes
        a dated zip to the <code className="mono text-ink">backups</code> folder. Copy that zip to
        another disk or a USB stick at least once a week.
      </p>
    </section>
  );
}

function SampleData({ settings }: { settings: Settings }) {
  const [confirm, setConfirm] = useState(false);
  const remove = useAction(() => api.post("/settings/remove-sample-data"), {
    success: "Sample data removed.",
  });
  return (
    <section className="panel">
      <h2 className="panel-title">Sample data</h2>
      {settings.has_sample_data ? (
        <>
          <p className="text-muted text-[13px] mb-4">
            The app started with sample cars, customers and suppliers so you can try it out. Remove
            them before you start using it for real. Records you added yourself are kept, and so is
            any sample car you worked on: one you added a cost, a document, a sale or a lead to, or
            put in a shipment yourself.
          </p>
          <button className="btn danger" onClick={() => setConfirm(true)}>
            Remove sample data
          </button>
        </>
      ) : (
        <p className="text-muted text-[13px]">
          There is no sample data left. Everything here is real.
        </p>
      )}
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Remove all sample data?"
        description="Every sample car, cost, sale, shipment, lead, customer and supplier is deleted. Your own records stay, and a sample car you worked on (you added a cost, a document, a sale or a lead, or put it in a shipment) becomes a real car. This can't be undone."
      >
        <div className="flex justify-end gap-2">
          <button className="btn ghost" onClick={() => setConfirm(false)}>
            Keep it
          </button>
          <button
            className="btn danger"
            onClick={() => {
              setConfirm(false);
              remove.mutate(undefined);
            }}
          >
            Remove sample data
          </button>
        </div>
      </Dialog>
    </section>
  );
}
