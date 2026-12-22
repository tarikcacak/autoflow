import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, i18n } from "./i18n";

beforeEach(async () => {
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  document.documentElement.lang = DEFAULT_LANGUAGE;
  await i18n.changeLanguage(DEFAULT_LANGUAGE);
});
