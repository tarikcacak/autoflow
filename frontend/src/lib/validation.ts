/** Client-side form rules. They match the server's, and server field errors are shown the same way. */
import { z } from "zod";
import { parseAmount } from "./money";

export const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export const vinField = z
  .string()
  .transform((v) => v.trim().toUpperCase())
  .refine((v) => v === "" || VIN_RE.test(v), {
    message: "A VIN has 17 letters and digits, without I, O or Q.",
  });

const thisYear = new Date().getFullYear();

export const yearField = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= 1950 && Number(v) <= thisYear + 1),
    {
      message: `Enter a year from 1950 to ${thisYear + 1}.`,
    },
  );

export const rateField = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0), {
    message: "Enter the rate as a number above 0, with at most 6 decimals.",
  });

const amountText = (required: boolean, allowZero = false) =>
  z.string().refine(
    (v) => {
      if (v.trim() === "") return !required;
      const c = parseAmount(v);
      return c !== null && (allowZero ? c >= 0 : c > 0);
    },
    {
      message: required
        ? "Enter an amount, for example 12,500.00."
        : "Enter an amount, for example 12,500.00, or leave it empty.",
    },
  );

/** Money fields: amount + currency + a rate that is required for USD. */
function withUsdRate<T extends z.ZodRawShape>(shape: T, amountKey: string) {
  return z.object(shape).superRefine((v: Record<string, unknown>, ctx) => {
    if (
      v.currency === "USD" &&
      String(v[amountKey] ?? "").trim() !== "" &&
      String(v.rate ?? "").trim() === ""
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rate"],
        message: "Enter the USD to EUR rate for this amount.",
      });
    }
  });
}

export const currencyField = z.enum(["EUR", "BAM", "USD"]);

export const addCarSchema = withUsdRate(
  {
    make: z.string().trim().min(1, "Enter the make."),
    model: z.string().trim().min(1, "Enter the model."),
    year: yearField,
    supplier_id: z.string(),
    vin: vinField,
    purchase: amountText(false),
    currency: currencyField,
    rate: rateField,
  },
  "purchase",
);
export type AddCarForm = z.input<typeof addCarSchema>;

export const costSchema = withUsdRate(
  {
    category: z.enum(["purchase", "transport", "customs_duty", "vat", "repair", "other"]),
    description: z.string(),
    amount: amountText(true),
    currency: currencyField,
    rate: rateField,
    vat_reclaimable: z.enum(["", "yes", "no"]),
    incurred_on: z.string(),
  },
  "amount",
).superRefine((v, ctx) => {
  if (v.category === "vat" && v.vat_reclaimable === "") {
    ctx.addIssue({
      code: "custom",
      path: ["vat_reclaimable"],
      message: "Say whether this VAT can be reclaimed.",
    });
  }
});
export type CostForm = z.input<typeof costSchema>;

export const reserveSchema = withUsdRate(
  {
    customer_id: z.string().min(1, "Pick a customer."),
    deposit: amountText(true, true),
    currency: currencyField,
    rate: rateField,
    reserved_on: z.string().min(1, "Enter the reservation date."),
    notes: z.string(),
  },
  "deposit",
);
export type ReserveForm = z.input<typeof reserveSchema>;

export const sellSchema = withUsdRate(
  {
    sale_price: amountText(true),
    sale_vat: amountText(true, true),
    currency: currencyField,
    rate: rateField,
    sold_on: z.string().min(1, "Enter the sale date."),
    notes: z.string(),
  },
  "sale_price",
).superRefine((v, ctx) => {
  const price = parseAmount(v.sale_price);
  const vat = parseAmount(v.sale_vat);
  if (price !== null && vat !== null && vat >= price) {
    ctx.addIssue({
      code: "custom",
      path: ["sale_vat"],
      message: "The VAT must be less than the sale price.",
    });
  }
});
export type SellForm = z.input<typeof sellSchema>;

/** Turn the zod errors of a form into { field: message }. */
export function fieldErrors(result: {
  success: boolean;
  error?: z.ZodError;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (result.success || !result.error) return out;
  for (const issue of result.error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
