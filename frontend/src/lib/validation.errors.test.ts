import { describe, expect, it } from "vitest";
import { z } from "zod";
import { addCarSchema, fieldErrors, type AddCarForm } from "./validation";

const buildAddCarForm = (over: Partial<AddCarForm> = {}): AddCarForm => ({
  make: "BMW",
  model: "320d",
  year: "",
  supplier_id: "",
  vin: "",
  purchase: "",
  currency: "EUR",
  rate: "",
  ...over,
});

describe("fieldErrors", () => {
  it("is empty for a valid form", () => {
    expect(fieldErrors(addCarSchema.safeParse(buildAddCarForm()))).toEqual({});
  });

  it("keeps the first message for each field", () => {
    const result = addCarSchema.safeParse(buildAddCarForm({ make: "", purchase: "x" }));
    expect(fieldErrors(result)).toMatchObject({
      make: "Enter the make.",
      purchase: "Enter an amount, for example 12,500.00, or leave it empty.",
    });
  });

  it("keeps the first of two messages on the same field", () => {
    const error = new z.ZodError([
      { code: "custom", path: ["make"], message: "First", input: "" },
      { code: "custom", path: ["make"], message: "Second", input: "" },
    ]);
    expect(fieldErrors({ success: false, error }).make).toBe("First");
  });
});
