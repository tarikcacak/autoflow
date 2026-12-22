import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Dialog } from "../components/Dialog";
import { PageHeader } from "../components/Layout";
import { ErrorBox, Loading } from "../components/States";
import { translate } from "../i18n";
import { api } from "../lib/api";
import { useFieldMessagesLanguageReset } from "../lib/languageReset";
import { useAction, useSettings } from "../lib/queries";
import { formatDateTime } from "../lib/format";
import { rateToInput } from "../lib/money";
import { STAGES, stageLabel } from "../lib/stages";
import { showMessage } from "../lib/validation";
import type { Settings, StageKey } from "../lib/types";

export function SettingsPage() {
  const { t } = useTranslation();
  const { data, error, isLoading } = useSettings();
  return (
    <>
      <PageHeader title={t("settings.title")} sub={t("settings.sub")} />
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
const MIN_LIMIT_DAYS = 1;
const MAX_LIMIT_DAYS = 3650;
const STALE_BACKUP_DAYS = 7;
const MONO_CLASS = "mono text-ink";
const LIMIT_RANGE_MESSAGE = "validation.limitRange";

const limitsAsText = (s: Settings) =>
  Object.fromEntries(
    STAGES.map((x) => [x.key, s.stage_limits[x.key] === null ? "" : String(s.stage_limits[x.key])]),
  );

function Limits({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const [values, setValues] = useState<Record<string, string>>(() => limitsAsText(settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  useFieldMessagesLanguageReset(setErrors);
  const save = useAction((b: unknown) => api.patch<Settings>("/settings", b), {
    quiet422: true,
    success: t("settings.limitsSaved"),
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const limits: Record<string, number | null> = {};
    for (const s of STAGES) {
      const v = values[s.key].trim();
      if (v === "") limits[s.key] = null;
      else if (!/^\d+$/.test(v) || Number(v) < MIN_LIMIT_DAYS || Number(v) > MAX_LIMIT_DAYS)
        errs[s.key] = LIMIT_RANGE_MESSAGE;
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
        {t("settings.limitsTitle")} <small>{t("settings.limitsHint")}</small>
      </h2>
      <p className="text-muted mb-4">{t("settings.limitsIntro")}</p>
      <div className="flex flex-col gap-1">
        {STAGES.map((s, i) => (
          <label
            key={s.key}
            className="grid grid-cols-[1fr_120px] items-center gap-3 px-3 py-2 rounded-[10px]"
            style={{ background: i % 2 === 0 ? "var(--faint)" : undefined }}
          >
            <span className="flex items-center gap-2">
              <i className={`dot ${s.phase}`} />
              {stageLabel(s.key)}
            </span>
            <span className="flex flex-col">
              <span className="flex items-center gap-2">
                <input
                  className="input mono !h-[32px]"
                  inputMode="numeric"
                  value={values[s.key]}
                  aria-invalid={!!errors[s.key]}
                  aria-label={t("settings.limitAria", { stage: stageLabel(s.key) })}
                  placeholder={t("settings.limitNone")}
                  onChange={(e) => setValues({ ...values, [s.key as StageKey]: e.target.value })}
                />
                <span className="text-muted text-[12px]">{t("settings.dayUnit")}</span>
              </span>
              {errors[s.key] && (
                <span className="err text-[11px]" style={{ color: "var(--over)" }}>
                  {showMessage(errors[s.key])}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      <div className="flex justify-end mt-4">
        <button className="btn primary" type="submit" disabled={save.isPending}>
          {t("settings.saveLimits")}
        </button>
      </div>
    </form>
  );
}

function Money({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  return (
    <section className="panel">
      <h2 className="panel-title">{t("settings.moneyTitle")}</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <dt className="text-muted">{t("settings.reportingCurrency")}</dt>
        <dd>{t("settings.reportingText")}</dd>
        <dt className="text-muted">{t("settings.bamRate")}</dt>
        <dd>
          <Trans
            i18nKey="settings.bamText"
            values={{ rate: rateToInput(settings.bam_per_eur) }}
            components={{ mono: <span className="mono" /> }}
          />
        </dd>
        <dt className="text-muted">{t("settings.lastUsdRate")}</dt>
        <dd>
          <span className="mono">
            {settings.last_usd_rate ? rateToInput(settings.last_usd_rate) : t("settings.noneYet")}
          </span>
          <br />
          <span className="text-[12px] text-muted">{t("settings.usdText")}</span>
        </dd>
      </dl>
    </section>
  );
}

function backupText(lastBackupAt: string | null, now: number): string {
  if (!lastBackupAt) return translate("settings.never");
  const days = Math.floor((now - new Date(lastBackupAt).getTime()) / MS_PER_DAY);
  const ago =
    days === 0 ? translate("settings.today") : translate("settings.daysAgo", { count: days });
  return `${formatDateTime(lastBackupAt)} (${ago})`;
}

function Backup({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const [now] = useState(Date.now);
  const last = settings.last_backup_at;
  const days = last ? Math.floor((now - new Date(last).getTime()) / MS_PER_DAY) : null;
  return (
    <section className="panel">
      <h2 className="panel-title">{t("settings.backupsTitle")}</h2>
      <p className="mb-3">
        {t("settings.lastBackup")}{" "}
        <b
          className={days === null || days > STALE_BACKUP_DAYS ? "text-over" : "text-strong"}
          data-testid="last-backup"
        >
          {backupText(last, now)}
        </b>
      </p>
      <p className="text-muted text-[13px]">
        <Trans
          i18nKey="settings.backupText"
          components={{ code: <code className={MONO_CLASS} /> }}
        />
      </p>
    </section>
  );
}

function SampleData({ settings }: { settings: Settings }) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const remove = useAction(() => api.post("/settings/remove-sample-data"), {
    success: t("settings.sampleRemoved"),
  });
  return (
    <section className="panel">
      <h2 className="panel-title">{t("settings.sampleTitle")}</h2>
      {settings.has_sample_data ? (
        <>
          <p className="text-muted text-[13px] mb-4">{t("settings.sampleText")}</p>
          <button className="btn danger" onClick={() => setConfirm(true)}>
            {t("settings.removeSample")}
          </button>
        </>
      ) : (
        <p className="text-muted text-[13px]">{t("settings.noSample")}</p>
      )}
      <Dialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("settings.confirmTitle")}
        description={t("settings.confirmDescription")}
      >
        <div className="flex justify-end gap-2">
          <button className="btn ghost" onClick={() => setConfirm(false)}>
            {t("common.keepIt")}
          </button>
          <button
            className="btn danger"
            onClick={() => {
              setConfirm(false);
              remove.mutate(undefined);
            }}
          >
            {t("settings.removeSample")}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
