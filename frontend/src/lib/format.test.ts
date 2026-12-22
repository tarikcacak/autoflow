import { describe, expect, it } from "vitest";
import { i18n, type Language } from "../i18n";
import {
  formatDate,
  formatDateTime,
  formatDecimalText,
  formatLongDate,
  formatMonth,
  formatNumber,
} from "./format";

const inLanguage = (language: Language) => i18n.changeLanguage(language);
const DAY = "2026-12-22";
const MOMENT = "2026-12-22T14:05:00";
const MONTH = "2026-12";

type DateCase = { language: Language; date: string; dateTime: string; month: string };

const DATE_CASES: DateCase[] = [
  {
    language: "en",
    date: "22 Dec 2026",
    dateTime: "22 Dec 2026, 14:05",
    month: "December 2026",
  },
  {
    language: "de",
    date: "22. Dez. 2026",
    dateTime: "22.12.2026, 14:05",
    month: "Dezember 2026",
  },
  {
    language: "es",
    date: "22 dic 2026",
    dateTime: "22 dic 2026, 14:05",
    month: "diciembre de 2026",
  },
];

describe("dates follow the language", () => {
  it.each(DATE_CASES)("$language", async ({ language, date, dateTime, month }) => {
    await inLanguage(language);
    expect(formatDate(DAY)).toBe(date);
    expect(formatDateTime(MOMENT)).toBe(dateTime);
    expect(formatMonth(MONTH)).toBe(month);
  });
  it("names the weekday in the long date", async () => {
    expect(formatLongDate(new Date(`${DAY}T00:00:00`))).toMatch(/^Tuesday/);
    await inLanguage("de");
    expect(formatLongDate(new Date(`${DAY}T00:00:00`))).toMatch(/^Dienstag/);
    await inLanguage("es");
    expect(formatLongDate(new Date(`${DAY}T00:00:00`))).toMatch(/^martes/);
  });
  it("shows a dash for a missing date", () => {
    expect(formatDate(null)).toBe("—");
  });
});

describe("numbers follow the language", () => {
  it("groups and separates decimals the country's way", async () => {
    expect(formatNumber(12500, 2)).toBe("12,500.00");
    await inLanguage("de");
    expect(formatNumber(12500, 2)).toBe("12.500,00");
    await inLanguage("es");
    expect(formatNumber(1250, 2)).toBe("1250,00");
  });
  it("rewrites decimal text from the API", async () => {
    expect(formatDecimalText("12.5")).toBe("12.5");
    expect(formatDecimalText(null)).toBe("—");
    await inLanguage("es");
    expect(formatDecimalText("12.5")).toBe("12,5");
  });
});
