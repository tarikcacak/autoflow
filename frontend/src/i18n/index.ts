import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { de } from "./de";
import { en } from "./en";
import { es } from "./es";

export const LANGUAGES = [
  { code: "en", name: "English", locale: "en-GB" },
  { code: "de", name: "Deutsch", locale: "de-DE" },
  { code: "es", name: "Español", locale: "es-ES" },
] as const;

export type Language = (typeof LANGUAGES)[number]["code"];

export const DEFAULT_LANGUAGE: Language = "en";
export const LANGUAGE_STORAGE_KEY = "autoflow-language";

export const isLanguage = (value: unknown): value is Language =>
  LANGUAGES.some((l) => l.code === value);

export function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(saved)) return saved;
  } catch {
    return DEFAULT_LANGUAGE;
  }
  return DEFAULT_LANGUAGE;
}

function rememberLanguage(language: Language): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    return;
  }
}

export const currentLanguage = (): Language =>
  isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;

export const localeOf = (language: Language = currentLanguage()): string =>
  LANGUAGES.find((l) => l.code === language)!.locale;

function markDocument(language: Language): void {
  document.documentElement.lang = language;
}

export async function setLanguage(language: Language): Promise<void> {
  rememberLanguage(language);
  markDocument(language);
  await i18n.changeLanguage(language);
}

export const translate = (key: string, values: Record<string, unknown> = {}): string =>
  i18n.t(key, values) as string;

export const translateMessage = (message: string, values?: Record<string, unknown>): string =>
  i18n.exists(message) ? translate(message, values) : message;

const initial = savedLanguage();
markDocument(initial);

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    de: { translation: de },
    es: { translation: es },
  },
  lng: initial,
  fallbackLng: DEFAULT_LANGUAGE,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  initAsync: false,
});

i18n.services.formatter?.add("lowercase", (value) => String(value).toLowerCase());

export { i18n };
