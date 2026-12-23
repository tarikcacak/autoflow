import { act, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "../i18n";
import type { SearchResults } from "../lib/types";
import { buildCar, buildCustomer, buildLead, buildShipment, buildSupplier } from "../test/builders";
import { apiError, mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { GlobalSearch } from "./GlobalSearch";

const SEARCH_DELAY_MS = 250;
const ANSWER_TIME_MS = 50;
const SEARCH_LABEL = "Search cars, shipments, people";
const SEARCH_ROUTE = "GET /search";
const SERVER_ERROR = 500;
const LONGEST_SEARCH = 200;
const TERM = "am";

const buildResults = (over: Partial<SearchResults> = {}): SearchResults => ({
  cars: [],
  shipments: [],
  customers: [],
  suppliers: [],
  leads: [],
  ...over,
});

const ALL_TYPES = buildResults({
  cars: [buildCar({ id: 11 }), buildCar({ id: 12, vin: null, status: "dropped" })],
  shipments: [buildShipment({ id: 21 })],
  customers: [buildCustomer({ id: 31 })],
  suppliers: [buildSupplier({ id: 41, email: "info@autohaus.example" })],
  leads: [buildLead({ id: 51, status: "new" })],
});

const CurrentAddress = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};

function setup(answer: unknown = ALL_TYPES) {
  const mock = mockApi({ [SEARCH_ROUTE]: answer });
  renderWithApp(
    <>
      <GlobalSearch />
      <button>Elsewhere</button>
      <CurrentAddress />
    </>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return { user, searches: () => mock.callsTo("GET", "/search").map((c) => c.query.get("q")) };
}

function holdAnswers() {
  const answers = new Map<string, (results: SearchResults) => void>();
  vi.stubGlobal("fetch", async (input: string) => {
    const term = new URL(input, window.location.href).searchParams.get("q") ?? "";
    return Response.json(await new Promise((resolve) => answers.set(term, resolve)));
  });
  return answers;
}

const passTime = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const settle = async () => {
  await passTime(SEARCH_DELAY_MS);
  await passTime(ANSWER_TIME_MS);
};
const searchBox = () => screen.getByRole("combobox", { name: SEARCH_LABEL });
const list = () => screen.getByRole("listbox", { name: "Search results" });
const options = () => within(list()).getAllByRole("option");
const address = () => screen.getByTestId("address").textContent;

async function searchFor(term: string, answer?: unknown) {
  const view = setup(answer);
  await view.user.type(searchBox(), term);
  await settle();
  return view;
}

function expectHighlighted(index: number) {
  const selected = options().map((option) => option.getAttribute("aria-selected") === "true");
  expect(selected).toEqual(selected.map((_, i) => i === index));
  expect(searchBox()).toHaveAttribute("aria-activedescendant", options()[index].id);
}

describe("GlobalSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("jest", { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("searching", () => {
    it("waits for two characters, not counting spaces around them", async () => {
      const { searches } = await searchFor(" g ");
      expect(searches()).toEqual([]);
      expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });

    it("sends one request once the typing pauses", async () => {
      const { user, searches } = setup();
      await user.type(searchBox(), "golf");
      expect(searches()).toEqual([]);
      await settle();
      expect(searches()).toEqual(["golf"]);
    });

    it("doesn't take more text than the search accepts", () => {
      setup();
      expect(searchBox()).toHaveAttribute("maxlength", String(LONGEST_SEARCH));
    });

    it("hides the older results as soon as the text changes, and Enter opens none of them", async () => {
      const { user } = await searchFor(TERM);
      expect(options()).toHaveLength(6);
      await user.type(searchBox(), "r");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(screen.getByText("Loading…")).toBeInTheDocument();
      await user.keyboard("{Enter}");
      expect(address()).toBe("/");
    });

    it("ignores an older answer that arrives after a newer one", async () => {
      const { user } = setup();
      const answers = holdAnswers();
      await user.type(searchBox(), "am");
      await settle();
      await user.type(searchBox(), "ra");
      await settle();
      answers.get("amra")?.(buildResults({ customers: [buildCustomer({ name: "Newer" })] }));
      await settle();
      answers.get("am")?.(buildResults({ customers: [buildCustomer({ name: "Older" })] }));
      await settle();
      expect(screen.getByText("Newer")).toBeInTheDocument();
      expect(screen.queryByText("Older")).not.toBeInTheDocument();
    });

    it("says when nothing matches and repeats what was typed", async () => {
      const { user } = await searchFor("Zz%", buildResults());
      expect(screen.getByText("Nothing matches “Zz%”.")).toBeInTheDocument();
      expect(searchBox()).toHaveAttribute("aria-expanded", "false");
      await user.keyboard("{ArrowDown}{Enter}");
      expect(address()).toBe("/");
    });

    it("shows what went wrong and searches again", async () => {
      let isBroken = true;
      const { user, searches } = await searchFor(TERM, () =>
        isBroken ? apiError(SERVER_ERROR, "The search failed.") : ALL_TYPES,
      );
      expect(screen.getByRole("alert")).toHaveTextContent("The search failed.");
      isBroken = false;
      await user.click(screen.getByRole("button", { name: "Try again" }));
      await settle();
      expect(searches()).toEqual([TERM, TERM]);
      expect(options()).toHaveLength(6);
      expect(searchBox()).toHaveFocus();
    });
  });

  describe("results", () => {
    it("groups them by type in the set order", async () => {
      await searchFor(TERM);
      const groups = within(list()).getAllByRole("group");
      const names = ["Cars", "Shipments", "Customers", "Suppliers", "Leads"];
      expect(groups).toHaveLength(names.length);
      groups.forEach((group, i) => expect(group).toHaveAccessibleName(names[i]));
    });

    it("leaves out a type with no matches", async () => {
      await searchFor(TERM, buildResults({ leads: ALL_TYPES.leads, cars: ALL_TYPES.cars }));
      const groups = within(list()).getAllByRole("group");
      expect(groups).toHaveLength(2);
      expect(groups[0]).toHaveAccessibleName("Cars");
      expect(groups[1]).toHaveAccessibleName("Leads");
    });

    it("shows what identifies each record", async () => {
      await searchFor(TERM);
      const shown = [
        ["BMW 320d 2019", "WBA12345678123456", "Purchased"],
        ["BMW 320d 2019", "No VIN yet", "Dropped"],
        ["SH-001", "Fast Freight", "Awaiting pickup"],
        ["Amra Hodzic", "+387 61 000 000"],
        ["Auto Haus", "info@autohaus.example"],
        ["Amra Hodzic", "2019 BMW 320d", "New"],
      ];
      options().forEach((option, i) =>
        shown[i].forEach((text) => expect(option).toHaveTextContent(text)),
      );
      expect(options()[1]).not.toHaveTextContent("Purchased");
    });

    it("shows a lead without a car", async () => {
      const lead = buildLead({ car: null, status: "won" });
      await searchFor(TERM, buildResults({ leads: [lead] }));
      expect(options()[0]).toHaveTextContent(/^Amra HodzicWon$/);
    });

    it("follows the language", async () => {
      await searchFor(TERM);
      await act(() => i18n.changeLanguage("de"));
      expect(
        screen.getByRole("combobox", { name: "Autos, Sendungen, Personen suchen" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Sendungen" })).toBeInTheDocument();
    });
  });

  describe("opening a result", () => {
    it("opens the first one with Enter and empties the box", async () => {
      const { user } = await searchFor(TERM);
      expectHighlighted(0);
      await user.keyboard("{Enter}");
      expect(address()).toBe("/cars/11");
      expect(searchBox()).toHaveValue("");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    });

    it.each([
      [2, "/shipments/21"],
      [3, "/customers/31"],
      [4, "/suppliers/41"],
      [5, "/leads?lead=51"],
    ])("goes %i down through the groups and opens %s", async (steps, path) => {
      const { user } = await searchFor(TERM);
      await user.keyboard(`{ArrowDown>${steps}/}`);
      expectHighlighted(steps);
      await user.keyboard("{Enter}");
      expect(address()).toBe(path);
    });

    it("stops at both ends", async () => {
      const { user } = await searchFor(TERM);
      await user.keyboard("{ArrowUp}");
      expectHighlighted(0);
      await user.keyboard("{ArrowDown>9/}");
      expectHighlighted(5);
      await user.keyboard("{ArrowUp}");
      expectHighlighted(4);
    });

    it("starts at the first one again after the text changes", async () => {
      const { user } = await searchFor(TERM);
      await user.keyboard("{ArrowDown>3/}");
      await user.type(searchBox(), "r");
      await settle();
      expectHighlighted(0);
    });

    it("highlights and opens with the mouse", async () => {
      const { user } = await searchFor(TERM);
      await user.hover(options()[3]);
      expectHighlighted(3);
      await user.click(options()[3]);
      expect(address()).toBe("/customers/31");
    });

    it("opens nothing with the right mouse button", async () => {
      await searchFor(TERM);
      fireEvent.mouseDown(options()[0], { button: 2 });
      expect(address()).toBe("/");
    });
  });

  describe("closing", () => {
    it("closes with Escape, keeps the text and opens nothing with Enter", async () => {
      const { user } = await searchFor(TERM);
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(searchBox()).toHaveAttribute("aria-expanded", "false");
      expect(searchBox()).toHaveValue(TERM);
      await user.keyboard("{Enter}");
      expect(address()).toBe("/");
    });

    it.each(["{ArrowDown}", "{ArrowUp}"])("opens again with %s", async (key) => {
      const { user } = await searchFor(TERM);
      await user.keyboard(`{Escape}${key}`);
      expectHighlighted(0);
    });

    it("closes when the focus leaves and opens again on a click", async () => {
      const { user } = await searchFor(TERM);
      await user.click(screen.getByRole("button", { name: "Elsewhere" }));
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      await user.click(searchBox());
      expect(list()).toBeInTheDocument();
    });

    it("stays open when a group heading is clicked", async () => {
      const { user } = await searchFor(TERM);
      await user.click(screen.getByText("Shipments"));
      expect(list()).toBeInTheDocument();
      expect(searchBox()).toHaveFocus();
    });
  });
});
