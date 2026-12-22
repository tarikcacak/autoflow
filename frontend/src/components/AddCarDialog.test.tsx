import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildCar, buildSettings, buildSupplier, page } from "../test/builders";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { AddCarDialog } from "./AddCarDialog";

const CREATED = 201;
const UNPROCESSABLE = 422;
const CONFLICT = 409;
const NEW_CAR_ID = 9;
const HOME = "/";

function setup(routes: Record<string, unknown> = {}) {
  const mock = mockApi({
    "GET /suppliers": page([buildSupplier({ id: 2, name: "Auto Haus" })]),
    "GET /settings": buildSettings(),
    ...routes,
  });
  const onOpenChange = vi.fn();
  const view = renderWithApp(<AddCarDialog open onOpenChange={onOpenChange} />, {
    route: HOME,
    path: HOME,
  });
  return { ...view, mock, onOpenChange };
}

describe("AddCarDialog", () => {
  it("asks for make and model", async () => {
    const { user, mock } = setup();
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(await screen.findByText("Enter the make.")).toBeInTheDocument();
    expect(screen.getByText("Enter the model.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/cars")).toHaveLength(0);
  });

  it("creates the car, then closes and opens it", async () => {
    const { user, mock, onOpenChange } = setup({
      "POST /cars": reply(CREATED, buildCar({ id: NEW_CAR_ID, make: "Volkswagen", model: "Golf" })),
    });
    await user.type(screen.getByLabelText("Make"), " Volkswagen ");
    await user.type(screen.getByLabelText("Model"), "Golf");
    await user.type(screen.getByLabelText("Year"), "2021");
    await user.selectOptions(await screen.findByLabelText("Supplier"), "Auto Haus");
    await user.type(screen.getByLabelText("VIN"), "wvwzzz1kzbw123456");
    await user.type(screen.getByLabelText("Purchase cost (optional)"), "12500");
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(await screen.findByText("Volkswagen Golf added to Sourcing.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/cars")[0].body).toEqual({
      make: "Volkswagen",
      model: "Golf",
      year: 2021,
      supplier_id: 2,
      vin: "WVWZZZ1KZBW123456",
      purchase_cost: { cents: 1_250_000, currency: "EUR", rate: null },
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("sends empty optional fields as null", async () => {
    const { user, mock } = setup({ "POST /cars": reply(CREATED, buildCar()) });
    await user.type(screen.getByLabelText("Make"), "BMW");
    await user.type(screen.getByLabelText("Model"), "320d");
    await user.click(screen.getByRole("button", { name: "Add car" }));
    await screen.findByText("Other page");
    expect(mock.callsTo("POST", "/cars")[0].body).toEqual({
      make: "BMW",
      model: "320d",
      year: null,
      supplier_id: null,
      vin: null,
      purchase_cost: null,
    });
  });

  it("puts server field errors on the purchase cost", async () => {
    const { user, onOpenChange } = setup({
      "POST /cars": apiError(UNPROCESSABLE, "Check the form.", {
        "purchase_cost.cents": "Too big",
      }),
    });
    await user.type(screen.getByLabelText("Make"), "BMW");
    await user.type(screen.getByLabelText("Model"), "320d");
    await user.type(screen.getByLabelText("Purchase cost (optional)"), "1");
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(await screen.findByText("Too big")).toBeInTheDocument();
    expect(screen.queryByText("Check the form.")).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows other server errors above the buttons", async () => {
    const { user } = setup({ "POST /cars": apiError(CONFLICT, "That VIN is taken.") });
    await user.type(screen.getByLabelText("Make"), "BMW");
    await user.type(screen.getByLabelText("Model"), "320d");
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(await screen.findAllByText("That VIN is taken.")).not.toHaveLength(0);
    expect(screen.getAllByRole("alert").some((a) => a.textContent === "That VIN is taken.")).toBe(
      true,
    );
  });

  it("closes from Cancel", async () => {
    const { user, onOpenChange } = setup();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
