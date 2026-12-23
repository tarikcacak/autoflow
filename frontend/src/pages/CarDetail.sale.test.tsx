import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Lead } from "../lib/types";
import {
  CHANGED_BY_MARKO,
  CHANGED_BY_MARKO_LINE,
  buildCar,
  buildCustomer,
  buildLead,
  buildSale,
  eur,
  page,
} from "../test/builders";
import { buildCarAt, CAR_URL, carDetailRoutes, carTabRoute } from "../test/builders-car";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { CarDetail, LeadDialog } from "./CarDetail";

const UNPROCESSABLE = 422;
const CREATED = 201;

const listedCar = buildCarAt("listed", { next: "reserved", next_needs_form: true });

function setup(routes: Record<string, unknown>, car = listedCar) {
  const mock = mockApi({
    ...carDetailRoutes(car),
    [`GET ${CAR_URL}/sales`]: [],
    "GET /leads": page<Lead>([]),
    ...routes,
  });
  const view = renderWithApp(<CarDetail />, carTabRoute("sale"));
  return { ...view, mock };
}

describe("Sale tab", () => {
  it("offers to reserve a listed car without a reservation", async () => {
    const { user, mock } = setup({});
    expect(await screen.findByText("No reservation yet.")).toBeInTheDocument();
    expect(await screen.findByText("No leads for this car yet.")).toBeInTheDocument();
    expect(mock.callsTo("GET", "/leads")[0].query.get("car_id")).toBe("1");
    await user.click(screen.getByRole("button", { name: "Reserve this car" }));
    expect(await screen.findByRole("dialog", { name: "Reserve BMW 320d" })).toBeInTheDocument();
  });

  it("doesn't offer a reservation for a car that isn't listed", async () => {
    setup({}, buildCarAt("reconditioning"));
    expect(await screen.findByText("No reservation yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reserve this car" })).not.toBeInTheDocument();
  });

  it("shows a reservation, a delivered sale and a cancelled one", async () => {
    setup({
      [`GET ${CAR_URL}/sales`]: [
        buildSale({ id: 1, reserved_on: null }),
        buildSale({
          id: 2,
          status: "sold",
          customer: { id: 2, name: "Edin Kovac" },
          sale_price: eur(2_500_000),
          sale_vat: eur(400_000),
          net_sale: eur(2_100_000),
          sold_on: "2026-12-21",
          delivered_on: "2026-12-22",
          notes: "Paid in full",
        }),
        buildSale({
          id: 3,
          status: "cancelled",
          customer: null,
          cancelled_on: "2026-12-19",
          deposit_outcome: "kept",
        }),
        buildSale({ id: 4, status: "cancelled", deposit_outcome: "refunded" }),
      ],
    });
    const reserved = await screen.findByTestId("sale-reserved");
    expect(reserved).toHaveTextContent("Reserved");
    expect(reserved).toHaveTextContent("Deposit€1,000.00");
    expect(reserved).toHaveTextContent("Reserved on—");
    expect(within(reserved).getByRole("link", { name: "Amra Hodzic" })).toHaveAttribute(
      "href",
      "/customers/1",
    );

    const sold = screen.getByTestId("sale-sold");
    expect(sold).toHaveTextContent("Sale price€25,000.00 incl. €4,000.00 VAT");
    expect(sold).toHaveTextContent("Net sale (EUR)€21,000.00");
    expect(sold).toHaveTextContent("Sold on21 Dec 2026");
    expect(sold).toHaveTextContent("Delivered on22 Dec 2026");
    expect(sold).toHaveTextContent("NotesPaid in full");

    const [kept, refunded] = screen.getAllByTestId("sale-cancelled");
    expect(kept).toHaveTextContent("Cancelled on19 Dec 2026");
    expect(within(kept).getByTestId("deposit-outcome")).toHaveTextContent("Kept");
    expect(within(kept).queryByRole("link")).not.toBeInTheDocument();
    expect(within(refunded).getByTestId("deposit-outcome")).toHaveTextContent("Refunded");
    expect(screen.queryByText("No reservation yet.")).not.toBeInTheDocument();
  });

  it("shows who added and last changed a sale", async () => {
    setup({ [`GET ${CAR_URL}/sales`]: [buildSale(CHANGED_BY_MARKO)] });
    expect(await screen.findByTestId("sale-reserved")).toHaveTextContent(CHANGED_BY_MARKO_LINE);
  });

  it("lists interested customers", async () => {
    setup({
      "GET /leads": page([
        buildLead({ id: 1, status: "viewing", notes: "Wants a test drive", overdue: true }),
        buildLead({
          id: 2,
          customer: { id: 2, name: "Edin Kovac" },
          status: "new",
          follow_up_on: null,
        }),
      ]),
    });
    expect(await screen.findByRole("link", { name: "Edin Kovac" })).toHaveAttribute(
      "href",
      "/customers/2",
    );
    const overdue = screen.getByText("Follow up 22 Dec 2026 · Wants a test drive");
    expect(overdue).toHaveClass("text-over");
    expect(screen.getByText("No follow-up set")).toHaveClass("text-muted");
    expect(screen.getByText("Viewing")).toBeInTheDocument();
  });

  it("adds a lead for this car", async () => {
    const { user, mock } = setup({
      "GET /cars": page([buildCar(), buildCar({ id: 2, model: "X5", vin: null })]),
      "POST /leads": reply(CREATED, buildLead()),
    });
    await user.click(await screen.findByRole("button", { name: "Add lead" }));
    const dialog = await screen.findByRole("dialog", { name: "Add lead" });
    expect(
      await within(dialog).findByRole("option", { name: "BMW X5 2019 · no VIN" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Car")).toHaveValue("1");
    expect(
      within(dialog).getByRole("option", { name: "BMW 320d 2019 · …123456" }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Add lead" }));
    expect(await within(dialog).findByText("Pick a customer.")).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText("Customer"), "Amra Hodzic");
    await user.selectOptions(within(dialog).getByLabelText("Status"), "Contacted");
    await user.type(within(dialog).getByLabelText("Follow up on"), "2026-12-30");
    await user.type(within(dialog).getByLabelText("Notes"), "Called twice");
    await user.click(within(dialog).getByRole("button", { name: "Add lead" }));

    expect(await screen.findByText("Lead added.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/leads")[0].body).toEqual({
      customer_id: 1,
      car_id: 1,
      status: "contacted",
      follow_up_on: "2026-12-30",
      notes: "Called twice",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("LeadDialog", () => {
  function renderDialog(props: Partial<Parameters<typeof LeadDialog>[0]>, routes = {}) {
    const mock = mockApi({
      "GET /customers": page([buildCustomer(), buildCustomer({ id: 2, name: "Edin Kovac" })]),
      "GET /cars": page([buildCar()]),
      ...routes,
    });
    let closed = 0;
    const view = renderWithApp(<LeadDialog {...props} onClose={() => (closed += 1)} />);
    return { ...view, mock, closedCount: () => closed };
  }

  it("edits an existing lead", async () => {
    const lead = buildLead({ id: 7, status: "negotiating", notes: "Close to a deal" });
    const { user, mock, closedCount } = renderDialog({ lead }, { "PATCH /leads/7": buildLead() });
    const dialog = await screen.findByRole("dialog", { name: "Edit lead" });
    await within(dialog).findByRole("option", { name: "Amra Hodzic" });
    expect(within(dialog).getByLabelText("Customer")).toHaveValue("1");
    expect(within(dialog).getByLabelText("Status")).toHaveValue("negotiating");
    expect(within(dialog).getByLabelText("Notes")).toHaveValue("Close to a deal");

    await user.selectOptions(within(dialog).getByLabelText("Status"), "Won");
    await user.selectOptions(within(dialog).getByLabelText("Car"), "No car yet");
    await user.click(within(dialog).getByRole("button", { name: "Save lead" }));

    expect(await screen.findByText("Lead saved.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", "/leads/7")[0].body).toEqual({
      customer_id: 1,
      car_id: null,
      status: "won",
      follow_up_on: "2026-12-22",
      notes: "Close to a deal",
    });
    expect(closedCount()).toBe(1);
  });

  it("starts from a customer, without a car", async () => {
    const { user, mock } = renderDialog(
      { customerId: 2 },
      { "POST /leads": reply(CREATED, buildLead()) },
    );
    const dialog = await screen.findByRole("dialog", { name: "Add lead" });
    await within(dialog).findByRole("option", { name: "Edin Kovac" });
    expect(within(dialog).getByLabelText("Customer")).toHaveValue("2");
    expect(within(dialog).getByLabelText("Car")).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Add lead" }));
    await waitFor(() => expect(mock.callsTo("POST", "/leads")).toHaveLength(1));
    expect(mock.callsTo("POST", "/leads")[0].body).toEqual({
      customer_id: 2,
      car_id: null,
      status: "new",
      follow_up_on: null,
      notes: null,
    });
  });

  it("shows a server error that isn't about the customer", async () => {
    const { user, closedCount } = renderDialog(
      { customerId: 1 },
      {
        "POST /leads": apiError(UNPROCESSABLE, "Invalid", {
          follow_up_on: "The follow-up date is in the past.",
        }),
      },
    );
    const dialog = await screen.findByRole("dialog", { name: "Add lead" });
    await user.click(within(dialog).getByRole("button", { name: "Add lead" }));
    expect(
      await within(dialog).findByText("The follow-up date is in the past."),
    ).toBeInTheDocument();
    expect(closedCount()).toBe(0);
  });

  it("closes from its Close button", async () => {
    const { user, closedCount } = renderDialog({});
    const dialog = await screen.findByRole("dialog", { name: "Add lead" });
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(closedCount()).toBe(1);
  });

  it("closes on Cancel", async () => {
    const { user, mock, closedCount } = renderDialog({});
    const dialog = await screen.findByRole("dialog", { name: "Add lead" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(closedCount()).toBe(1);
    expect(mock.callsTo("POST", "/leads")).toHaveLength(0);
  });
});
