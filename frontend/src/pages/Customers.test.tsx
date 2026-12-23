import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CHANGED_BY_MARKO,
  CHANGED_BY_MARKO_LINE,
  buildCustomer,
  buildLead,
  eur,
  page,
} from "../test/builders";
import { buildPurchase, buildSoldPurchase } from "../test/builders-records";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { CustomerDetail, Customers } from "./Customers";

const LIST_ROUTE = { route: "/customers", path: "/customers" };
const DETAIL_ROUTE = { route: "/customers/1", path: "/customers/:id" };
const NEW_ID = 5;

const renderList = () => renderWithApp(<Customers />, LIST_ROUTE);
const renderDetail = () => renderWithApp(<CustomerDetail />, DETAIL_ROUTE);
const dialog = () => within(screen.getByRole("dialog"));

describe("Customers list", () => {
  it("lists customers sorted by name and shows a dash for missing details", async () => {
    const mock = mockApi({
      "GET /customers": page([
        buildCustomer(),
        buildCustomer({ id: 2, name: "Edin Begic", city: null, phone: null, email: null }),
      ]),
    });
    renderList();
    expect(await screen.findByText("Amra Hodzic")).toBeInTheDocument();
    const row = screen.getByText("Edin Begic").closest("tr")!;
    expect(within(row).getAllByText("—")).toHaveLength(3);
    expect(mock.callsTo("GET", "/customers")[0].query.get("sort")).toBe("name");
  });

  it("opens a customer when its row is clicked", async () => {
    mockApi({ "GET /customers": page([buildCustomer()]) });
    const { user } = renderList();
    await user.click(await screen.findByText("Amra Hodzic"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("adds a customer and opens it", async () => {
    const mock = mockApi({
      "GET /customers": page([]),
      "POST /customers": reply(201, buildCustomer({ id: NEW_ID, name: "Lejla" })),
    });
    const { user } = renderList();
    expect(await screen.findByText("No customers yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add customer" }));
    await user.type(dialog().getByLabelText("Name"), "Lejla");
    await user.type(dialog().getByLabelText("City"), "Mostar");
    await user.click(dialog().getByRole("button", { name: "Add customer" }));
    expect(await screen.findByText("Customer added.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/customers")[0].body).toEqual({
      name: "Lejla",
      city: "Mostar",
      phone: null,
      email: null,
      notes: null,
    });
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("closes the add form on cancel without saving", async () => {
    const mock = mockApi({ "GET /customers": page([]) });
    const { user } = renderList();
    await user.click(screen.getByRole("button", { name: "Add customer" }));
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("POST", "/customers")).toHaveLength(0);
  });
});

describe("Customer detail", () => {
  it("shows a loading state, then the customer with contact details", async () => {
    mockApi({ "GET /customers/1": buildCustomer({ leads: [], purchases: [] }) });
    renderDetail();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Amra Hodzic" })).toBeInTheDocument();
    expect(screen.getByText("Sarajevo · +387 61 000 000 · amra@example.com")).toBeInTheDocument();
    expect(screen.getByText("No leads yet.")).toBeInTheDocument();
    expect(screen.getByText("Nothing bought yet.")).toBeInTheDocument();
  });

  it("shows who added and last changed the customer", async () => {
    mockApi({ "GET /customers/1": buildCustomer(CHANGED_BY_MARKO) });
    renderDetail();
    expect(await screen.findByText(CHANGED_BY_MARKO_LINE)).toBeInTheDocument();
  });

  it("falls back to 'Customer' when there are no contact details", async () => {
    mockApi({
      "GET /customers/1": buildCustomer({ city: null, phone: null, email: null }),
    });
    renderDetail();
    expect(await screen.findByText("Customer")).toBeInTheDocument();
  });

  it("shows the API error when the customer can't be loaded", async () => {
    mockApi({ "GET /customers/1": apiError(404, "Customer not found.") });
    renderDetail();
    expect(await screen.findByRole("alert")).toHaveTextContent("Customer not found.");
  });

  it("lists leads with their car, follow-up and notes", async () => {
    mockApi({
      "GET /customers/1": buildCustomer({
        leads: [
          buildLead({ notes: "Wants black", overdue: true }),
          buildLead({ id: 2, car: null, follow_up_on: null }),
        ],
      }),
    });
    renderDetail();
    expect(await screen.findByText("2019 BMW 320d")).toBeInTheDocument();
    expect(screen.getByText("Follow up 22 Dec 2026 · Wants black")).toHaveClass("text-over");
    expect(screen.getByText("No car picked yet")).toBeInTheDocument();
    expect(screen.getByText("No follow-up")).toHaveClass("text-muted");
  });

  it("opens a lead for editing and a blank lead for adding", async () => {
    mockApi({
      "GET /customers/1": buildCustomer({ leads: [buildLead()] }),
      "GET /customers": page([buildCustomer()]),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByText("2019 BMW 320d"));
    expect(screen.getByRole("dialog", { name: "Edit lead" })).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Add lead" }));
    expect(screen.getByRole("dialog", { name: "Add lead" })).toBeInTheDocument();
  });

  it("lists purchases with status, date and price and opens the car's sale", async () => {
    mockApi({
      "GET /customers/1": buildCustomer({
        purchases: [
          buildSoldPurchase({ car: "2020 Audi A4" }),
          buildPurchase({ sale_id: 2, car_id: 2, car: "2018 VW Golf", status: "cancelled" }),
          buildPurchase({ sale_id: 3, car_id: 3, car: "2017 Opel Astra", reserved_on: null }),
        ],
      }),
    });
    const { user } = renderDetail();
    const sold = (await screen.findByText("2020 Audi A4")).closest("tr")!;
    expect(within(sold).getByText("21 Dec 2026")).toBeInTheDocument();
    expect(within(sold).getByText("€25,000.00")).toBeInTheDocument();
    expect(within(sold).getByText("Sold")).toHaveClass("selling");
    const cancelled = screen.getByText("2018 VW Golf").closest("tr")!;
    expect(within(cancelled).getByText("Cancelled")).toHaveClass("stuck");
    expect(within(cancelled).getByText("20 Dec 2026")).toBeInTheDocument();
    const undated = screen.getByText("2017 Opel Astra").closest("tr")!;
    expect(within(undated).getAllByText("—")).toHaveLength(2);
    await user.click(within(sold).getByText("Sold"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("links a purchase to the car's sale tab", async () => {
    mockApi({ "GET /customers/1": buildCustomer({ purchases: [buildPurchase({ car_id: 7 })] }) });
    renderDetail();
    expect(await screen.findByRole("link", { name: "2019 BMW 320d" })).toHaveAttribute(
      "href",
      "/cars/7?tab=sale",
    );
  });

  it("saves edits to the customer", async () => {
    const mock = mockApi({
      "GET /customers/1": buildCustomer(),
      "PATCH /customers/1": buildCustomer({ city: "Tuzla" }),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const city = dialog().getByLabelText("City");
    await user.clear(city);
    await user.type(city, "Tuzla");
    await user.click(dialog().getByRole("button", { name: "Save customer" }));
    expect(await screen.findByText("Customer saved.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", "/customers/1")[0].body).toMatchObject({
      name: "Amra Hodzic",
      city: "Tuzla",
    });
  });

  it("deletes the customer and returns to the list", async () => {
    const mock = mockApi({
      "GET /customers/1": buildCustomer(),
      "DELETE /customers/1": reply(204),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Customer deleted.")).toBeInTheDocument();
    expect(mock.callsTo("DELETE", "/customers/1")).toHaveLength(1);
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("explains why a customer with history can't be deleted", async () => {
    mockApi({
      "GET /customers/1": buildCustomer({ purchases: [buildPurchase({ sale_price: eur(1) })] }),
      "DELETE /customers/1": apiError(409, "This customer has purchases."),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("This customer has purchases.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Amra Hodzic" })).toBeInTheDocument();
  });
});
