import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Shipment } from "../lib/types";
import { CHANGED_BY_MARKO, CHANGED_BY_MARKO_LINE, buildShipment, page } from "../test/builders";
import { buildCandidate, buildShipmentCar } from "../test/builders-records";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { ShipmentDetail, Shipments } from "./Shipments";

const LIST_ROUTE = { route: "/shipments", path: "/shipments" };
const DETAIL_ROUTE = { route: "/shipments/1", path: "/shipments/:id" };
const NEW_ID = 3;
const CAR_ID = 7;

const renderList = () => renderWithApp(<Shipments />, LIST_ROUTE);
const dialog = () => within(screen.getByRole("dialog"));
const rowOf = (text: string) => screen.getByText(text).closest("tr")!;
const carsHeading = () => within(screen.getByRole("heading", { name: /^Cars/ }));

const renderDetail = (over: Partial<Shipment> = {}, routes: Record<string, unknown> = {}) => {
  const mock = mockApi({ "GET /shipments/1": buildShipment(over), ...routes });
  return { mock, ...renderWithApp(<ShipmentDetail />, DETAIL_ROUTE) };
};

const buildLoadedShipment = (over: Partial<Shipment> = {}) =>
  buildShipment({
    car_count: 1,
    cars: [buildShipmentCar({ id: CAR_ID })],
    ...over,
  });

describe("Shipments list", () => {
  it("lists shipments with mode, carrier, stage, car count and dates", async () => {
    mockApi({
      "GET /shipments": page([
        buildShipment({ departed_on: "2026-12-01", expected_arrival_on: "2026-12-10" }),
        buildShipment({
          id: 2,
          reference: "SH-002",
          mode: "container",
          carrier: null,
          stage: "arrived",
          arrived_on: "2026-12-15",
          car_count: 4,
        }),
        buildShipment({ id: 3, reference: "SH-003" }),
      ]),
    });
    renderList();
    await screen.findByText("SH-001");
    const truck = rowOf("SH-001");
    expect(within(truck).getByText("Truck")).toBeInTheDocument();
    expect(within(truck).getByText("Fast Freight")).toBeInTheDocument();
    expect(within(truck).getByText("Awaiting pickup")).toBeInTheDocument();
    expect(within(truck).getByText("1 Dec 2026")).toBeInTheDocument();
    expect(within(truck).getByText("10 Dec 2026")).toBeInTheDocument();
    const container = rowOf("SH-002");
    expect(within(container).getByText("Container")).toBeInTheDocument();
    expect(within(container).getByText("Arrived 15 Dec 2026")).toBeInTheDocument();
    expect(within(container).getByText("4")).toBeInTheDocument();
    expect(within(rowOf("SH-003")).getAllByText("—")).toHaveLength(2);
  });

  it("filters by stage", async () => {
    const mock = mockApi({ "GET /shipments": page([]) });
    const { user } = renderList();
    expect(await screen.findByText("No shipments yet.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Stage"), "In transit");
    await waitFor(() =>
      expect(mock.callsTo("GET", "/shipments").at(-1)!.query.get("stage")).toBe("in_transit"),
    );
  });

  it("opens a shipment when its row is clicked", async () => {
    mockApi({ "GET /shipments": page([buildShipment()]) });
    const { user } = renderList();
    await user.click(await screen.findByText("SH-001"));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("adds a truck to Sarajevo by default and opens it", async () => {
    const mock = mockApi({
      "GET /shipments": page([]),
      "POST /shipments": reply(201, buildShipment({ id: NEW_ID, reference: "TR-0152" })),
    });
    const { user } = renderList();
    await user.click(screen.getByRole("button", { name: "Add shipment" }));
    expect(dialog().getByLabelText("Mode")).toHaveValue("truck");
    expect(dialog().getByLabelText("Destination")).toHaveValue("Sarajevo, BA");
    await user.type(dialog().getByLabelText("Reference"), "TR-0152");
    await user.click(dialog().getByRole("button", { name: "Add shipment" }));
    expect(await screen.findByText("Shipment TR-0152 added.")).toBeInTheDocument();
    expect(mock.callsTo("POST", "/shipments")[0].body).toMatchObject({
      reference: "TR-0152",
      mode: "truck",
      destination: "Sarajevo, BA",
      carrier: null,
    });
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("closes the add form on cancel", async () => {
    mockApi({ "GET /shipments": page([]) });
    const { user } = renderList();
    await user.click(screen.getByRole("button", { name: "Add shipment" }));
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Shipment detail", () => {
  it("shows the shipment's details", async () => {
    renderDetail({
      tracking_number: "TRK-9",
      departed_on: "2026-12-01",
      expected_arrival_on: "2026-12-10",
      notes: "Fragile",
      cars: [],
    });
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Shipment SH-001" })).toBeInTheDocument();
    expect(screen.getByText("Truck · Fast Freight", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("TRK-9")).toBeInTheDocument();
    expect(screen.getByText("Munich → Sarajevo")).toBeInTheDocument();
    expect(screen.getByText("1 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("10 Dec 2026")).toBeInTheDocument();
    expect(screen.getByText("Fragile")).toBeInTheDocument();
    expect(
      screen.getByText("While the shipment has not arrived, its cars move only with it."),
    ).toBeInTheDocument();
    expect(screen.getByText("No cars in this shipment yet.")).toBeInTheDocument();
  });

  it("shows who added and last changed the shipment", async () => {
    renderDetail(CHANGED_BY_MARKO);
    expect(await screen.findByText(CHANGED_BY_MARKO_LINE)).toBeInTheDocument();
  });

  it("shows placeholders for an unknown route and missing details", async () => {
    renderDetail({ mode: "container", carrier: null, origin: null, destination: null });
    expect(await screen.findByText("? → ?")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(5);
    expect(screen.getByText("Container")).toBeInTheDocument();
  });

  it("shows the API error when the shipment can't be loaded", async () => {
    mockApi({ "GET /shipments/1": apiError(404, "Shipment not found.") });
    renderWithApp(<ShipmentDetail />, DETAIL_ROUTE);
    expect(await screen.findByRole("alert")).toHaveTextContent("Shipment not found.");
  });

  it("moves a waiting shipment to in transit with its cars", async () => {
    const moved = buildLoadedShipment({
      stage: "in_transit",
      stage_label: "In transit",
      car_count: 2,
    });
    const { mock, user } = renderDetail({}, { "POST /shipments/1/move": moved });
    expect(await screen.findByRole("button", { name: "Mark in transit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Back to/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mark in transit" }));
    expect(
      await screen.findByText("Shipment SH-001 is now In transit. 2 cars moved with it."),
    ).toBeInTheDocument();
    expect(mock.callsTo("POST", "/shipments/1/move")[0].body).toEqual({ to_stage: "in_transit" });
  });

  it("moves an in-transit shipment back, naming a single car", async () => {
    const moved = buildLoadedShipment();
    const { mock, user } = renderDetail(
      { stage: "in_transit", stage_label: "In transit" },
      { "POST /shipments/1/move": moved },
    );
    expect(await screen.findByRole("button", { name: "Mark arrived" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Awaiting pickup" }));
    expect(
      await screen.findByText("Shipment SH-001 is now Awaiting pickup. 1 car moved with it."),
    ).toBeInTheDocument();
    expect(mock.callsTo("POST", "/shipments/1/move")[0].body).toEqual({
      to_stage: "awaiting_pickup",
    });
  });

  it("lets an arrived shipment only go back and no longer take cars", async () => {
    renderDetail({
      stage: "arrived",
      stage_label: "Arrived",
      open: false,
      arrived_on: "2026-12-15",
    });
    expect(await screen.findByRole("button", { name: "Back to In transit" })).toBeInTheDocument();
    expect(screen.queryByTestId("shipment-next")).not.toBeInTheDocument();
    expect(carsHeading().queryByRole("button", { name: "Add car" })).not.toBeInTheDocument();
    expect(
      screen.getByText("The shipment has arrived. Its cars now move on their own."),
    ).toBeInTheDocument();
  });

  it("deletes an empty shipment and returns to the list", async () => {
    const { mock, user } = renderDetail({}, { "DELETE /shipments/1": reply(204) });
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Shipment deleted.")).toBeInTheDocument();
    expect(mock.callsTo("DELETE", "/shipments/1")).toHaveLength(1);
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("lists its cars and removes one without deleting the shipment", async () => {
    mockApi({
      "GET /shipments/1": buildLoadedShipment({
        car_count: 2,
        cars: [buildShipmentCar({ id: CAR_ID }), buildShipmentCar({ id: 8, vin: null })],
      }),
      [`DELETE /shipments/1/cars/${CAR_ID}`]: reply(204),
    });
    const { user } = renderWithApp(<ShipmentDetail />, DETAIL_ROUTE);
    const table = within(await screen.findByTestId("shipment-cars"));
    expect(table.getAllByRole("link", { name: "BMW 320d" })[0]).toHaveAttribute(
      "href",
      `/cars/${CAR_ID}`,
    );
    expect(table.getByText("—")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await user.click(table.getAllByRole("button", { name: "Remove" })[0]);
    expect(
      await screen.findByText("Car removed from the shipment. Its stage did not change."),
    ).toBeInTheDocument();
  });

  it("saves edits to the shipment", async () => {
    const { mock, user } = renderDetail({}, { "PATCH /shipments/1": buildShipment() });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.type(dialog().getByLabelText("Tracking number"), "TRK-1");
    await user.click(dialog().getByRole("button", { name: "Save shipment" }));
    expect(await screen.findByText("Shipment saved.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", "/shipments/1")[0].body).toMatchObject({
      reference: "SH-001",
      tracking_number: "TRK-1",
    });
  });

  it("adds a waiting car to the shipment", async () => {
    const candidate = buildCandidate();
    const { mock, user } = renderDetail(
      {},
      {
        "GET /shipments/1/candidates": [
          candidate,
          buildCandidate({ id: 10, vin: null, location: null, make: "VW", model: "Golf" }),
        ],
        [`POST /shipments/1/cars/${candidate.id}`]: reply(201),
      },
    );
    await screen.findByRole("heading", { name: /^Cars/ });
    await user.click(carsHeading().getByRole("button", { name: "Add car" }));
    const add = within(screen.getByRole("dialog", { name: "Add cars to SH-001" }));
    expect(
      add.getByText(
        "Only cars in Awaiting pickup that are not in another open shipment can be added.",
      ),
    ).toBeInTheDocument();
    expect(await add.findByText("WAUZZZ8K9AA654321 · Antwerp")).toBeInTheDocument();
    expect(add.getByText("No VIN")).toBeInTheDocument();
    await user.click(add.getAllByRole("button", { name: "Add" })[0]);
    expect(await screen.findByText("Car added to the shipment.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `/shipments/1/cars/${candidate.id}`)).toHaveLength(1);
  });

  it("says when no cars are waiting and closes the add dialog", async () => {
    const { user } = renderDetail({}, { "GET /shipments/1/candidates": [] });
    await screen.findByRole("heading", { name: /^Cars/ });
    await user.click(carsHeading().getByRole("button", { name: "Add car" }));
    expect(await screen.findByText("No cars are waiting in Awaiting pickup.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
