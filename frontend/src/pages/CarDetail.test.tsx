import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { i18n } from "../i18n";
import type { Car } from "../lib/types";
import { buildCar } from "../test/builders";
import {
  buildCarAt,
  CAR_DETAIL_PATH,
  CAR_URL,
  carDetailRoutes,
  carTabRoute,
} from "../test/builders-car";
import { apiError, mockApi, reply } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { CarDetail } from "./CarDetail";

const NOT_FOUND = 404;
const UNPROCESSABLE = 422;
const NO_CONTENT = 204;

function setup(car: Car = buildCar(), routes: Record<string, unknown> = {}) {
  const mock = mockApi({ ...carDetailRoutes(car), ...routes });
  const view = renderWithApp(<CarDetail />, { route: CAR_URL, path: CAR_DETAIL_PATH });
  return { ...view, mock };
}

const heading = () => screen.findByRole("heading", { level: 1 });

async function openMenu(user: ReturnType<typeof setup>["user"]) {
  await user.click(await screen.findByRole("button", { name: "More actions" }));
  return screen.findByRole("menu");
}

describe("CarDetail header", () => {
  it("shows the car, its VIN, stage and days in stage", async () => {
    setup();
    expect(await heading()).toHaveTextContent("BMW 320d 2019");
    expect(screen.getByTestId("car-vin")).toHaveTextContent("WBA12345678123456");
    expect(screen.getByText("2 days in stage of 7")).toBeInTheDocument();
    expect(screen.queryByText("Sample data")).not.toBeInTheDocument();
  });

  it("copies the VIN", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("button", { name: "Copy VIN" }));
    expect(await screen.findByText("VIN copied.")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe("WBA12345678123456");
  });

  it("shows a car without a VIN, stuck and from sample data", async () => {
    setup(
      buildCar({
        vin: null,
        days_in_stage: 1,
        stage_limit: null,
        stuck: true,
        over: 3,
        is_sample: true,
      }),
    );
    await heading();
    expect(screen.getByText("No VIN yet")).toBeInTheDocument();
    expect(screen.getByText("1 day in stage")).toBeInTheDocument();
    expect(screen.getByText("+3 d over")).toBeInTheDocument();
    expect(screen.getByText("Sample data")).toBeInTheDocument();
  });

  it("shows an error with a retry when the car can't be loaded", async () => {
    setup(buildCar(), { [`GET ${CAR_URL}`]: apiError(NOT_FOUND, "Car not found.") });
    expect(await screen.findByText("Car not found.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Car");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("switches tabs", async () => {
    const { user } = setup(buildCar(), { [`GET ${CAR_URL}/timeline`]: [] });
    await heading();
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "Timeline" }));
    expect(screen.getByRole("tab", { name: "Timeline" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByTestId("timeline")).toBeInTheDocument();
  });
});

describe("CarDetail actions", () => {
  it("moves the car to the next stage", async () => {
    const car = buildCarAt("purchased", { next: "paid" });
    const { user, mock } = setup(car, { [`POST ${CAR_URL}/move`]: buildCarAt("paid") });
    await user.click(await screen.findByRole("button", { name: "Move to Paid" }));
    expect(await screen.findByText("BMW 320d moved to Paid.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/move`)[0].body).toEqual({ to_stage: "paid" });
  });

  it("shows a car locked in a shipment without moves", async () => {
    setup(buildCarAt("in_transit", { next: "arrived", locked_by: "SH-001" }));
    expect(
      await screen.findByText("In shipment SH-001. It moves with the shipment."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("primary-move")).not.toBeInTheDocument();
  });

  it("moves the car back from the menu", async () => {
    const car = buildCarAt("paid", { back: "purchased" });
    const { user, mock } = setup(car, { [`POST ${CAR_URL}/move`]: buildCarAt("purchased") });
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Move back to Purchased" }));
    await waitFor(() =>
      expect(mock.callsTo("POST", `${CAR_URL}/move`)[0].body).toEqual({ to_stage: "purchased" }),
    );
  });

  it("disables the moves that aren't allowed", async () => {
    const { user } = setup(buildCarAt("purchased", { drop: false }));
    const menu = await openMenu(user);
    const item = (name: string) => within(menu).getByRole("menuitem", { name });
    expect(item("Move back")).toHaveAttribute("aria-disabled", "true");
    expect(item("Cancel reservation")).toHaveAttribute("aria-disabled", "true");
    expect(item("Drop car")).toHaveAttribute("aria-disabled", "true");
    expect(item("Delete car")).toHaveAttribute("aria-disabled", "true");
  });

  it("opens the cancel dialog for a sold car", async () => {
    const { user } = setup(buildCarAt("sold", { cancel: true }));
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Cancel sale" }));
    expect(await screen.findByRole("dialog", { name: "Cancel sale" })).toBeInTheDocument();
  });

  it("opens the drop dialog", async () => {
    const { user } = setup(buildCarAt("sourcing", { drop: true }));
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Drop car" }));
    expect(await screen.findByRole("dialog", { name: "Drop BMW 320d" })).toBeInTheDocument();
  });

  it("restores a dropped car", async () => {
    const dropped = buildCarAt(
      "sourcing",
      { restore: true, drop: false },
      { status: "dropped", dropped_reason: "Rust" },
    );
    const { user, mock } = setup(dropped, {
      [`POST ${CAR_URL}/restore`]: buildCarAt("sourcing"),
    });
    expect(await screen.findByText("Dropped: Rust")).toBeInTheDocument();
    expect(screen.getByText("Dropped", { selector: ".badge" })).toBeInTheDocument();
    expect(screen.queryByText(/in stage/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Restore to Sourcing" }));
    expect(await screen.findByText("Car restored to Sourcing.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/restore`)).toHaveLength(1);
  });

  it("restores a dropped car from the menu", async () => {
    const dropped = buildCarAt("sourcing", { restore: true }, { status: "dropped" });
    const { user, mock } = setup(dropped, {
      [`POST ${CAR_URL}/restore`]: buildCarAt("sourcing"),
    });
    const menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Restore to Sourcing" }));
    await waitFor(() => expect(mock.callsTo("POST", `${CAR_URL}/restore`)).toHaveLength(1));
  });

  it("deletes a car in Sourcing after confirming", async () => {
    const { user, mock } = setup(buildCarAt("sourcing"), {
      [`DELETE ${CAR_URL}`]: reply(NO_CONTENT),
    });
    let menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Delete car" }));
    await screen.findByRole("dialog", { name: "Delete this car?" });
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("DELETE", CAR_URL)).toHaveLength(0);

    menu = await openMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Delete car" }));
    const confirm = await screen.findByRole("dialog", { name: "Delete this car?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete car" }));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
    expect(screen.getByText("Car deleted.")).toBeInTheDocument();
    expect(mock.callsTo("DELETE", CAR_URL)).toHaveLength(1);
  });
});

describe("CarDetail overview", () => {
  it("fills in the details and links", async () => {
    setup(
      buildCar({
        shipments: [{ id: 4, reference: "SH-004", stage: "in_transit" }],
      }),
    );
    expect(await screen.findByLabelText("VIN")).toHaveValue("WBA12345678123456");
    expect(screen.getByLabelText("Make")).toHaveValue("BMW");
    expect(screen.getByLabelText("Year")).toHaveValue("2019");
    expect(screen.getByLabelText("Mileage (km)")).toHaveValue("85000");
    expect(screen.getByLabelText("Fuel")).toHaveValue("diesel");
    expect(screen.getByLabelText("Asking price")).toHaveValue("25000.00");
    expect(screen.getByRole("option", { name: "LPG" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Auto Haus" })).toHaveAttribute("href", "/suppliers/1");
    expect(screen.getByRole("link", { name: /SH-004/ })).toHaveAttribute("href", "/shipments/4");
    expect(screen.getByText("€18,000.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("saves the edited details", async () => {
    const { user, mock } = setup(buildCar(), { [`PATCH ${CAR_URL}`]: buildCar() });
    await screen.findByRole("option", { name: "Auto Haus" });
    await user.clear(screen.getByLabelText("Model"));
    await user.type(screen.getByLabelText("Model"), "330i");
    await user.type(screen.getByLabelText("Location"), " Sarajevo");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Changes saved.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", CAR_URL)[0].body).toEqual({
      vin: "WBA12345678123456",
      make: "BMW",
      model: "330i",
      year: 2019,
      mileage_km: 85000,
      fuel: "diesel",
      color: "black",
      location: "Munich Sarajevo",
      supplier_id: 1,
      asking_price: { cents: 2_500_000, currency: "EUR", rate: null },
      notes: null,
    });
  });

  it("saves empty fields as nulls for a car with few details", async () => {
    const bare = buildCar({
      vin: null,
      year: null,
      mileage_km: null,
      fuel: null,
      color: null,
      location: null,
      supplier_id: null,
      supplier_name: null,
      asking_price: null,
      shipments: [],
    });
    const { user, mock } = setup(bare, { [`PATCH ${CAR_URL}`]: bare });
    expect(await screen.findByLabelText("Year")).toHaveValue("");
    expect(screen.getByText("Links").parentElement).toHaveTextContent("Supplier—Shipment—");
    await user.type(screen.getByLabelText("Notes"), "Needs tyres");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(mock.callsTo("PATCH", CAR_URL)).toHaveLength(1));
    expect(mock.callsTo("PATCH", CAR_URL)[0].body).toEqual({
      vin: null,
      make: "BMW",
      model: "320d",
      year: null,
      mileage_km: null,
      fuel: null,
      color: null,
      location: null,
      supplier_id: null,
      asking_price: null,
      notes: "Needs tyres",
    });
  });

  it("checks the fields before saving", async () => {
    const { user, mock } = setup();
    await user.clear(await screen.findByLabelText("Make"));
    await user.type(screen.getByLabelText("Mileage (km)"), "km");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the make.")).toBeInTheDocument();
    expect(screen.getByText("Enter whole kilometres.")).toBeInTheDocument();
    expect(mock.callsTo("PATCH", CAR_URL)).toHaveLength(0);
  });

  it("undoes unsaved changes", async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText("Color"), "ish");
    expect(screen.getByLabelText("Color")).toHaveValue("blackish");
    await user.click(screen.getByRole("button", { name: "Undo changes" }));
    expect(screen.getByLabelText("Color")).toHaveValue("black");
  });

  it("shows the server's errors next to the fields and in the form", async () => {
    let attempt = 0;
    const { user } = setup(buildCar(), {
      [`PATCH ${CAR_URL}`]: () => {
        attempt += 1;
        return attempt === 1
          ? apiError(UNPROCESSABLE, "Invalid", { asking_price: "The price is too high." })
          : apiError(UNPROCESSABLE, "Another car has this VIN.");
      },
    });
    await user.type(await screen.findByLabelText("Color"), "ish");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("The price is too high.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Another car has this VIN.")).toBeInTheDocument();
  });

  it("keeps unsaved edits when the language changes and restyles a typed amount", async () => {
    const { user } = setup();
    const location = await screen.findByLabelText("Location");
    const asking = screen.getByLabelText("Asking price");
    await user.clear(location);
    await user.type(location, "Mostar yard");
    await user.clear(asking);
    await user.type(asking, "26000.5");
    await act(() => i18n.changeLanguage("de"));
    expect(location).toHaveValue("Mostar yard");
    expect(asking).toHaveValue("26000,50");
    expect(screen.getByRole("button", { name: "Änderungen speichern" })).toBeEnabled();
  });

  it("shows an untouched asking price in the new language's style", async () => {
    setup();
    const asking = await screen.findByLabelText("Asking price");
    await act(() => i18n.changeLanguage("de"));
    await waitFor(() => expect(asking).toHaveValue("25000,00"));
  });

  it("clears a server error when the language changes", async () => {
    const { user } = setup(buildCar(), {
      [`PATCH ${CAR_URL}`]: () => apiError(UNPROCESSABLE, "Another car has this VIN."),
    });
    await user.type(await screen.findByLabelText("Color"), "ish");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Another car has this VIN.")).toBeInTheDocument();
    await act(() => i18n.changeLanguage("de"));
    expect(screen.queryByText("Another car has this VIN.")).not.toBeInTheDocument();
  });

  it("keeps a car's asking price currency", async () => {
    setup(buildCar({ asking_price: { cents: 3_000_000, currency: "BAM" } }));
    expect(await screen.findByLabelText("Currency")).toHaveValue("BAM");
    expect(screen.getByLabelText("Asking price")).toHaveValue("30000.00");
  });
});

describe("CarDetail deep links", () => {
  it("opens the tab named in the address", async () => {
    mockApi({ ...carDetailRoutes(), [`GET ${CAR_URL}/timeline`]: [] });
    renderWithApp(<CarDetail />, carTabRoute("timeline"));
    expect(await screen.findByTestId("timeline")).toHaveTextContent("0 events");
  });
});
