import { act, renderHook } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { i18n, type Language } from "../i18n";
import {
  keepMessageKeys,
  messageKeyOrNull,
  useFieldMessagesLanguageReset,
  useFormLanguageReset,
  useLanguageChange,
  useMessageLanguageReset,
} from "./languageReset";

const switchTo = (language: Language) => act(() => i18n.changeLanguage(language));
const SERVER_TEXT = "The server said no.";
const MESSAGE_KEY = "validation.limitRange";

describe("message keys", () => {
  it("keeps keys and drops finished text", () => {
    expect(messageKeyOrNull(MESSAGE_KEY)).toBe(MESSAGE_KEY);
    expect(messageKeyOrNull(SERVER_TEXT)).toBeNull();
    expect(messageKeyOrNull(null)).toBeNull();
    expect(keepMessageKeys({ paid: MESSAGE_KEY, sold: SERVER_TEXT })).toEqual({
      paid: MESSAGE_KEY,
    });
  });
});

describe("useLanguageChange", () => {
  it("calls the handler with the language that was shown before", async () => {
    const handler = vi.fn();
    const { unmount } = renderHook(() => useLanguageChange(handler));
    await switchTo("de");
    await switchTo("de");
    await switchTo("es");
    expect(handler.mock.calls).toEqual([["en"], ["de"]]);
    unmount();
    await switchTo("en");
    expect(handler).toHaveBeenCalledTimes(2);
  });
});

describe("message state resets", () => {
  it("clears a finished message and keeps a key", async () => {
    const { result } = renderHook(() => {
      const [message, setMessage] = useState<string | null>(SERVER_TEXT);
      const [errors, setErrors] = useState<Record<string, string>>({
        paid: MESSAGE_KEY,
        sold: SERVER_TEXT,
      });
      useMessageLanguageReset(setMessage);
      useFieldMessagesLanguageReset(setErrors);
      return { message, errors, setMessage };
    });
    await switchTo("de");
    expect(result.current.message).toBeNull();
    expect(result.current.errors).toEqual({ paid: MESSAGE_KEY });
    act(() => result.current.setMessage(MESSAGE_KEY));
    await switchTo("es");
    expect(result.current.message).toBe(MESSAGE_KEY);
  });
});

type AmountForm = { amount: string; other: string; note: string };

describe("useFormLanguageReset", () => {
  it("clears server errors, keeps client errors and restyles typed amounts", async () => {
    const setFormError = vi.fn();
    const { result } = renderHook(() => {
      const form = useForm<AmountForm>({
        defaultValues: { amount: "15000.5", other: "", note: "" },
      });
      useFormLanguageReset({
        errors: form.formState.errors,
        clearErrors: form.clearErrors,
        getValues: form.getValues,
        setValue: form.setValue,
        setFormError,
        amounts: ["amount", "other"],
      });
      return form;
    });
    act(() => {
      result.current.setError("note", { type: "server", message: SERVER_TEXT });
      result.current.setError("other", { type: "custom", message: MESSAGE_KEY });
    });
    await switchTo("de");
    expect(result.current.getValues("amount")).toBe("15000,50");
    expect(result.current.getValues("other")).toBe("");
    expect(result.current.formState.errors.note).toBeUndefined();
    expect(result.current.formState.errors.other?.message).toBe(MESSAGE_KEY);
    expect(setFormError).toHaveBeenCalledWith(messageKeyOrNull);
  });
});
