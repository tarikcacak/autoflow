import { ApiError } from "../lib/api";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="text-muted py-6" aria-busy="true">
      {label}…
    </div>
  );
}

export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg =
    error instanceof ApiError || error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="panel flex items-center gap-4" role="alert">
      <span className="flex-1" style={{ color: "var(--over)" }}>
        {msg}
      </span>
      {retry && (
        <button className="btn ghost" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}
