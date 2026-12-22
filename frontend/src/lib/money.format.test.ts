import { describe, expect, it } from "vitest";
import type { Currency } from "./types";
import { centsToInput, formatMoney } from "./money";

describe("formatMoney options", () => {
  it("rounds to whole units when asked", () => {
    expect(formatMoney({ cents: 123_456, currency: "EUR" }, { whole: true })).toBe("€1,235");
  });

  it("falls back to the currency code for unknown currencies", () => {
    expect(formatMoney({ cents: -500, currency: "GBP" as Currency })).toBe("−5.00 GBP");
  });
});

describe("centsToInput", () => {
  it("is empty for a missing amount", () => {
    expect(centsToInput(null)).toBe("");
    expect(centsToInput(undefined)).toBe("");
  });
});
