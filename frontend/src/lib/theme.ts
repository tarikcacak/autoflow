export type Theme = "light" | "dark";
const KEY = "autoflow-theme";

/** The saved choice, or the system setting when nothing is saved. */
export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* storage blocked */
  }
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function applyTheme(theme: Theme, remember = true): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  if (remember) {
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* storage blocked */
    }
  }
}
