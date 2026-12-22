import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyTheme, initialTheme } from "./theme";

describe("theme", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("follows the system setting when nothing is saved", () => {
    expect(initialTheme()).toBe("light");
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    expect(initialTheme()).toBe("dark");
  });

  it("remembers the choice", () => {
    applyTheme("dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("autoflow-theme")).toBe("dark");
    expect(initialTheme()).toBe("dark");
    applyTheme("light");
    expect(document.documentElement).not.toHaveClass("dark");
    expect(initialTheme()).toBe("light");
  });
});
