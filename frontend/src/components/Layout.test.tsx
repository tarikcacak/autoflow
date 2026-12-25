import { screen, within } from "@testing-library/react";
import { Route, Routes, useParams } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchResults } from "../lib/types";
import { buildCar, buildDashboard, buildSettings, buildSupplier, page } from "../test/builders";
import { TEST_ME, mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Layout, PageHeader } from "./Layout";

const SEARCH_LABEL = "Search cars, shipments, people";
const STUCK_TOTAL = 3;
const FOUND_CAR = buildCar({ id: 5, model: "X5" });
const SEARCH_RESULTS: SearchResults = {
  cars: [FOUND_CAR],
  shipments: [],
  customers: [],
  suppliers: [],
  leads: [],
};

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

function setup({ stuck = 0 } = {}) {
  const mock = mockApi({
    "GET /dashboard": buildDashboard({ stuck_total: stuck }),
    "GET /search": SEARCH_RESULTS,
    "GET /suppliers": page([buildSupplier()]),
    "GET /settings": buildSettings(),
  });
  return { ...renderWithApp(<AppShell />), mock };
}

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

  it("keeps the language picker and the user menu side by side", async () => {
    setup();
    const menu = screen.getByRole("button", { name: "Your account" });
    expect(await within(menu).findByText(TEST_ME.initials)).toBeInTheDocument();
    const picker = screen.getByTestId("language-picker").parentElement;
    expect(menu.previousElementSibling).toBe(picker);
  });

  it("has the copilot between the user menu and Add car", () => {
    setup();
    const copilot = screen.getByRole("button", { name: "Copilot" });
    const menu = screen.getByRole("button", { name: "Your account" });
    expect(copilot.previousElementSibling).toBe(menu);
    expect(copilot.parentElement!.nextElementSibling).toBe(
      screen.getByRole("button", { name: "Add car" }),
    );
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

  it("finds a record from the page header and opens it", async () => {
    const { user, mock } = setup();
    await user.type(screen.getByRole("combobox", { name: SEARCH_LABEL }), "x5");
    expect(await screen.findByRole("option", { name: /X5/ })).toBeInTheDocument();
    expect(mock.callsTo("GET", "/search")[0].query.get("q")).toBe("x5");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: `Car page ${FOUND_CAR.id}` })).toBeVisible();
    expect(screen.getByRole("combobox", { name: SEARCH_LABEL })).toHaveValue("");
  });
});
