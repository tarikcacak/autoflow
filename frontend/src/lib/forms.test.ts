import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { applyServerErrors, moneyIn, todayISO } from "./forms";
import { showMessage } from "./validation";

const UNPROCESSABLE = 422;
const CONFLICT = 409;

const buildApiError = (status: number, fields: Record<string, string> = {}) =>
  new ApiError(status, "error", "The server said no.", fields);

describe("applyServerErrors", () => {
  it("asks to try again for an unknown error", () => {
    const setError = vi.fn();
    const message = applyServerErrors(new Error("boom"), setError);
    expect(message).toBe("errors.genericRetry");
    expect(showMessage(message)).toBe("Something went wrong. Try again.");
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

  it("formats the local date with padded month and day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 5, 12));
    expect(todayISO()).toBe("2026-03-05");
  });
});
