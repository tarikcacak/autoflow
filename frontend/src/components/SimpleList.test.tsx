import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Supplier } from "../lib/types";
import { buildSupplier, page } from "../test/builders";
import { apiError, mockApi, type MockCall } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { SimpleList, type Column } from "./SimpleList";

const PATH = "/suppliers";
const PAGE_SIZE = 25;
const SERVER_ERROR = 500;
const SEARCH_LABEL = "Name or country";

const COLUMNS: Column<Supplier>[] = [
  { key: "name", label: "Name", render: (s) => s.name, sort: "name" },
  { key: "country", label: "Country", render: (s) => s.country, phoneHidden: true },
  { key: "cars", label: "Cars", render: (s) => s.car_count, num: true },
];

type ListProps = { href?: (s: Supplier) => string; defaultSort?: string };

function renderList({ href, defaultSort }: ListProps = {}) {
  return renderWithApp(
    <SimpleList<Supplier>
      path={PATH}
      columns={COLUMNS}
      href={href}
      searchLabel={SEARCH_LABEL}
      extraParams={{ kind: "dealer" }}
      empty="No suppliers yet."
      defaultSort={defaultSort}
      toolbar={<button>Add supplier</button>}
    />,
    { route: PATH, path: PATH },
  );
}

const lastCall = (calls: MockCall[]) => calls[calls.length - 1];

describe("SimpleList", () => {
  it("lists rows from the endpoint with the extra params", async () => {
    const mock = mockApi({ [`GET ${PATH}`]: page([buildSupplier({ name: "Auto Haus" })]) });
    renderList();
    expect(await screen.findByText("Auto Haus")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add supplier" })).toBeInTheDocument();
    const query = mock.callsTo("GET", PATH)[0].query;
    expect(query.get("kind")).toBe("dealer");
    expect(query.get("page_size")).toBe(String(PAGE_SIZE));
  });

  it("shows the empty message", async () => {
    mockApi({ [`GET ${PATH}`]: page([]) });
    renderList();
    expect(await screen.findByText("No suppliers yet.")).toBeInTheDocument();
  });

  it("searches as you type", async () => {
    const mock = mockApi({ [`GET ${PATH}`]: page([buildSupplier()]) });
    const { user } = renderList();
    await user.type(screen.getByPlaceholderText(SEARCH_LABEL), "de");
    expect(lastCall(mock.callsTo("GET", PATH)).query.get("q")).toBe("de");
  });

  it("toggles the sort order from a sortable header", async () => {
    const mock = mockApi({ [`GET ${PATH}`]: page([buildSupplier()]) });
    const { user } = renderList({ defaultSort: "name" });
    const header = await screen.findByRole("button", { name: /Name/ });
    expect(header).toHaveTextContent("↑");
    await user.click(header);
    expect(header).toHaveTextContent("↓");
    expect(lastCall(mock.callsTo("GET", PATH)).query.get("order")).toBe("desc");
    await user.click(header);
    expect(header).toHaveTextContent("↑");
  });

  it("sorts ascending first when nothing is sorted yet", async () => {
    const mock = mockApi({ [`GET ${PATH}`]: page([buildSupplier()]) });
    const { user } = renderList();
    await user.click(await screen.findByRole("button", { name: /Name/ }));
    const query = lastCall(mock.callsTo("GET", PATH)).query;
    expect(query.get("sort")).toBe("name");
    expect(query.get("order")).toBe("asc");
  });

  it("opens a row on click", async () => {
    mockApi({ [`GET ${PATH}`]: page([buildSupplier({ id: 4, name: "Auto Haus" })]) });
    const { user } = renderList({ href: (s) => `/suppliers/${s.id}` });
    await user.click(await screen.findByText("Auto Haus"));
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("opens a row with the keyboard", async () => {
    mockApi({ [`GET ${PATH}`]: page([buildSupplier({ name: "Auto Haus" })]) });
    const { user } = renderList({ href: (s) => `/suppliers/${s.id}` });
    const row = (await screen.findByText("Auto Haus")).closest("tr") as HTMLElement;
    row.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });

  it("pages through results", async () => {
    const mock = mockApi({
      [`GET ${PATH}`]: { items: [buildSupplier()], total: PAGE_SIZE * 2 },
    });
    const { user } = renderList();
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
    const previous = screen.getByRole("button", { name: "Previous" });
    expect(previous).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(lastCall(mock.callsTo("GET", PATH)).query.get("page")).toBe("2");
    await user.click(previous);
    expect(await screen.findByText("Page 1 of 2")).toBeInTheDocument();
  });

  it("shows a load error with a retry", async () => {
    const mock = mockApi({ [`GET ${PATH}`]: apiError(SERVER_ERROR, "List failed.") });
    const { user } = renderList();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("List failed.");
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(mock.callsTo("GET", PATH).length).toBeGreaterThan(1);
  });
});
