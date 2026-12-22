import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Car } from "../lib/types";
import { buildCar, eur, page } from "../test/builders";
import { apiError, mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Inventory, readFilters } from "./Inventory";

const CARS = "GET /cars";
const FILTERS = "GET /cars/filters";
const PAGE_SIZE = 25;
const SERVER_ERROR = 500;
const FILTER_OPTIONS = { makes: ["Audi", "BMW"], locations: ["Munich", "Sarajevo"] };

function renderInventory(
  cars: Car[] = [buildCar()],
  { route = "/inventory", total = cars.length } = {},
) {
  const mock = mockApi({
    [CARS]: { ...page(cars), total },
    [FILTERS]: FILTER_OPTIONS,
  });
  const view = renderWithApp(<Inventory />, { route, path: "/inventory" });
  const lastQuery = () => mock.callsTo("GET", "/cars").at(-1)!.query;
  const waitForQuery = (check: (q: URLSearchParams) => void) => waitFor(() => check(lastQuery()));
  return { ...view, mock, lastQuery, waitForQuery };
}

const rows = () => screen.findAllByTestId("inventory-row");
const sortButton = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const header = (name: string) => sortButton(name).closest("th")!;

describe("readFilters", () => {
  it("reads every filter from the URL", () => {
    const f = readFilters(
      new URLSearchParams(
        "q=bmw&stage=paid&stage=listed&make=BMW&year_from=2015&year_to=2020&location=Munich&stuck=1&dropped=1&sort=year&order=desc&page=3",
      ),
    );
    expect(f).toEqual({
      q: "bmw",
      stage: ["paid", "listed"],
      make: "BMW",
      year_from: "2015",
      year_to: "2020",
      location: "Munich",
      stuck: true,
      dropped: true,
      sort: "year",
      order: "desc",
      page: 3,
    });
  });

  it("falls back to defaults and page 1 for a bad page", () => {
    const f = readFilters(new URLSearchParams("page=abc"));
    expect(f).toMatchObject({ q: "", stage: [], stuck: false, order: "asc", page: 1 });
    expect(readFilters(new URLSearchParams("page=-4")).page).toBe(1);
  });
});

describe("Inventory list", () => {
  it("lists the cars with their details", async () => {
    renderInventory([
      buildCar({ days_in_stage: 9, stage_limit: 7, stuck: true }),
      buildCar({
        id: 2,
        vin: null,
        year: null,
        location: null,
        status: "dropped",
        stage_limit: null,
        days_in_stage: 4,
        make: "Audi",
        model: "A4",
        asking_price: eur(1_000_000),
      }),
    ]);
    const [first, second] = await rows();
    expect(within(first).getByText("WBA12345678123456")).toBeInTheDocument();
    expect(within(first).getByText("9 / 7 · stuck")).toBeInTheDocument();
    expect(within(first).getByText("Munich")).toBeInTheDocument();
    expect(within(second).getByText("Dropped")).toBeInTheDocument();
    expect(within(second).getAllByText("—")).toHaveLength(3);
    expect(within(second).getByText("4")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Inventory" })).toBeInTheDocument();
    expect(screen.getByText("2 cars")).toBeInTheDocument();
  });

  it("asks the API for the first page with no filters", async () => {
    const { lastQuery } = renderInventory();
    await rows();
    expect(Object.fromEntries(lastQuery())).toEqual({
      order: "asc",
      page: "1",
      page_size: String(PAGE_SIZE),
    });
    expect(screen.getByText("1 car")).toBeInTheDocument();
  });

  it("says when no car matches", async () => {
    renderInventory([], { route: "/inventory?make=Audi" });
    expect(await screen.findByText("No cars match these filters.")).toBeInTheDocument();
    expect(screen.getByText("0 cars match the filters")).toBeInTheDocument();
  });

  it("shows an error with a retry", async () => {
    const mock = mockApi({
      [CARS]: apiError(SERVER_ERROR, "Cars are down"),
      [FILTERS]: FILTER_OPTIONS,
    });
    const { user } = renderWithApp(<Inventory />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Cars are down");
    expect(screen.getByText("All cars")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mock.callsTo("GET", "/cars")).toHaveLength(2));
  });

  it("opens a car when its row is clicked", async () => {
    const { user } = renderInventory();
    const [row] = await rows();
    await user.click(row);
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("opens a car from the keyboard", async () => {
    const { user } = renderInventory();
    const [row] = await rows();
    row.focus();
    await user.keyboard("{Enter}");
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });
});

describe("Inventory filters", () => {
  it("searches after the typing stops", async () => {
    const { user, waitForQuery } = renderInventory();
    await rows();
    await user.type(screen.getByLabelText("Filter by VIN, make or model"), "bmw");
    await waitForQuery((q) => expect(q.get("q")).toBe("bmw"));
    await user.clear(screen.getByLabelText("Filter by VIN, make or model"));
    await waitForQuery((q) => expect(q.get("q")).toBeNull());
  });

  it("filters by make and location from the server's options", async () => {
    const { user, waitForQuery } = renderInventory();
    await screen.findByRole("option", { name: "Audi" });
    await user.selectOptions(screen.getByLabelText("Make"), "Audi");
    await waitForQuery((q) => expect(q.get("make")).toBe("Audi"));
    await user.selectOptions(screen.getByLabelText("Location"), "Sarajevo");
    await waitForQuery((q) => expect(q.get("location")).toBe("Sarajevo"));
    await user.selectOptions(screen.getByLabelText("Make"), "Any make");
    await waitForQuery((q) => expect(q.get("make")).toBeNull());
    await user.selectOptions(screen.getByLabelText("Location"), "Any location");
    await waitForQuery((q) => expect(q.get("location")).toBeNull());
  });

  it("keeps only digits in the year range", async () => {
    const { user, waitForQuery } = renderInventory();
    await rows();
    await user.type(screen.getByPlaceholderText("2015"), "2x");
    await waitForQuery((q) => expect(q.get("year_from")).toBe("2"));
    await user.type(screen.getByPlaceholderText("2024"), "y");
    await user.type(screen.getByPlaceholderText("2024"), "3");
    await waitForQuery((q) => expect(q.get("year_to")).toBe("3"));
    expect(screen.getByPlaceholderText("2024")).toHaveValue("3");
  });

  it("toggles stuck only and show dropped", async () => {
    const { user, waitForQuery } = renderInventory();
    await rows();
    const stuck = screen.getByRole("button", { name: "Stuck only" });
    await user.click(stuck);
    await waitForQuery((q) => expect(q.get("stuck")).toBe("true"));
    expect(stuck).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Show dropped" }));
    await waitForQuery((q) => expect(q.get("status")).toBe("all"));
    await user.click(stuck);
    await user.click(screen.getByRole("button", { name: "Show dropped" }));
    await waitForQuery((q) => {
      expect(q.get("stuck")).toBeNull();
      expect(q.get("status")).toBeNull();
    });
  });

  it("toggles stages on and off", async () => {
    const { user, waitForQuery } = renderInventory();
    await rows();
    const stages = screen.getByRole("group", { name: "Stage filter" });
    await user.click(within(stages).getByRole("button", { name: "Paid" }));
    await user.click(within(stages).getByRole("button", { name: "Listed for sale" }));
    await waitForQuery((q) => expect(q.getAll("stage")).toEqual(["paid", "listed"]));
    await user.click(within(stages).getByRole("button", { name: "Paid" }));
    await waitForQuery((q) => expect(q.getAll("stage")).toEqual(["listed"]));
    expect(within(stages).getByRole("button", { name: "Listed for sale" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("restores filters from the URL and clears them all", async () => {
    const { user, waitForQuery } = renderInventory([buildCar()], {
      route: "/inventory?q=bmw&stage=paid&stuck=1&page=2",
    });
    expect(screen.getByLabelText("Filter by VIN, make or model")).toHaveValue("bmw");
    await waitForQuery((q) => expect(q.get("page")).toBe("2"));
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitForQuery((q) =>
      expect(Object.fromEntries(q)).toEqual({ order: "asc", page: "1", page_size: "25" }),
    );
    expect(screen.getByLabelText("Filter by VIN, make or model")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });
});

describe("Inventory sorting and paging", () => {
  it("sorts by a column ascending, then descending, then not at all", async () => {
    const { user, waitForQuery } = renderInventory();
    await rows();
    expect(header("Year")).toHaveAttribute("aria-sort", "none");
    await user.click(sortButton("Year"));
    await waitForQuery((q) => expect([q.get("sort"), q.get("order")]).toEqual(["year", "asc"]));
    expect(header("Year")).toHaveAttribute("aria-sort", "ascending");
    expect(sortButton("Year")).toHaveTextContent("Year↑");
    await user.click(sortButton("Year"));
    await waitForQuery((q) => expect(q.get("order")).toBe("desc"));
    expect(header("Year")).toHaveAttribute("aria-sort", "descending");
    expect(sortButton("Year")).toHaveTextContent("Year↓");
    await user.click(sortButton("Year"));
    await waitForQuery((q) => expect(q.get("sort")).toBeNull());
    expect(header("Year")).toHaveAttribute("aria-sort", "none");
  });

  it("aligns money columns to the right", async () => {
    renderInventory();
    await rows();
    expect(header("Landed cost")).toHaveClass("text-right");
    expect(header("Make and model")).not.toHaveClass("text-right");
  });

  it("pages through the results", async () => {
    const { user, waitForQuery } = renderInventory([buildCar()], { total: 3 * PAGE_SIZE });
    await rows();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitForQuery((q) => expect(q.get("page")).toBe("2"));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 3 of 3")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await waitForQuery((q) => expect(q.get("page")).toBe("2"));
  });

  it("goes back to the first page when a filter changes", async () => {
    const { user, waitForQuery } = renderInventory([buildCar()], {
      route: "/inventory?page=2",
      total: 3 * PAGE_SIZE,
    });
    await rows();
    await user.click(screen.getByRole("button", { name: "Stuck only" }));
    await waitForQuery((q) => expect(q.get("page")).toBe("1"));
  });
});
