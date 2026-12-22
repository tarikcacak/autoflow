import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api";
import { useFieldMessagesLanguageReset, useMessageLanguageReset } from "../lib/languageReset";
import { Dialog } from "./Dialog";
import { Field, FormError } from "./Field";

export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "date" | "textarea" | "select";
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  wide?: boolean;
};

const ENTER_FIELD_MESSAGE = "validation.enterField";
const GENERIC_ERROR_MESSAGE = "errors.generic";

export function RecordForm({
  title,
  fields,
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  fields: FieldDef[];
  initial: Record<string, string>;
  submitLabel: string;
  onSubmit: (values: Record<string, string | null>) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  useFieldMessagesLanguageReset(setErrors);
  useMessageLanguageReset(setFormError);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const fieldError = (f: FieldDef) =>
    errors[f.name] === ENTER_FIELD_MESSAGE
      ? t(ENTER_FIELD_MESSAGE, { field: f.label })
      : errors[f.name];
  const focusFirstField = () => (form.current?.elements.item(0) as HTMLElement | null)?.focus();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    for (const f of fields)
      if (f.required && !values[f.name]?.trim()) missing[f.name] = ENTER_FIELD_MESSAGE;
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    setFormError(null);
    try {
      const out: Record<string, string | null> = {};
      for (const f of fields) out[f.name] = values[f.name]?.trim() ? values[f.name].trim() : null;
      await onSubmit(out);
      onClose();
    } catch (er) {
      if (er instanceof ApiError && Object.keys(er.fields).length) setErrors(er.fields);
      else setFormError(er instanceof Error ? er.message : GENERIC_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={title} onOpenFocus={focusFirstField}>
      <form ref={form} onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
          {fields.map((f) => (
            <Field
              key={f.name}
              label={f.label}
              error={fieldError(f)}
              className={f.wide || f.type === "textarea" ? "sm:col-span-2" : ""}
            >
              {(id, inv) => {
                const common = {
                  id,
                  "aria-invalid": inv,
                  className: "input",
                  value: values[f.name] ?? "",
                  onChange: (
                    e: React.ChangeEvent<
                      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
                    >,
                  ) => setValues({ ...values, [f.name]: e.target.value }),
                };
                if (f.type === "textarea") return <textarea rows={3} {...common} />;
                if (f.type === "select")
                  return (
                    <select {...common}>
                      {!f.required && <option value="">{t("common.notSet")}</option>}
                      {f.options!.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  );
                return <input type={f.type ?? "text"} placeholder={f.placeholder} {...common} />;
              }}
            </Field>
          ))}
        </div>
        <FormError message={formError} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {submitLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export const blankFrom = (
  fields: FieldDef[],
  rec?: Record<string, unknown> | null,
  defaults: Record<string, string> = {},
) =>
  Object.fromEntries(
    fields.map((f) => [
      f.name,
      rec?.[f.name] != null ? String(rec[f.name]) : (defaults[f.name] ?? ""),
    ]),
  );
