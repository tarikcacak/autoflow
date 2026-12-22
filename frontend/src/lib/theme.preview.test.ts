import { beforeEach, describe, expect, it } from "vitest";
import { applyTheme } from "./theme";

const KEY = "autoflow-theme";

describe("applyTheme without remembering", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("changes the page but not the saved choice", () => {
    applyTheme("dark", false);
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
