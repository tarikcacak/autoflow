import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type {
  FieldErrors,
  FieldValues,
  Path,
  PathValue,
  UseFormClearErrors,
  UseFormGetValues,
  UseFormSetValue,
} from "react-hook-form";
import { currentLanguage, i18n, type Language } from "../i18n";
import { restyleAmount } from "./money";

const SERVER_ERROR_TYPE = "server";

export function useLanguageChange(handler: (previous: Language) => void): void {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => {
    let shown = currentLanguage();
    const onChange = () => {
      const previous = shown;
      shown = currentLanguage();
      if (previous !== shown) latest.current(previous);
    };
    i18n.on("languageChanged", onChange);
    return () => i18n.off("languageChanged", onChange);
  }, []);
}

export const isMessageKey = (message: string): boolean => i18n.exists(message);

export const messageKeyOrNull = (message: string | null): string | null =>
  message && isMessageKey(message) ? message : null;

export const keepMessageKeys = (errors: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(errors).filter(([, message]) => isMessageKey(message)));

export function useMessageLanguageReset(setMessage: Dispatch<SetStateAction<string | null>>) {
  useLanguageChange(() => setMessage(messageKeyOrNull));
}

export function useFieldMessagesLanguageReset(
  setErrors: Dispatch<SetStateAction<Record<string, string>>>,
) {
  useLanguageChange(() => setErrors(keepMessageKeys));
}

export interface LanguageResetForm<T extends FieldValues> {
  errors: FieldErrors<T>;
  clearErrors: UseFormClearErrors<T>;
  getValues: UseFormGetValues<T>;
  setValue: UseFormSetValue<T>;
  setFormError: Dispatch<SetStateAction<string | null>>;
  amounts?: Path<T>[];
}

function serverErrorFields<T extends FieldValues>(errors: FieldErrors<T>): Path<T>[] {
  return Object.entries(errors)
    .filter(([, error]) => error?.type === SERVER_ERROR_TYPE)
    .map(([name]) => name as Path<T>);
}

function restyleAmounts<T extends FieldValues>(form: LanguageResetForm<T>, previous: Language) {
  for (const name of form.amounts ?? []) {
    const text = String(form.getValues(name) ?? "");
    const restyled = restyleAmount(text, previous);
    if (restyled !== text) form.setValue(name, restyled as PathValue<T, Path<T>>);
  }
}

export function useFormLanguageReset<T extends FieldValues>(form: LanguageResetForm<T>) {
  useLanguageChange((previous) => {
    form.setFormError(messageKeyOrNull);
    const server = serverErrorFields(form.errors);
    if (server.length) form.clearErrors(server);
    restyleAmounts(form, previous);
  });
}
