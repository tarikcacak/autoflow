import { z } from "zod";
import { translateMessage } from "../i18n";
import { formatNumber } from "./format";
import { todayISO } from "./forms";
import { normalizeRate, parseAmount } from "./money";

const ISO_YEAR_LENGTH = 4;

export const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export const vinField = z
  .string()
  .transform((v) => v.trim().toUpperCase())
  .refine((v) => v === "" || VIN_RE.test(v), {
    message: "validation.vin",
  });

export const MIN_YEAR = 1950;
export const maxYear = (): number => Number(todayISO().slice(0, ISO_YEAR_LENGTH)) + 1;
const AMOUNT_EXAMPLE = 12500;

export const yearField = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || (/^\d{4}$/.test(v) && Number(v) >= MIN_YEAR && Number(v) <= maxYear()),
    { message: "validation.year" },
  );

export const rateField = z
  .string()
  .trim()
  .refine(
    (v) => {
      const rate = normalizeRate(v);
      return rate === "" || (/^\d+(\.\d{1,6})?$/.test(rate) && Number(rate) > 0);
    },
    { message: "validation.rate" },
  );

const amountText = (required: boolean, allowZero = false) =>
  z.string().refine(
    (v) => {
      if (v.trim() === "") return !required;
      const c = parseAmount(v);
      return c !== null && (allowZero ? c >= 0 : c > 0);
    },
    { message: required ? "validation.amountRequired" : "validation.amountOptional" },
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
        message: "validation.usdRate",
      });
    }
  });
}

export const currencyField = z.enum(["EUR", "BAM", "USD"]);

export const addCarSchema = withUsdRate(
  {
    make: z.string().trim().min(1, "validation.make"),
    model: z.string().trim().min(1, "validation.model"),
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
      message: "validation.vatReclaimable",
    });
  }
});
export type CostForm = z.input<typeof costSchema>;

export const reserveSchema = withUsdRate(
  {
    customer_id: z.string().min(1, "validation.customer"),
    deposit: amountText(true, true),
    currency: currencyField,
    rate: rateField,
    reserved_on: z.string().min(1, "validation.reservationDate"),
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
    sold_on: z.string().min(1, "validation.saleDate"),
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
      message: "validation.vatBelowPrice",
    });
  }
});
export type SellForm = z.input<typeof sellSchema>;

export const messageValues = () => ({
  min: MIN_YEAR,
  max: maxYear(),
  example: formatNumber(AMOUNT_EXAMPLE, 2),
});

export const showMessage = (message: string) => translateMessage(message, messageValues());

export function fieldErrors(result: {
  success: boolean;
  error?: z.ZodError;
}): Record<string, string> {
  const out: Record<string, string> = {};
  if (result.success || !result.error) return out;
  for (const issue of result.error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = showMessage(issue.message);
  }
  return out;
}
