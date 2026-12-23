import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useLocation, useNavigate } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  CHANGED_BY_MARKO,
  CHANGED_BY_MARKO_LINE,
  buildCar,
  buildCustomer,
  buildLead,
  page,
} from "../test/builders";
import { apiError, mockApi, reply } from "../test/mock-api";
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

  it("shows who added and last changed the lead in its form", async () => {
    mockApi({ "GET /leads": page([buildLead(CHANGED_BY_MARKO)]), ...dialogRoutes });
    const { user } = renderLeads();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    expect(within(screen.getByRole("dialog")).getByText(CHANGED_BY_MARKO_LINE)).toBeInTheDocument();
  });

  it("leaves the authors out of a new lead's form", async () => {
    mockApi({ "GET /leads": page([]), ...dialogRoutes });
    const { user } = renderLeads();
    await user.click(screen.getByRole("button", { name: "Add lead" }));
    expect(screen.queryByTestId("record-authors")).not.toBeInTheDocument();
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

describe("Lead in the address", () => {
  const NOT_FOUND = 404;
  const UNAVAILABLE = 503;
  const EDIN = buildLead({
    id: 2,
    customer: { id: 2, name: "Edin Kovac" },
    notes: "Wants a test drive",
  });

  function AddressControls() {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    return (
      <>
        <output aria-label="Address">{pathname + search}</output>
        <button onClick={() => navigate("/leads?lead=2")}>Pick lead 2</button>
        <button onClick={() => navigate(-1)}>Back</button>
      </>
    );
  }

  function openAddress(search: string, routes: Record<string, unknown> = {}) {
    const mock = mockApi({
      ...dialogRoutes,
      "GET /leads": page([]),
      "GET /leads/1": buildLead({ notes: "Call after 5" }),
      "GET /leads/2": EDIN,
      ...routes,
    });
    const view = renderWithApp(
      <>
        <AddressControls />
        <Leads />
      </>,
      { route: `/leads${search}`, path: "/leads" },
    );
    return { ...view, mock };
  }

  const resolvedLeadPath = (id: string) => new URL(`/leads/${id}`, "http://localhost").pathname;
  const address = () => screen.getByLabelText("Address").textContent;
  const findForm = () => screen.findByRole("dialog", { name: "Edit lead" });
  const press = (name: string) => fireEvent.click(screen.getByText(name));
  const notesOf = (form: HTMLElement) => within(form).getByLabelText("Notes");

  it("opens a lead that isn't in the list", async () => {
    openAddress("?lead=1");
    expect(notesOf(await findForm())).toHaveValue("Call after 5");
    expect(screen.getByText("No leads match.")).toBeInTheDocument();
  });

  it("keeps the filters when the form closes and takes only the lead out of the address", async () => {
    const { user, mock } = openAddress("?from=search");
    await user.selectOptions(screen.getByLabelText("Status"), "Negotiating");
    press("Pick lead 2");
    await user.click(within(await findForm()).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(address()).toBe("/leads");
    expect(screen.getByLabelText("Status")).toHaveValue("negotiating");
    expect(lastLeadsQuery(mock).get("status")).toBe("negotiating");
  });

  it("keeps the rest of the address when the form closes", async () => {
    const { user } = openAddress("?lead=1&from=search");
    await user.click(within(await findForm()).getByRole("button", { name: "Cancel" }));
    expect(address()).toBe("/leads?from=search");
  });

  it("closes the form after saving the lead", async () => {
    const { user, mock } = openAddress("?lead=2", { "PATCH /leads/2": reply(200, EDIN) });
    const form = await findForm();
    await within(form).findByRole("option", { name: "Amra Hodzic" });
    await user.selectOptions(within(form).getByLabelText("Customer"), "Amra Hodzic");
    await user.click(within(form).getByRole("button", { name: "Save lead" }));
    await waitFor(() => expect(address()).toBe("/leads"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mock.callsTo("PATCH", "/leads/2")).toHaveLength(1);
  });

  it("switches to another lead, and back again", async () => {
    openAddress("?lead=1");
    await findForm();
    press("Pick lead 2");
    await waitFor(async () => expect(notesOf(await findForm())).toHaveValue("Wants a test drive"));
    press("Back");
    await waitFor(async () => expect(notesOf(await findForm())).toHaveValue("Call after 5"));
    expect(address()).toBe("/leads?lead=1");
  });

  it("closes the form when Back leaves the lead", async () => {
    openAddress("");
    press("Pick lead 2");
    await findForm();
    press("Back");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(address()).toBe("/leads");
  });

  it("doesn't open a closed form again on Back", async () => {
    const { user } = openAddress("?from=search");
    press("Pick lead 2");
    await user.click(within(await findForm()).getByRole("button", { name: "Cancel" }));
    press("Back");
    await waitFor(() => expect(address()).toBe("/leads?from=search"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("loads the lead again each time it is opened", async () => {
    let notes = "First note";
    const { user } = openAddress("", { "GET /leads/2": () => ({ ...EDIN, notes }) });
    press("Pick lead 2");
    const form = await findForm();
    expect(notesOf(form)).toHaveValue("First note");
    await user.click(within(form).getByRole("button", { name: "Cancel" }));
    notes = "Changed by Marko";
    press("Pick lead 2");
    expect(notesOf(await findForm())).toHaveValue("Changed by Marko");
  });

  it("says that a lead doesn't exist and leaves the page usable", async () => {
    const { user } = openAddress("?lead=99", {
      "GET /leads": page([buildLead()]),
      "GET /leads/99": apiError(NOT_FOUND, "Lead 99 was not found."),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Lead 99 was not found.");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.click(within(await findForm()).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(address()).toBe("/leads");
  });

  it.each(["abc", "0", "1.5", "../cars/1"])(
    "says that lead %s doesn't exist without asking the server",
    async (id) => {
      const { mock } = openAddress(`?lead=${encodeURIComponent(id)}`);
      expect(screen.getByRole("alert")).toHaveTextContent(`Lead ${id} was not found.`);
      expect(await screen.findByText("No leads match.")).toBeInTheDocument();
      const pathsAskedFor = mock.calls.map((call) => call.path);
      expect(pathsAskedFor).toContain("/leads");
      expect(pathsAskedFor).not.toContain(resolvedLeadPath(id));
      expect(pathsAskedFor.filter((path) => path.startsWith("/leads/"))).toEqual([]);
    },
  );

  it("offers to try again when the lead can't be loaded", async () => {
    let isDown = true;
    const { user } = openAddress("?lead=2", {
      "GET /leads/2": () => (isDown ? apiError(UNAVAILABLE, "AutoFlow is unavailable.") : EDIN),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("AutoFlow is unavailable.");
    isDown = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await findForm()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
