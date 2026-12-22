import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api";

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="text-muted py-6" aria-busy="true">
      {label ?? t("common.loading")}…
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useTranslation();
  const msg =
    error instanceof ApiError || error instanceof Error ? error.message : t("errors.generic");
  return (
    <div className="panel flex items-center gap-4" role="alert">
      <span className="flex-1" style={{ color: "var(--over)" }}>
        {msg}
      </span>
      {retry && (
        <button className="btn ghost" onClick={retry}>
          {t("common.tryAgain")}
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}
