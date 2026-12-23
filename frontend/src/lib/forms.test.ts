import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { applyServerErrors, daysBetween, moneyIn, todayISO } from "./forms";

const UNPROCESSABLE = 422;
const CONFLICT = 409;

const buildApiError = (status: number, fields: Record<string, string> = {}) =>
  new ApiError(status, "error", "The server said no.", fields);

describe("applyServerErrors", () => {
  it("asks to try again for an unknown error", () => {
    const setError = vi.fn();
    expect(applyServerErrors(new Error("boom"), setError)).toBe("Something went wrong. Try again.");
    expect(setError).not.toHaveBeenCalled();
  });

  it("returns the message for errors that are not field errors", () => {
    const setError = vi.fn();
    expect(applyServerErrors(buildApiError(CONFLICT, { vin: "Taken" }), setError)).toBe(
      "The server said no.",
    );
    expect(applyServerErrors(buildApiError(UNPROCESSABLE), setError)).toBe("The server said no.");
    expect(setError).not.toHaveBeenCalled();
  });

  it("puts field errors on mapped fields and returns the leftovers", () => {
    const setError = vi.fn();
    const error = buildApiError(UNPROCESSABLE, {
      "purchase_cost.cents": "Too big",
      vin: "Bad VIN",
      general: "Car is locked.",
    });
    const message = applyServerErrors(error, setError, {
      purchase_cost: "purchase",
      general: "-",
    });
    expect(setError).toHaveBeenCalledWith("purchase", { type: "server", message: "Too big" });
    expect(setError).toHaveBeenCalledWith("vin", { type: "server", message: "Bad VIN" });
    expect(message).toBe("Car is locked.");
  });
});

describe("moneyIn", () => {
  it("returns null for an invalid amount", () => {
    expect(moneyIn("abc", "EUR")).toBeNull();
  });

  it("drops the rate for non-USD currencies", () => {
    expect(moneyIn("12.50", "EUR", "0.9")).toEqual({ cents: 1250, currency: "EUR", rate: null });
  });

  it("keeps a trimmed USD rate, or null when empty", () => {
    expect(moneyIn("10", "USD", " 0.92 ")).toEqual({ cents: 1000, currency: "USD", rate: "0.92" });
    expect(moneyIn("10", "USD")).toEqual({ cents: 1000, currency: "USD", rate: null });
  });
});

describe("todayISO", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("formats the date with padded month and day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-05T12:00:00Z"));
    expect(todayISO()).toBe("2026-03-05");
  });

  it.each([
    ["2026-01-31T22:59:00Z", "2026-01-31"],
    ["2026-01-31T23:00:00Z", "2026-02-01"],
    ["2026-07-31T21:59:00Z", "2026-07-31"],
    ["2026-07-31T22:00:00Z", "2026-08-01"],
  ])("is the company's date at %s, wherever the browser is", (now, today) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    expect(todayISO()).toBe(today);
  });
});

describe("daysBetween", () => {
  it.each([
    ["2026-12-22", "2026-12-22", 0],
    ["2026-12-31", "2027-01-01", 1],
    ["2026-03-28", "2026-03-30", 2],
    ["2026-12-23", "2026-12-22", -1],
  ])("counts calendar days from %s to %s", (from, to, days) => {
    expect(daysBetween(from, to)).toBe(days);
  });
});
