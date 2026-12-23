type Theme = "light" | "dark";
export type ThemeChoice = Theme | "system";

export const THEME_STORAGE_KEY = "autoflow-theme";
export const THEME_CHOICES: readonly ThemeChoice[] = ["light", "dark", "system"];

const DEFAULT_CHOICE: ThemeChoice = "system";
const DARK_DEVICE_QUERY = "(prefers-color-scheme: dark)";
const DARK_CLASS = "dark";

export const isThemeChoice = (value: string | null): value is ThemeChoice =>
  THEME_CHOICES.some((choice) => choice === value);

const darkDevice = () => window.matchMedia(DARK_DEVICE_QUERY);

export function savedThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(saved) ? saved : DEFAULT_CHOICE;
  } catch {
    return DEFAULT_CHOICE;
  }
}

function saveThemeChoice(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    return;
  }
}

function toTheme(choice: ThemeChoice): Theme {
  if (choice !== "system") return choice;
  return darkDevice().matches ? "dark" : "light";
}

export function applyTheme(choice: ThemeChoice, remember = true): void {
  document.documentElement.classList.toggle(DARK_CLASS, toTheme(choice) === "dark");
  if (remember) saveThemeChoice(choice);
}

export function followDeviceTheme(): () => void {
  const device = darkDevice();
  const applySaved = () => applyTheme(savedThemeChoice(), false);
  device.addEventListener("change", applySaved);
  return () => device.removeEventListener("change", applySaved);
}
