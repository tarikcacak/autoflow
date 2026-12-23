import { afterEach, describe, expect, it, vi } from "vitest";
import { addCarSchema, costSchema, fieldErrors, sellSchema } from "./validation";

const car = {
  make: "Audi",
  model: "A4",
  year: "2019",
  supplier_id: "1",
  vin: "",
  purchase: "",
  currency: "EUR" as const,
  rate: "",
};

describe("add car form", () => {
  it("accepts the six fields", () => {
    const r = addCarSchema.safeParse({ ...car, vin: "wauzzz8k9ka123456", purchase: "14,500.00" });
    expect(r.success).toBe(true);
    expect(r.success && r.data.vin).toBe("WAUZZZ8K9KA123456");
  });
  it("requires make and model", () => {
    expect(fieldErrors(addCarSchema.safeParse({ ...car, make: " ", model: "" }))).toMatchObject({
      make: "Enter the make.",
      model: "Enter the model.",
    });
  });
  it("checks the VIN: 17 characters, no I, O or Q", () => {
    for (const vin of [
      "WAUZZZ8K9KA12345",
      "WAUZZZ8K9KA12345I",
      "WAUZZZ8K9KA12345O",
      "WAUZZZ8K9KA12345Q",
    ]) {
      expect(fieldErrors(addCarSchema.safeParse({ ...car, vin })).vin).toMatch(/17 letters/);
    }
  });
  it("checks the year", () => {
    expect(fieldErrors(addCarSchema.safeParse({ ...car, year: "1890" })).year).toBeTruthy();
    expect(fieldErrors(addCarSchema.safeParse({ ...car, year: "20x9" })).year).toBeTruthy();
  });
  it("needs a rate for a USD purchase", () => {
    expect(
      fieldErrors(addCarSchema.safeParse({ ...car, purchase: "10000", currency: "USD" })).rate,
    ).toMatch(/USD/);
    expect(
      addCarSchema.safeParse({ ...car, purchase: "10000", currency: "USD", rate: "0.92" }).success,
    ).toBe(true);
    expect(
      fieldErrors(
        addCarSchema.safeParse({ ...car, purchase: "10000", currency: "USD", rate: "0.1234567" }),
      ).rate,
    ).toBeTruthy();
    expect(
      fieldErrors(addCarSchema.safeParse({ ...car, purchase: "10000", currency: "USD", rate: "0" }))
        .rate,
    ).toBeTruthy();
  });
  it("rejects a bad amount", () => {
    expect(fieldErrors(addCarSchema.safeParse({ ...car, purchase: "ten" })).purchase).toBeTruthy();
  });
});

describe("cost form", () => {
  const cost = {
    category: "transport" as const,
    description: "",
    amount: "650",
    currency: "EUR" as const,
    rate: "",
    vat_reclaimable: "" as const,
    incurred_on: "",
  };
  it("requires an amount above zero", () => {
    expect(fieldErrors(costSchema.safeParse({ ...cost, amount: "" })).amount).toBeTruthy();
    expect(fieldErrors(costSchema.safeParse({ ...cost, amount: "0" })).amount).toBeTruthy();
  });
  it("asks whether VAT is reclaimable", () => {
    expect(
      fieldErrors(costSchema.safeParse({ ...cost, category: "vat" })).vat_reclaimable,
    ).toBeTruthy();
    expect(costSchema.safeParse({ ...cost, category: "vat", vat_reclaimable: "yes" }).success).toBe(
      true,
    );
  });
});

describe("sell form", () => {
  it("keeps VAT below the price", () => {
    const sale = {
      sale_price: "14,040",
      sale_vat: "2,040",
      currency: "EUR" as const,
      rate: "",
      sold_on: "2026-12-18",
      notes: "",
    };
    expect(sellSchema.safeParse(sale).success).toBe(true);
    expect(fieldErrors(sellSchema.safeParse({ ...sale, sale_vat: "15000" })).sale_vat).toBeTruthy();
    expect(fieldErrors(sellSchema.safeParse({ ...sale, sold_on: "" })).sold_on).toBeTruthy();
  });
});

describe("the latest year allowed", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const yearError = (year: string) => fieldErrors(addCarSchema.safeParse({ ...car, year })).year;

  it.each([
    ["America/New_York", "2026-12-31T23:30:00Z", 2026, "2028", "2029"],
    ["Asia/Tokyo", "2026-12-31T16:00:00Z", 2027, "2027", "2028"],
  ])("is one past the company's year on a device in %s", (...testCase) => {
    const [timezone, now, deviceYear, latest, tooLate] = testCase;
    vi.stubEnv("TZ", timezone);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    expect(new Date().getFullYear()).toBe(deviceYear);
    expect(yearError(latest)).toBeUndefined();
    expect(yearError(tooLate)).toContain(latest);
  });
});
