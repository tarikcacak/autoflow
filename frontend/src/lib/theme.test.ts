import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY, applyTheme, followDeviceTheme, savedThemeChoice } from "./theme";

const page = document.documentElement;
const indexHtml = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
const loadingScript = indexHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

function setDevice(isDark: boolean) {
  const listeners = new Set<() => void>();
  const device = {
    matches: isDark,
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  };
  window.matchMedia = () => device as unknown as MediaQueryList;
  return {
    changeTo(nextIsDark: boolean) {
      device.matches = nextIsDark;
      listeners.forEach((notify) => notify());
    },
  };
}

function save(choice: string | null) {
  if (choice !== null) localStorage.setItem(THEME_STORAGE_KEY, choice);
}

function blockStorage() {
  const refuse = () => {
    throw new Error("Storage is blocked");
  };
  vi.stubGlobal("localStorage", { getItem: refuse, setItem: refuse, clear: () => {} });
}

const isPageDark = () => page.classList.contains("dark");

beforeEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  page.classList.remove("dark");
  setDevice(false);
});

describe("the saved choice", () => {
  it.each(["light", "dark", "system"] as const)("remembers %s", (choice) => {
    applyTheme(choice);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(choice);
    expect(savedThemeChoice()).toBe(choice);
  });

  it.each([null, "", "purple"])("is System when %j is saved", (saved) => {
    save(saved);
    expect(savedThemeChoice()).toBe("system");
  });

  it("is System when storage is blocked, and picking a theme still works", () => {
    blockStorage();
    expect(savedThemeChoice()).toBe("system");
    applyTheme("dark");
    expect(isPageDark()).toBe(true);
  });
});

const CASES = [
  { saved: "light", deviceIsDark: true, dark: false },
  { saved: "light", deviceIsDark: false, dark: false },
  { saved: "dark", deviceIsDark: true, dark: true },
  { saved: "dark", deviceIsDark: false, dark: true },
  { saved: "system", deviceIsDark: true, dark: true },
  { saved: "system", deviceIsDark: false, dark: false },
  { saved: null, deviceIsDark: true, dark: true },
  { saved: null, deviceIsDark: false, dark: false },
];

describe.each(CASES)("saved $saved, dark device $deviceIsDark", ({ saved, deviceIsDark, dark }) => {
  beforeEach(() => {
    save(saved);
    setDevice(deviceIsDark);
  });

  it("gives the right theme in the app", () => {
    applyTheme(savedThemeChoice(), false);
    expect(isPageDark()).toBe(dark);
  });

  it("gives the same theme while the page loads", () => {
    runInNewContext(loadingScript, { document, localStorage, window });
    expect(isPageDark()).toBe(dark);
  });
});

describe("followDeviceTheme", () => {
  it("changes the page with the device on System", () => {
    applyTheme("system");
    const device = setDevice(false);
    const stop = followDeviceTheme();
    device.changeTo(true);
    expect(isPageDark()).toBe(true);
    device.changeTo(false);
    expect(isPageDark()).toBe(false);
    expect(savedThemeChoice()).toBe("system");
    stop();
    device.changeTo(true);
    expect(isPageDark()).toBe(false);
  });

  it("follows the device when nothing is saved, without saving a choice", () => {
    const device = setDevice(false);
    followDeviceTheme();
    device.changeTo(true);
    expect(isPageDark()).toBe(true);
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it.each(["light", "dark"] as const)("leaves a picked %s alone", (choice) => {
    applyTheme(choice);
    const device = setDevice(false);
    followDeviceTheme();
    device.changeTo(true);
    device.changeTo(false);
    expect(isPageDark()).toBe(choice === "dark");
  });
});
