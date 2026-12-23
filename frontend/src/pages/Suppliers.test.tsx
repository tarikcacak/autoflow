import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CHANGED_BY_MARKO, CHANGED_BY_MARKO_LINE, buildSupplier, page } from "../test/builders";
import { buildSupplierCar } from "../test/builders-records";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { SupplierDetail, Suppliers } from "./Suppliers";

const LIST_ROUTE = { route: "/suppliers", path: "/suppliers" };
const DETAIL_ROUTE = { route: "/suppliers/1", path: "/suppliers/:id" };
const NEW_ID = 4;

const renderList = () => renderWithApp(<Suppliers />, LIST_ROUTE);
const renderDetail = () => renderWithApp(<SupplierDetail />, DETAIL_ROUTE);
const dialog = () => within(screen.getByRole("dialog"));

describe("Suppliers list", () => {
  it("lists suppliers with their kind, contact details and car count", async () => {
    mockApi({
      "GET /suppliers": page([
        buildSupplier({ phone: "+49 30 1234" }),
        buildSupplier({
          id: 2,
          name: "Copart",
          kind: "auction",
          country: null,
          contact_name: null,
          car_count: undefined,
        }),
        buildSupplier({ id: 3, name: "Mujo", kind: "barter" }),
      ]),
    });
    renderList();
    const dealer = (await screen.findByText("Auto Haus")).closest("tr")!;
    expect(within(dealer).getByText("Dealer")).toBeInTheDocument();
    expect(within(dealer).getByText("+49 30 1234")).toBeInTheDocument();
    const auction = screen.getByText("Copart").closest("tr")!;
    expect(within(auction).getByText("Auction")).toBeInTheDocument();
    expect(within(auction).getAllByText("—")).toHaveLength(3);
    expect(within(auction).getByText("0")).toBeInTheDocument();
    expect(screen.getByText("barter")).toBeInTheDocument();
  });

  it("opens a supplier when its row is clicked", async () => {
    mockApi({ "GET /suppliers": page([buildSupplier()]) });
    const { user } = renderList();
    await user.click(await screen.findByText("Auto Haus"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("adds a dealer by default and opens it", async () => {
    const mock = mockApi({
      "GET /suppliers": page([]),
      "POST /suppliers": reply(201, buildSupplier({ id: NEW_ID, name: "Mobile.de" })),
    });
    const { user } = renderList();
    expect(await screen.findByText("No suppliers yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add supplier" }));
    expect(dialog().getByLabelText("Kind")).toHaveValue("dealer");
    await user.type(dialog().getByLabelText("Name"), "Mobile.de");
    await user.click(dialog().getByRole("button", { name: "Add supplier" }));
    expect(await screen.findByText("Supplier added.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/suppliers")[0].body).toMatchObject({
      name: "Mobile.de",
      kind: "dealer",
      country: null,
    });
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("asks for a name before adding", async () => {
    const mock = mockApi({ "GET /suppliers": page([]) });
    const { user } = renderList();
    await user.click(screen.getByRole("button", { name: "Add supplier" }));
    await user.click(dialog().getByRole("button", { name: "Add supplier" }));
    expect(dialog().getByText("Enter the name.")).toBeInTheDocument();
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("POST", "/suppliers")).toHaveLength(0);
  });
});

describe("Supplier detail", () => {
  it("shows the supplier's kind, country and contact details", async () => {
    mockApi({
      "GET /suppliers/1": buildSupplier({ notes: "Pays fast", email: "klaus@haus.de", cars: [] }),
    });
    renderDetail();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Auto Haus" })).toBeInTheDocument();
    expect(screen.getByText("Dealer · Germany")).toBeInTheDocument();
    expect(screen.getByText("Klaus")).toBeInTheDocument();
    expect(screen.getByText("klaus@haus.de")).toBeInTheDocument();
    expect(screen.getByText("Pays fast")).toBeInTheDocument();
    expect(screen.getByText("No cars from this supplier yet.")).toBeInTheDocument();
  });

  it("shows who added and last changed the supplier", async () => {
    mockApi({ "GET /suppliers/1": buildSupplier(CHANGED_BY_MARKO) });
    renderDetail();
    expect(await screen.findByText(CHANGED_BY_MARKO_LINE)).toBeInTheDocument();
  });

  it("shows dashes for missing contact details and no country", async () => {
    mockApi({
      "GET /suppliers/1": buildSupplier({ kind: "private", country: null, contact_name: null }),
    });
    renderDetail();
    expect(await screen.findByText("Private seller")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(4);
  });

  it("shows the API error when the supplier can't be loaded", async () => {
    mockApi({ "GET /suppliers/1": apiError(404, "Supplier not found.") });
    renderDetail();
    expect(await screen.findByRole("alert")).toHaveTextContent("Supplier not found.");
  });

  it("lists the supplier's cars with their stage and opens one", async () => {
    mockApi({
      "GET /suppliers/1": buildSupplier({
        cars: [
          buildSupplierCar({ stage: "inspection" }),
          buildSupplierCar({ id: 2, make: "Audi", model: "A6", vin: null, status: "dropped" }),
        ],
      }),
    });
    const { user } = renderDetail();
    const active = (await screen.findByRole("link", { name: "BMW 320d" })).closest("tr")!;
    expect(within(active).getByText("Inspection")).toBeInTheDocument();
    expect(within(active).getByText("WBA12345678123456")).toBeInTheDocument();
    const dropped = screen.getByRole("link", { name: "Audi A6" }).closest("tr")!;
    expect(within(dropped).getByText("Dropped")).toBeInTheDocument();
    expect(within(dropped).getByText("—")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Cars/ })).toHaveTextContent("Cars 2");
    await user.click(within(active).getByText("Inspection"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("saves edits to the supplier", async () => {
    const mock = mockApi({
      "GET /suppliers/1": buildSupplier(),
      "PATCH /suppliers/1": buildSupplier({ country: "Austria" }),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const country = dialog().getByLabelText("Country");
    await user.clear(country);
    await user.type(country, "Austria");
    await user.click(dialog().getByRole("button", { name: "Save supplier" }));
    expect(await screen.findByText("Supplier saved.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", "/suppliers/1")[0].body).toMatchObject({
      name: "Auto Haus",
      kind: "dealer",
      country: "Austria",
    });
  });

  it("deletes the supplier and returns to the list", async () => {
    const mock = mockApi({
      "GET /suppliers/1": buildSupplier(),
      "DELETE /suppliers/1": reply(204),
    });
    const { user } = renderDetail();
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Supplier deleted.")).toBeInTheDocument();
    expect(mock.callsTo("DELETE", "/suppliers/1")).toHaveLength(1);
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });
});
