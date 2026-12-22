import { useId, type ReactNode } from "react";
import { showMessage } from "../lib/validation";

export function Field({
  label,
  error,
  hint,
  children,
  className = "",
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (id: string, invalid: boolean) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children(id, !!error)}
      {error ? (
        <span className="err" role="alert">
          {showMessage(error)}
        </span>
      ) : hint ? (
        <span className="hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      className="rounded-[10px] px-3 py-2 text-[13px] font-medium"
      style={{ background: "var(--stuck-bg)", color: "var(--over)" }}
      role="alert"
    >
      {showMessage(message)}
    </div>
  );
}
