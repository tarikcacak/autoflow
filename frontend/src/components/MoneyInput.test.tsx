import { screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { buildSettings } from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { MoneyInput } from "./MoneyInput";

const LABEL = "Purchase cost";
const RATE_LABEL = "USD to EUR rate";
const LAST_RATE = "0.93";

type MoneyForm = { amount: string; currency: string; rate: string };

function MoneyHost({
  amountError,
  initialRate = "",
}: {
  amountError?: string;
  initialRate?: string;
}) {
  const form = useForm<MoneyForm>({
    defaultValues: { amount: "", currency: "EUR", rate: initialRate },
  });
  const errors = amountError ? { amount: { type: "server", message: amountError } } : {};
  return (
    <MoneyInput
      label={LABEL}
      amountName="amount"
      hint="Before VAT"
      register={form.register}
      watch={form.watch}
      errors={errors}
      setValue={form.setValue}
    />
  );
}

describe("MoneyInput", () => {
  it("shows the amount with its hint and no rate for EUR", () => {
    mockApi({ "GET /settings": buildSettings() });
    renderWithApp(<MoneyHost />);
    expect(screen.getByLabelText(LABEL)).toBeInTheDocument();
    expect(screen.getByText("Before VAT")).toBeInTheDocument();
    expect(screen.queryByLabelText(RATE_LABEL)).not.toBeInTheDocument();
  });

  it("shows the amount error", () => {
    mockApi({ "GET /settings": buildSettings() });
    renderWithApp(<MoneyHost amountError="Enter an amount." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter an amount.");
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-invalid", "true");
  });

  it("asks for the USD rate and fills in the last one used", async () => {
    mockApi({ "GET /settings": buildSettings({ last_usd_rate: LAST_RATE }) });
    const { user } = renderWithApp(<MoneyHost />);
    await user.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(await screen.findByDisplayValue(LAST_RATE)).toBe(screen.getByLabelText(RATE_LABEL));
  });

  it("keeps a rate that is already entered", async () => {
    mockApi({ "GET /settings": buildSettings({ last_usd_rate: LAST_RATE }) });
    const { user } = renderWithApp(<MoneyHost initialRate="0.9" />);
    await user.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(screen.getByLabelText(RATE_LABEL)).toHaveValue("0.9");
  });

  it("explains the fixed BAM rate", async () => {
    mockApi({ "GET /settings": buildSettings() });
    const { user } = renderWithApp(<MoneyHost />);
    await user.selectOptions(screen.getByLabelText("Currency"), "BAM");
    expect(screen.getByText(/fixed rate of 1.95583 KM/)).toBeInTheDocument();
  });
});
