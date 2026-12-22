import { fireEvent, screen, within } from "@testing-library/react";
import { Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildCar, buildDashboard, buildSettings, buildSupplier, page } from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Layout, PageHeader } from "./Layout";

const SEARCH_LABEL = "Search cars by VIN, make or model";
const STUCK_TOTAL = 3;

function CarPage() {
  const { id } = useParams();
  return <PageHeader title={`Car page ${id}`} />;
}

function HomePage() {
  return <PageHeader title="Dashboard" sub="Today" actions={<button>Export</button>} />;
}

function AppShell() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="inventory" element={<PageHeader title="Inventory" />} />
        <Route path="cars/:id" element={<CarPage />} />
      </Route>
    </Routes>
  );
}

function setup({ cars = [buildCar()], stuck = 0 } = {}) {
  const mock = mockApi({
    "GET /dashboard": buildDashboard({ stuck_total: stuck }),
    "GET /cars": page(cars),
    "GET /suppliers": page([buildSupplier()]),
    "GET /settings": buildSettings(),
  });
  return { ...renderWithApp(<AppShell />), mock };
}

const searchBox = () => screen.getByRole("combobox", { name: SEARCH_LABEL });

describe("Layout", () => {
  beforeEach(() => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("shows the main navigation and the page header", () => {
    setup();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Dashboard" })).toHaveClass("active");
    expect(within(nav).getByRole("link", { name: "Inventory" })).not.toHaveClass("active");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
  });

  it("shows the stuck count on the dashboard link and the menu button", async () => {
    setup({ stuck: STUCK_TOTAL });
    expect(await screen.findByLabelText(`${STUCK_TOTAL} stuck cars`)).toBeInTheDocument();
    expect(
      within(screen.getByRole("button", { name: "Menu" })).getByText(String(STUCK_TOTAL)),
    ).toBeInTheDocument();
  });

  it("opens the phone menu and closes it after navigating", async () => {
    const { user } = setup({ stuck: STUCK_TOTAL });
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    const navs = screen.getAllByRole("navigation", { name: "Main" });
    expect(navs).toHaveLength(2);
    await user.click(within(navs[1]).getByRole("link", { name: "Inventory" }));
    expect(await screen.findByRole("heading", { name: "Inventory" })).toBeInTheDocument();
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(1);
  });

  it("opens the add car dialog from the header", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Add car" }));
    expect(await screen.findByRole("dialog", { name: "Add car" })).toBeInTheDocument();
  });
});

describe("GlobalSearch", () => {
  it("waits for two characters before searching", async () => {
    const { user, mock } = setup();
    await user.type(searchBox(), "g");
    expect(mock.callsTo("GET", "/cars")).toHaveLength(0);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("lists matches and opens the highlighted one with Enter", async () => {
    const cars = [
      buildCar({ id: 1, make: "Volkswagen", model: "Golf", vin: null }),
      buildCar({ id: 2, make: "Volkswagen", model: "Passat", status: "dropped" }),
    ];
    const { user, mock } = setup({ cars });
    await user.type(searchBox(), "vw");
    const options = within(await screen.findByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(within(options[0]).getByText("No VIN yet")).toBeInTheDocument();
    expect(within(options[1]).getByText("Dropped")).toBeInTheDocument();
    expect(mock.callsTo("GET", "/cars")[0].query.get("q")).toBe("vw");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowUp}{ArrowUp}");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(await screen.findByText("Car page 2")).toBeInTheDocument();
    expect(searchBox()).toHaveValue("");
  });

  it("opens a match with the mouse", async () => {
    const { user } = setup({ cars: [buildCar({ id: 5, model: "X5" })] });
    await user.type(searchBox(), "x5");
    const option = within(await screen.findByRole("listbox")).getByRole("option");
    await user.hover(option);
    expect(option).toHaveAttribute("aria-selected", "true");
    await user.click(option);
    expect(await screen.findByText("Car page 5")).toBeInTheDocument();
  });

  it("says when nothing matches", async () => {
    const { user } = setup({ cars: [] });
    await user.type(searchBox(), "zz");
    expect(await screen.findByText("No cars match “zz”.")).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("closes with Escape and reopens on focus", async () => {
    const { user } = setup();
    await user.type(searchBox(), "bm");
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("heading", { name: "Dashboard" }));
    await user.click(searchBox());
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });

  it("closes when clicking outside", async () => {
    const { user } = setup();
    await user.type(searchBox(), "bm");
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
    fireEvent.mouseDown(searchBox());
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
