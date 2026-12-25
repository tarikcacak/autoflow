import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, i18n } from "./i18n";
import { SESSION_STORAGE_KEY } from "./lib/auth";
import { TEST_OBJECT_URL } from "./test/mock-api";

const neverDark = (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;

class IdleResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(async () => {
  window.ResizeObserver = IdleResizeObserver;
  window.matchMedia = neverDark;
  URL.createObjectURL = () => TEST_OBJECT_URL;
  URL.revokeObjectURL = () => {};
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  localStorage.removeItem(SESSION_STORAGE_KEY);
  document.documentElement.lang = DEFAULT_LANGUAGE;
  await i18n.changeLanguage(DEFAULT_LANGUAGE);
});
