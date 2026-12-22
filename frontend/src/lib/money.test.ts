import { describe, expect, it } from "vitest";
import { i18n, type Language } from "../i18n";
import { NO_BREAK_SPACE as NBSP } from "./format";
import {
  centsToInput,
  formatMoney,
  normalizeRate,
  parseAmount,
  rateToInput,
  restyleAmount,
} from "./money";
import type { Currency } from "./types";

const inLanguage = (language: Language) => i18n.changeLanguage(language);
const money = (cents: number, currency: Currency = "EUR") => ({ cents, currency });

describe("formatMoney", () => {
  it("formats EUR, BAM and USD with their currency", () => {
    expect(formatMoney(money(123450))).toBe("€1,234.50");
    expect(formatMoney(money(123450, "BAM"))).toBe(`1,234.50${NBSP}KM`);
    expect(formatMoney(money(123450, "USD"))).toBe("$1,234.50");
  });
  it("handles zero, small, large and negative amounts", () => {
    expect(formatMoney(money(0))).toBe("€0.00");
    expect(formatMoney(money(5))).toBe("€0.05");
    expect(formatMoney(money(41286000))).toBe("€412,860.00");
    expect(formatMoney(money(-184200))).toBe("−€1,842.00");
    expect(formatMoney(money(-184200, "BAM"))).toBe(`−1,842.00${NBSP}KM`);
  });
  it("rounds to whole units when asked", () => {
    expect(formatMoney(money(123450), { whole: true })).toBe("€1,235");
  });
  it("shows a dash for a missing amount", () => {
    expect(formatMoney(null)).toBe("—");
  });
  it("follows the German standard and keeps the currency", async () => {
    await inLanguage("de");
    expect(formatMoney(money(123450))).toBe(`1.234,50${NBSP}€`);
    expect(formatMoney(money(123450, "BAM"))).toBe(`1.234,50${NBSP}KM`);
    expect(formatMoney(money(123450, "USD"))).toBe(`1.234,50${NBSP}$`);
    expect(formatMoney(money(-184200))).toBe(`−1.842,00${NBSP}€`);
  });
  it("follows the Spanish standard, grouping thousands only from five digits", async () => {
    await inLanguage("es");
    expect(formatMoney(money(123450))).toBe(`1234,50${NBSP}€`);
    expect(formatMoney(money(1234550))).toBe(`12.345,50${NBSP}€`);
    expect(formatMoney(money(123450, "BAM"))).toBe(`1234,50${NBSP}KM`);
    expect(formatMoney(money(123450, "USD"))).toBe(`1234,50${NBSP}US$`);
  });
});

describe("parseAmount in English", () => {
  it("reads a dot as the decimal point and a comma as the thousands separator", () => {
    expect(parseAmount("12500")).toBe(1250000);
    expect(parseAmount("12,500.50")).toBe(1250050);
    expect(parseAmount("12500.5")).toBe(1250050);
    expect(parseAmount(" 0.07 ")).toBe(7);
    expect(parseAmount("1,234")).toBe(123400);
  });
  it("rejects what isn't an amount", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("10.555")).toBeNull();
    expect(parseAmount("1.23.4")).toBeNull();
    expect(parseAmount("12500,5")).toBeNull();
    expect(parseAmount("12.500,50")).toBeNull();
  });
});

describe("parseAmount in German and Spanish", () => {
  it.each<Language>(["de", "es"])(
    "reads a comma as the decimal point and a dot as the thousands separator (%s)",
    async (language) => {
      await inLanguage(language);
      expect(parseAmount("1234,50")).toBe(123450);
      expect(parseAmount("1.234,50")).toBe(123450);
      expect(parseAmount("12.345,50")).toBe(1234550);
      expect(parseAmount("1.234")).toBe(123400);
      expect(parseAmount("12500")).toBe(1250000);
    },
  );
  it.each<Language>(["de", "es"])("rejects the English style (%s)", async (language) => {
    await inLanguage(language);
    expect(parseAmount("1,234.50")).toBeNull();
    expect(parseAmount("12.5")).toBeNull();
  });
});

describe("amount inputs", () => {
  it("round-trips with centsToInput in English", () => {
    expect(centsToInput(1250050)).toBe("12500.50");
    expect(parseAmount(centsToInput(1250050))).toBe(1250050);
    expect(centsToInput(null)).toBe("");
  });
  it("round-trips with centsToInput in German", async () => {
    await inLanguage("de");
    expect(centsToInput(1250050)).toBe("12500,50");
    expect(parseAmount(centsToInput(1250050))).toBe(1250050);
  });
});

describe("rates", () => {
  it("accept a dot or a comma and are sent with a dot", () => {
    expect(normalizeRate(" 0,92 ")).toBe("0.92");
    expect(normalizeRate("0.92")).toBe("0.92");
  });
  it("show the language's decimal separator", async () => {
    expect(rateToInput("0.92")).toBe("0.92");
    expect(rateToInput(null)).toBe("");
    await inLanguage("de");
    expect(rateToInput("0.92")).toBe("0,92");
  });
});

describe("restyleAmount", () => {
  it("rewrites an amount typed in one language for another", async () => {
    await inLanguage("de");
    expect(restyleAmount("15000.5", "en")).toBe("15000,50");
    expect(restyleAmount("15,000.50", "en", "es")).toBe("15000,50");
    expect(restyleAmount("1.250,00", "de", "en")).toBe("1250.00");
  });

  it("leaves text that is not an amount as it is", () => {
    expect(restyleAmount("", "de")).toBe("");
    expect(restyleAmount("abc", "de")).toBe("abc");
  });
});
