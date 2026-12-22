import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { todayISO } from "../lib/forms";
import type { StageKey } from "../lib/types";
import { buildCar, buildCustomer, buildSale, buildSettings, eur, page } from "../test/builders";
import { buildCarAt, CAR_URL } from "../test/builders-car";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { useMoves, type MovableCar } from "./MoveController";

const UNPROCESSABLE = 422;
const CONFLICT = 409;

function MoveButtons({ car, to }: { car: MovableCar; to: StageKey }) {
  const { move, cancel, drop } = useMoves();
  return (
    <>
      <button onClick={() => move(car, to)}>Move it</button>
      <button onClick={() => cancel(car)}>Cancel the deal</button>
      <button onClick={() => drop(car)}>Drop it</button>
    </>
  );
}

const baseRoutes = {
  "GET /customers": page([buildCustomer()]),
  "GET /settings": buildSettings(),
};

function setup(car: MovableCar, to: StageKey, routes: Record<string, unknown> = {}) {
  const mock = mockApi({ ...baseRoutes, ...routes });
  const view = renderWithApp(<MoveButtons car={car} to={to} />);
  return { ...view, mock };
}

const dialog = (name: string) => screen.findByRole("dialog", { name });

describe("MoveController plain moves", () => {
  it("moves a car one step and confirms it", async () => {
    const car = buildCarAt("purchased", { next: "paid" });
    const { user, mock } = setup(car, "paid", {
      [`POST ${CAR_URL}/move`]: buildCarAt("paid"),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    expect(await screen.findByText("BMW 320d moved to Paid.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/move`)[0].body).toEqual({ to_stage: "paid" });
  });

  it("does nothing for a car locked in a shipment", async () => {
    const car = buildCarAt("in_transit", { next: "arrived", locked_by: "SH-001" });
    const { user, mock } = setup(car, "arrived");
    await user.click(screen.getByRole("button", { name: "Move it" }));
    expect(mock.callsTo("POST", `${CAR_URL}/move`)).toHaveLength(0);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does nothing outside a MoveController", async () => {
    const mock = mockApi({});
    const user = userEvent.setup();
    render(<MoveButtons car={buildCarAt("purchased", { next: "paid" })} to="paid" />);
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await user.click(screen.getByRole("button", { name: "Cancel the deal" }));
    await user.click(screen.getByRole("button", { name: "Drop it" }));
    expect(mock.calls).toHaveLength(0);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("MoveController dialogs", () => {
  const routes = {
    [`GET ${CAR_URL}/sales`]: [],
    [`GET ${CAR_URL}`]: buildCar(),
  };
  const cases: { title: string; car: MovableCar; to: StageKey; opener: string }[] = [
    {
      title: "Reserve BMW 320d",
      car: buildCarAt("listed", { next: "reserved", next_needs_form: true }),
      to: "reserved",
      opener: "Move it",
    },
    {
      title: "Sell BMW 320d",
      car: buildCarAt("reserved", { next: "sold", next_needs_form: true }),
      to: "sold",
      opener: "Move it",
    },
    {
      title: "Deliver BMW 320d",
      car: buildCarAt("sold", { next: "delivered", next_needs_form: true }),
      to: "delivered",
      opener: "Move it",
    },
    {
      title: "Cancel reservation",
      car: buildCarAt("reserved", { cancel: true }),
      to: "listed",
      opener: "Cancel the deal",
    },
    { title: "Drop BMW 320d", car: buildCarAt("sourcing"), to: "purchased", opener: "Drop it" },
  ];

  it.each(cases)("closes $title from its Close button", async ({ title, car, to, opener }) => {
    const { user } = setup(car, to, routes);
    await user.click(screen.getByRole("button", { name: opener }));
    await dialog(title);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    { title: "Reserve BMW 320d", field: "Customer", car: cases[0].car, to: cases[0].to },
    { title: "Deliver BMW 320d", field: "Delivery date", car: cases[2].car, to: cases[2].to },
  ])("focuses the $field field when $title opens", async ({ title, field, car, to }) => {
    const { user } = setup(car, to, routes);
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog(title);
    await waitFor(() => expect(screen.getByLabelText(field)).toHaveFocus());
  });

  it("focuses the reason when the drop dialog opens", async () => {
    const { user } = setup(buildCarAt("sourcing"), "purchased");
    await user.click(screen.getByRole("button", { name: "Drop it" }));
    await dialog("Drop BMW 320d");
    await waitFor(() => expect(screen.getByLabelText("Reason")).toHaveFocus());
  });
});

describe("Reserve dialog", () => {
  const listed = buildCarAt("listed", { next: "reserved", next_needs_form: true });

  it("asks for a customer, then reserves the car", async () => {
    const { user, mock } = setup(listed, "reserved", {
      [`POST ${CAR_URL}/reserve`]: buildCarAt("reserved"),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Reserve BMW 320d");
    await user.click(screen.getByRole("button", { name: "Reserve car" }));
    expect(await screen.findByText("Pick a customer.")).toBeInTheDocument();

    await screen.findByRole("option", { name: "Amra Hodzic" });
    await user.selectOptions(screen.getByLabelText("Customer"), "Amra Hodzic");
    await user.type(screen.getByLabelText("Deposit"), "1,000");
    await user.type(screen.getByLabelText("Notes"), "Pays on Friday");
    await user.click(screen.getByRole("button", { name: "Reserve car" }));

    expect(await screen.findByText("BMW 320d reserved.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/reserve`)[0].body).toEqual({
      customer_id: 1,
      deposit: { cents: 100_000, currency: "EUR", rate: null },
      reserved_on: todayISO(),
      notes: "Pays on Friday",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows server field errors and other errors in the form", async () => {
    let attempt = 0;
    const { user } = setup(listed, "reserved", {
      [`POST ${CAR_URL}/reserve`]: () => {
        attempt += 1;
        return attempt === 1
          ? apiError(UNPROCESSABLE, "Invalid", { deposit: "The deposit is too large." })
          : apiError(UNPROCESSABLE, "The car is no longer listed.");
      },
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await screen.findByRole("option", { name: "Amra Hodzic" });
    await user.selectOptions(screen.getByLabelText("Customer"), "Amra Hodzic");
    await user.type(screen.getByLabelText("Deposit"), "0");
    await user.click(screen.getByRole("button", { name: "Reserve car" }));
    expect(await screen.findByText("The deposit is too large.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reserve car" }));
    expect(await screen.findByText("The car is no longer listed.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Reserve BMW 320d" })).toBeInTheDocument();
  });

  it("closes without saving on Cancel", async () => {
    const { user, mock } = setup(listed, "reserved");
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Reserve BMW 320d");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/reserve`)).toHaveLength(0);
  });
});

describe("Sell dialog", () => {
  const reserved = buildCarAt("reserved", { next: "sold", next_needs_form: true });
  const askingCar = buildCar({ asking_price: eur(2_500_000) });

  it("fills in the asking price and reservation notes, then records the sale", async () => {
    const { user, mock } = setup(reserved, "sold", {
      [`GET ${CAR_URL}/sales`]: [buildSale({ notes: "Winter tyres included" })],
      [`GET ${CAR_URL}`]: askingCar,
      [`POST ${CAR_URL}/sell`]: buildCarAt("sold"),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Sell BMW 320d");
    expect(
      screen.getByText("Reserved by Amra Hodzic. The car moves to Sold when you save."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("Sale price, including VAT")).toHaveValue("25000.00"),
    );
    expect(screen.getByLabelText("Notes")).toHaveValue("Winter tyres included");

    await user.type(screen.getByLabelText("VAT on the sale (EUR)"), "4000");
    await user.click(screen.getByRole("button", { name: "Record sale" }));

    expect(await screen.findByText("BMW 320d sold.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/sell`)[0].body).toEqual({
      sale_price: { cents: 2_500_000, currency: "EUR", rate: null },
      sale_vat_cents: 400_000,
      sold_on: todayISO(),
      notes: "Winter tyres included",
    });
  });

  it("puts the server's VAT error next to the VAT field", async () => {
    const { user } = setup(reserved, "sold", {
      [`GET ${CAR_URL}/sales`]: [],
      [`GET ${CAR_URL}`]: askingCar,
      [`POST ${CAR_URL}/sell`]: apiError(UNPROCESSABLE, "Invalid", {
        sale_vat_cents: "The VAT does not match the invoice.",
      }),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Sell BMW 320d");
    expect(screen.getByText("The car moves to Sold when you save.")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("Sale price, including VAT")).toHaveValue("25000.00"),
    );
    await user.type(screen.getByLabelText("VAT on the sale (EUR)"), "100");
    await user.click(screen.getByRole("button", { name: "Record sale" }));
    expect(await screen.findByText("The VAT does not match the invoice.")).toBeInTheDocument();
    expect(screen.getByLabelText("VAT on the sale (EUR)")).toHaveAttribute("aria-invalid", "true");
  });

  it("closes without saving on Cancel", async () => {
    const { user, mock } = setup(reserved, "sold", {
      [`GET ${CAR_URL}/sales`]: [],
      [`GET ${CAR_URL}`]: buildCar({ asking_price: null }),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Sell BMW 320d");
    expect(screen.getByLabelText("Sale price, including VAT")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/sell`)).toHaveLength(0);
  });
});

describe("Deliver dialog", () => {
  const sold = buildCarAt("sold", { next: "delivered", next_needs_form: true });

  it("needs a delivery date, then marks the car delivered", async () => {
    const { user, mock } = setup(sold, "delivered", {
      [`POST ${CAR_URL}/deliver`]: buildCarAt("delivered"),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Deliver BMW 320d");
    const date = screen.getByLabelText("Delivery date");
    expect(date).toHaveValue(todayISO());
    await user.clear(date);
    await user.click(screen.getByRole("button", { name: "Mark delivered" }));
    expect(await screen.findByText("Enter the delivery date.")).toBeInTheDocument();

    await user.type(date, "2026-12-23");
    await user.click(screen.getByRole("button", { name: "Mark delivered" }));
    expect(await screen.findByText("BMW 320d delivered.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/deliver`)[0].body).toEqual({
      delivered_on: "2026-12-23",
    });
  });

  it("shows a server error in the dialog", async () => {
    const { user } = setup(sold, "delivered", {
      [`POST ${CAR_URL}/deliver`]: apiError(UNPROCESSABLE, "The delivery date is before the sale."),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Deliver BMW 320d");
    await user.click(screen.getByRole("button", { name: "Mark delivered" }));
    expect(await screen.findByText("The delivery date is before the sale.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Cancel dialog", () => {
  const reserved = buildCarAt("reserved", { back: "listed", back_is_cancel: true, cancel: true });

  it("opens when moving a reservation back, and asks what happened to the deposit", async () => {
    const { user, mock } = setup(reserved, "listed", {
      [`POST ${CAR_URL}/cancel-sale`]: buildCarAt("listed"),
    });
    await user.click(screen.getByRole("button", { name: "Move it" }));
    await dialog("Cancel reservation");
    expect(
      screen.getByText(
        "BMW 320d goes back to Listed for sale. The reservation is kept on record as cancelled.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel reservation" }));
    expect(
      await screen.findByText("Say whether the deposit was kept or refunded."),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText("Deposit kept"));
    expect(screen.queryByText("Say whether the deposit was kept or refunded.")).toBeNull();
    await user.type(screen.getByLabelText("Note"), "Found a cheaper car");
    await user.click(screen.getByRole("button", { name: "Cancel reservation" }));

    expect(
      await screen.findByText("The reservation was cancelled. BMW 320d is listed for sale again."),
    ).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/cancel-sale`)[0].body).toEqual({
      deposit_outcome: "kept",
      note: "Found a cheaper car",
    });
  });

  it("cancels a sale with a refunded deposit and no note", async () => {
    const sold = buildCarAt("sold", { cancel: true });
    const { user, mock } = setup(sold, "delivered", {
      [`POST ${CAR_URL}/cancel-sale`]: buildCarAt("listed"),
    });
    await user.click(screen.getByRole("button", { name: "Cancel the deal" }));
    await dialog("Cancel sale");
    await user.click(screen.getByLabelText("Deposit refunded"));
    await user.click(screen.getByRole("button", { name: "Cancel sale" }));
    expect(
      await screen.findByText("The sale was cancelled. BMW 320d is listed for sale again."),
    ).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/cancel-sale`)[0].body).toEqual({
      deposit_outcome: "refunded",
      note: null,
    });
  });

  it("shows a server error and can be closed without cancelling", async () => {
    const { user } = setup(reserved, "listed", {
      [`POST ${CAR_URL}/cancel-sale`]: apiError(CONFLICT, "The car was already sold."),
    });
    await user.click(screen.getByRole("button", { name: "Cancel the deal" }));
    await dialog("Cancel reservation");
    await user.click(screen.getByLabelText("Deposit refunded"));
    await user.click(screen.getByRole("button", { name: "Cancel reservation" }));
    expect(await screen.findAllByText("The car was already sold.")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Keep the reservation" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Drop dialog", () => {
  const sourcing = buildCarAt("sourcing", { drop: true });

  it("needs a reason, then drops the car", async () => {
    const { user, mock } = setup(sourcing, "purchased", {
      [`POST ${CAR_URL}/drop`]: reply(200, buildCarAt("sourcing", {}, { status: "dropped" })),
    });
    await user.click(screen.getByRole("button", { name: "Drop it" }));
    await dialog("Drop BMW 320d");
    await user.type(screen.getByLabelText("Reason"), "   ");
    await user.click(screen.getByRole("button", { name: "Drop car" }));
    expect(await screen.findByText("Enter a reason.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Reason"), "Accident damage");
    await user.click(screen.getByRole("button", { name: "Drop car" }));
    expect(
      await screen.findByText("BMW 320d dropped. It can still be found by search."),
    ).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/drop`)[0].body).toEqual({
      reason: "   Accident damage",
    });
  });

  it("shows a server error and can be closed with Keep it", async () => {
    const { user } = setup(sourcing, "purchased", {
      [`POST ${CAR_URL}/drop`]: apiError(UNPROCESSABLE, "The car is already sold."),
    });
    await user.click(screen.getByRole("button", { name: "Drop it" }));
    await dialog("Drop BMW 320d");
    await user.type(screen.getByLabelText("Reason"), "Too expensive");
    await user.click(screen.getByRole("button", { name: "Drop car" }));
    expect(await screen.findByText("The car is already sold.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
