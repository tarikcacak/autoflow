import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildCar, buildCustomer, buildLead, page } from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Leads } from "./Leads";

const ROUTE = { route: "/leads", path: "/leads" };

const renderLeads = () => renderWithApp(<Leads />, ROUTE);
const rowOf = (text: string) => screen.getByText(text).closest("tr")!;
const lastLeadsQuery = (mock: ReturnType<typeof mockApi>) =>
  mock.callsTo("GET", "/leads").at(-1)!.query;

const dialogRoutes = {
  "GET /customers": page([buildCustomer()]),
  "GET /cars": page([buildCar()]),
};

describe("Leads", () => {
  it("lists leads by follow-up date with links to customer and car", async () => {
    const mock = mockApi({ "GET /leads": page([buildLead({ notes: "Call after 5" })]) });
    renderLeads();
    expect(await screen.findByRole("link", { name: "Amra Hodzic" })).toHaveAttribute(
      "href",
      "/customers/1",
    );
    expect(screen.getByRole("link", { name: "2019 BMW 320d" })).toHaveAttribute("href", "/cars/1");
    expect(screen.getByText("Call after 5")).toBeInTheDocument();
    expect(lastLeadsQuery(mock).get("sort")).toBe("follow_up_on");
  });

  it("marks overdue and due-today follow-ups", async () => {
    mockApi({
      "GET /leads": page([
        buildLead({ customer: { id: 1, name: "Overdue" }, overdue: true, due: false }),
        buildLead({ id: 2, customer: { id: 2, name: "Today" } }),
        buildLead({
          id: 3,
          customer: { id: 3, name: "Later" },
          car: null,
          due: false,
          follow_up_on: null,
        }),
      ]),
    });
    renderLeads();
    await screen.findByText("Overdue");
    expect(within(rowOf("Overdue")).getByText("22 Dec 2026 · overdue")).toHaveClass("text-over");
    expect(within(rowOf("Today")).getByText("22 Dec 2026 · today")).toBeInTheDocument();
    expect(within(rowOf("Later")).getByText("—")).toBeInTheDocument();
    expect(within(rowOf("Later")).getByText("Any")).toBeInTheDocument();
  });

  it("filters by status and by overdue only", async () => {
    const mock = mockApi({ "GET /leads": page([]) });
    const { user } = renderLeads();
    expect(await screen.findByText("No leads match.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Status"), "Negotiating");
    await waitFor(() => expect(lastLeadsQuery(mock).get("status")).toBe("negotiating"));
    const overdue = screen.getByRole("button", { name: "Overdue only" });
    await user.click(overdue);
    expect(overdue).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(lastLeadsQuery(mock).get("overdue")).toBe("true"));
    await user.click(overdue);
    expect(overdue).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(lastLeadsQuery(mock).has("overdue")).toBe(false));
  });

  it("follows the customer link to the customer page", async () => {
    mockApi({ "GET /leads": page([buildLead()]) });
    const { user } = renderLeads();
    await user.click(await screen.findByRole("link", { name: "Amra Hodzic" }));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("follows the car link to the car page", async () => {
    mockApi({ "GET /leads": page([buildLead()]) });
    const { user } = renderLeads();
    await user.click(await screen.findByRole("link", { name: "2019 BMW 320d" }));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("opens a lead for editing", async () => {
    mockApi({ "GET /leads": page([buildLead()]), ...dialogRoutes });
    const { user } = renderLeads();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog", { name: "Edit lead" })).toBeInTheDocument();
  });

  it("adds a new lead from the header and closes the dialog", async () => {
    mockApi({ "GET /leads": page([]), ...dialogRoutes });
    const { user } = renderLeads();
    await user.click(screen.getByRole("button", { name: "Add lead" }));
    const dialog = screen.getByRole("dialog", { name: "Add lead" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
