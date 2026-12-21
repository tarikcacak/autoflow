import { describe, expect, it } from "vitest";
import { centsToInput, formatMoney, parseAmount } from "./money";

describe("formatMoney", () => {
  it("formats EUR, BAM and USD with their currency", () => {
    expect(formatMoney({ cents: 123450, currency: "EUR" })).toBe("€1,234.50");
    expect(formatMoney({ cents: 123450, currency: "BAM" })).toBe("1,234.50 KM");
    expect(formatMoney({ cents: 123450, currency: "USD" })).toBe("$1,234.50");
  });
  it("handles zero, small, large and negative amounts", () => {
    expect(formatMoney({ cents: 0, currency: "EUR" })).toBe("€0.00");
    expect(formatMoney({ cents: 5, currency: "EUR" })).toBe("€0.05");
    expect(formatMoney({ cents: 41286000, currency: "EUR" })).toBe("€412,860.00");
    expect(formatMoney({ cents: -184200, currency: "EUR" })).toBe("−€1,842.00");
    expect(formatMoney({ cents: -184200, currency: "BAM" })).toBe("−1,842.00 KM");
  });
  it("shows a dash for a missing amount", () => {
    expect(formatMoney(null)).toBe("—");
  });
});

describe("parseAmount", () => {
  it("reads common ways of typing an amount", () => {
    expect(parseAmount("12500")).toBe(1250000);
    expect(parseAmount("12,500.50")).toBe(1250050);
    expect(parseAmount("12500.5")).toBe(1250050);
    expect(parseAmount("12500,5")).toBe(1250050);
    expect(parseAmount("12.500,50")).toBe(1250050);
    expect(parseAmount(" 0.07 ")).toBe(7);
  });
  it("rejects what isn't an amount", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("1.234")).toBe(123400); // European thousands separator
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("10.555")).toBe(1055500);
    expect(parseAmount("1.23.4")).toBeNull();
  });
  it("round-trips with centsToInput", () => {
    expect(centsToInput(1250050)).toBe("12500.50");
    expect(parseAmount(centsToInput(1250050))).toBe(1250050);
  });
});
