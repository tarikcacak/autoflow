import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { todayISO } from "../lib/forms";
import {
  CHANGED_BY_MARKO,
  CHANGED_BY_MARKO_LINE,
  buildCost,
  buildDoc,
  buildFinancials,
  buildTimelineEvent,
  eur,
} from "../test/builders";
import { buildFile, CAR_URL, carDetailRoutes, carTabRoute } from "../test/builders-car";
import { apiError, fileReply, mockApi, reply, TEST_OBJECT_URL } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { CarDetail } from "./CarDetail";

const SERVER_ERROR = 500;
const UNPROCESSABLE = 422;
const CONFLICT = 409;
const NO_CONTENT = 204;
const OVER_UPLOAD_LIMIT = 21 * 1024 * 1024;

function setup(tab: string, routes: Record<string, unknown>) {
  const mock = mockApi({ ...carDetailRoutes(), ...routes });
  const view = renderWithApp(<CarDetail />, carTabRoute(tab));
  return { ...view, mock };
}

describe("Timeline tab", () => {
  it("lists the car's stage events", async () => {
    setup("timeline", {
      [`GET ${CAR_URL}/timeline`]: [
        buildTimelineEvent({
          id: 1,
          note: "Picked up in Munich",
          shipment: { id: 3, reference: "SH-003" },
        }),
        buildTimelineEvent({
          id: 2,
          kind: "drop",
          from_stage: null,
          from_label: null,
          to_stage: null,
          to_label: null,
        }),
      ],
    });
    const timeline = await screen.findByTestId("timeline");
    expect(timeline).toHaveTextContent("2 events");
    const events = within(timeline).getAllByTestId("timeline-event");
    expect(events[0]).toHaveTextContent("Moved");
    expect(events[0]).toHaveTextContent("Picked up in Munich");
    expect(within(events[0]).getByRole("link", { name: "Shipment SH-003" })).toHaveAttribute(
      "href",
      "/shipments/3",
    );
    expect(events[1]).toHaveTextContent("Dropped");
    expect(within(events[1]).queryByRole("link")).not.toBeInTheDocument();
  });

  it("names the person of each event once, next to the time", async () => {
    setup("timeline", {
      [`GET ${CAR_URL}/timeline`]: [
        buildTimelineEvent({ id: 1 }),
        buildTimelineEvent({ id: 2, created_by: null, updated_by: null }),
      ],
    });
    const [added, sample] = await screen.findAllByTestId("timeline-event");
    expect(within(added).getAllByText(/Ana Kovač/)).toHaveLength(1);
    expect(within(added).getByText("Ana Kovač").previousElementSibling).toHaveTextContent(
      "20 Dec 2026",
    );
    expect(within(sample).getByText("Sample data")).toBeInTheDocument();
    expect(screen.queryByTestId("record-authors")).not.toBeInTheDocument();
  });

  it("shows an error when the timeline can't be loaded", async () => {
    setup("timeline", {
      [`GET ${CAR_URL}/timeline`]: apiError(SERVER_ERROR, "The timeline is unavailable."),
    });
    expect(await screen.findByText("The timeline is unavailable.")).toBeInTheDocument();
  });
});

describe("Costs tab", () => {
  const emptyCosts = {
    [`GET ${CAR_URL}/costs`]: [],
    [`GET ${CAR_URL}/financials`]: buildFinancials({ by_category: { purchase: eur(0) } }),
  };

  it("shows that there are no costs and no profit yet", async () => {
    setup("costs", emptyCosts);
    expect(
      await screen.findByText("No costs yet. Add the purchase price first."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Profit and margin appear once the car is sold."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("financials")).not.toHaveTextContent("Purchase");
  });

  it("lists cost lines and the profit of a sold car", async () => {
    const { user, mock } = setup("costs", {
      [`GET ${CAR_URL}/costs`]: [
        buildCost({ id: 1 }),
        buildCost({
          id: 2,
          category: "vat",
          description: null,
          incurred_on: null,
          vat_reclaimable: true,
          counts_in_landed_cost: false,
          amount: eur(300_000),
          eur: eur(300_000),
        }),
        buildCost({
          id: 3,
          category: "transport",
          amount: { cents: 100_000, currency: "USD" },
          rate_to_eur: "0.92",
          eur: eur(92_000),
        }),
        buildCost({ id: 4, category: "vat", vat_reclaimable: false }),
      ],
      [`GET ${CAR_URL}/financials`]: buildFinancials({
        by_category: { purchase: eur(1_800_000), transport: eur(92_000) },
        landed_cost: eur(1_892_000),
        reclaimable_vat: eur(300_000),
        sale_price: eur(2_500_000),
        sale_vat: eur(400_000),
        net_sale: eur(2_100_000),
        profit: eur(208_000),
        margin: "9.9",
      }),
      "DELETE /costs/3": reply(NO_CONTENT),
    });
    const table = await screen.findByTestId("costs-table");
    expect(within(table).getByText("Reclaimable")).toBeInTheDocument();
    expect(within(table).getByText("Not reclaimable")).toBeInTheDocument();
    expect(within(table).getByText("at 0.92")).toBeInTheDocument();
    expect(
      within(table).getByTitle("Reclaimable VAT is left out of the landed cost"),
    ).toHaveTextContent("€3,000.00");

    const summary = screen.getByTestId("financials");
    await waitFor(() => expect(screen.getByTestId("landed-cost")).toHaveTextContent("€18,920.00"));
    expect(summary).toHaveTextContent("Reclaimable VAT, not counted€3,000.00");
    expect(summary).toHaveTextContent("Net sale€21,000.00");
    expect(screen.getByTestId("profit")).toHaveTextContent("€2,080.00");
    expect(summary).toHaveTextContent("Margin9.9%");

    await user.click(within(table).getByRole("button", { name: "Remove Transport cost" }));
    expect(await screen.findByText("Cost removed.")).toBeInTheDocument();
    expect(mock.callsTo("DELETE", "/costs/3")).toHaveLength(1);
  });

  it("shows who added and last changed each cost", async () => {
    setup("costs", {
      [`GET ${CAR_URL}/costs`]: [
        buildCost({ id: 1, ...CHANGED_BY_MARKO }),
        buildCost({ id: 2, created_by: null, updated_by: null }),
      ],
      [`GET ${CAR_URL}/financials`]: buildFinancials(),
    });
    const [, changed, sample] = within(await screen.findByTestId("costs-table")).getAllByRole(
      "row",
    );
    expect(changed).toHaveTextContent(CHANGED_BY_MARKO_LINE);
    expect(sample).toHaveTextContent("Added by Sample data, 20 Dec 2026");
  });

  it("shows a loss", async () => {
    setup("costs", {
      [`GET ${CAR_URL}/costs`]: [buildCost()],
      [`GET ${CAR_URL}/financials`]: buildFinancials({
        sale_price: eur(1_500_000),
        sale_vat: eur(0),
        net_sale: eur(1_500_000),
        profit: eur(-300_000),
        margin: "-20.0",
      }),
    });
    expect(await screen.findByTestId("profit")).toHaveTextContent("−€3,000.00");
  });

  it("shows an error when the costs can't be loaded", async () => {
    setup("costs", {
      [`GET ${CAR_URL}/costs`]: apiError(SERVER_ERROR, "Costs are unavailable."),
      [`GET ${CAR_URL}/financials`]: buildFinancials(),
    });
    expect(await screen.findByText("Costs are unavailable.")).toBeInTheDocument();
  });

  it("adds a cost and keeps the currency for the next one", async () => {
    const { user, mock } = setup("costs", {
      ...emptyCosts,
      [`POST ${CAR_URL}/costs`]: reply(201, buildCost()),
    });
    const form = await screen.findByTestId("add-cost");
    await user.click(within(form).getByRole("button", { name: "Add cost" }));
    expect(
      await within(form).findByText("Enter an amount, for example 12,500.00."),
    ).toBeInTheDocument();

    await user.type(within(form).getByLabelText("Description"), "Truck");
    await user.type(within(form).getByLabelText("Amount"), "450");
    await user.selectOptions(within(form).getByLabelText("Currency"), "BAM");
    await user.click(within(form).getByRole("button", { name: "Add cost" }));

    expect(await screen.findByText("Cost added.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/costs`)[0].body).toEqual({
      category: "transport",
      description: "Truck",
      amount: { cents: 45_000, currency: "BAM", rate: null },
      vat_reclaimable: null,
      incurred_on: todayISO(),
    });
    await waitFor(() => expect(within(form).getByLabelText("Amount")).toHaveValue(""));
    expect(within(form).getByLabelText("Currency")).toHaveValue("BAM");
  });

  it("asks whether VAT can be reclaimed", async () => {
    const { user, mock } = setup("costs", {
      ...emptyCosts,
      [`POST ${CAR_URL}/costs`]: reply(201, buildCost()),
    });
    const form = await screen.findByTestId("add-cost");
    expect(within(form).queryByLabelText("Can this VAT be reclaimed?")).not.toBeInTheDocument();
    await user.selectOptions(within(form).getByLabelText("Category"), "vat");
    await user.type(within(form).getByLabelText("Amount"), "100");
    await user.clear(within(form).getByLabelText("Date"));
    await user.click(within(form).getByRole("button", { name: "Add cost" }));
    expect(
      await within(form).findByText("Say whether this VAT can be reclaimed."),
    ).toBeInTheDocument();

    await user.selectOptions(within(form).getByLabelText("Can this VAT be reclaimed?"), "yes");
    await user.click(within(form).getByRole("button", { name: "Add cost" }));
    await waitFor(() => expect(mock.callsTo("POST", `${CAR_URL}/costs`)).toHaveLength(1));
    expect(mock.callsTo("POST", `${CAR_URL}/costs`)[0].body).toMatchObject({
      category: "vat",
      description: null,
      vat_reclaimable: true,
      incurred_on: null,
    });
  });

  it("shows the server's errors in the form", async () => {
    let attempt = 0;
    const { user } = setup("costs", {
      ...emptyCosts,
      [`POST ${CAR_URL}/costs`]: () => {
        attempt += 1;
        return attempt === 1
          ? apiError(UNPROCESSABLE, "Invalid", { amount: "The amount is too large." })
          : apiError(CONFLICT, "A delivered car's costs are closed.");
      },
    });
    const form = await screen.findByTestId("add-cost");
    await user.type(within(form).getByLabelText("Amount"), "99");
    await user.click(within(form).getByRole("button", { name: "Add cost" }));
    expect(await within(form).findByText("The amount is too large.")).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Add cost" }));
    expect(
      await within(form).findByText("A delivered car's costs are closed."),
    ).toBeInTheDocument();
  });
});

describe("Documents tab", () => {
  const withDocs = {
    [`GET ${CAR_URL}/documents`]: [
      buildDoc({
        id: 1,
        kind: "photo",
        original_name: "front.jpg",
        content_type: "image/jpeg",
        url: "/api/documents/1/file",
      }),
      buildDoc({
        id: 2,
        original_name: "invoice.pdf",
        size_bytes: 2048,
        url: "/api/documents/2/file",
      }),
      buildDoc({ id: 3, original_name: "report.pdf", size_bytes: 4096 }),
    ],
    "GET /documents/1/file": fileReply("photo", "image/jpeg"),
    "GET /documents/2/file": fileReply("invoice", "application/pdf"),
    "DELETE /documents/1": reply(NO_CONTENT),
    "DELETE /documents/2": reply(NO_CONTENT),
  };

  it("shows empty photo and document lists", async () => {
    setup("documents", { [`GET ${CAR_URL}/documents`]: [] });
    expect(await screen.findByText("No photos yet.")).toBeInTheDocument();
    expect(screen.getByText("No documents yet.")).toBeInTheDocument();
  });

  it("shows empty lists when the files can't be loaded", async () => {
    setup("documents", {});
    expect(await screen.findByText("No photos yet.")).toBeInTheDocument();
    expect(screen.getByText("No documents yet.")).toBeInTheDocument();
  });

  it("lists photos and documents, and removes them", async () => {
    const { user, mock } = setup("documents", withDocs);
    expect(await screen.findByRole("img", { name: "front.jpg" })).toHaveAttribute(
      "src",
      TEST_OBJECT_URL,
    );
    expect(screen.getByRole("link", { name: "front.jpg" })).toHaveAttribute(
      "href",
      TEST_OBJECT_URL,
    );
    expect(screen.getByRole("button", { name: "invoice.pdf" })).toBeInTheDocument();
    expect(mock.callsTo("GET", "/documents/1/file")).toHaveLength(1);
    expect(mock.callsTo("GET", "/documents/2/file")).toHaveLength(0);
    expect(screen.getByText("2 KB")).toBeInTheDocument();
    expect(screen.getByText("4 KB")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove front.jpg" }));
    expect(await screen.findByText("File removed.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove invoice.pdf" }));
    await waitFor(() => expect(mock.callsTo("DELETE", "/documents/2")).toHaveLength(1));
    expect(mock.callsTo("DELETE", "/documents/1")).toHaveLength(1);
  });

  it("opens a document in a new tab", async () => {
    const replace = vi.fn();
    vi.spyOn(window, "open").mockReturnValue({ location: { replace } } as unknown as Window);
    const { user, mock } = setup("documents", withDocs);
    await user.click(await screen.findByRole("button", { name: "invoice.pdf" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(TEST_OBJECT_URL));
    expect(mock.callsTo("GET", "/documents/2/file")).toHaveLength(1);
  });

  it("says why a photo or document can't be loaded", async () => {
    const missing = apiError(SERVER_ERROR, "The file is missing.");
    vi.spyOn(window, "open").mockReturnValue(null);
    const { user } = setup("documents", {
      ...withDocs,
      "GET /documents/1/file": missing,
      "GET /documents/2/file": missing,
    });
    expect(await screen.findByText("The file is missing.")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "front.jpg" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "invoice.pdf" }));
    expect(
      await within(screen.getByRole("status")).findByText("The file is missing."),
    ).toBeVisible();
  });

  it("shows who added and last changed each photo and document", async () => {
    setup("documents", {
      ...withDocs,
      [`GET ${CAR_URL}/documents`]: [
        buildDoc({ id: 1, kind: "photo", ...CHANGED_BY_MARKO }),
        buildDoc({ id: 2, ...CHANGED_BY_MARKO }),
      ],
    });
    expect(await screen.findAllByText(CHANGED_BY_MARKO_LINE)).toHaveLength(2);
  });

  it("uploads chosen files", async () => {
    const { user, mock } = setup("documents", {
      [`GET ${CAR_URL}/documents`]: [],
      [`POST ${CAR_URL}/documents`]: reply(201, buildDoc({ original_name: "papers.pdf" })),
    });
    await screen.findByText("No documents yet.");
    const input = screen.getByTestId("file-input") as HTMLInputElement;
    const pick = vi.spyOn(input, "click");
    await user.click(screen.getByRole("button", { name: "Choose files" }));
    expect(pick).toHaveBeenCalled();

    await user.upload(input, buildFile("papers.pdf", "application/pdf"));
    expect(await screen.findByText("papers.pdf uploaded.")).toBeInTheDocument();
    const body = mock.callsTo("POST", `${CAR_URL}/documents`)[0].body as FormData;
    expect((body.get("file") as File).name).toBe("papers.pdf");
    expect(input.value).toBe("");
  });

  it("refuses files over 20 MB", async () => {
    const { user, mock } = setup("documents", { [`GET ${CAR_URL}/documents`]: [] });
    await screen.findByText("No documents yet.");
    await user.upload(
      screen.getByTestId("file-input"),
      buildFile("huge.pdf", "application/pdf", OVER_UPLOAD_LIMIT),
    );
    expect(await screen.findByText("huge.pdf is over 20 MB.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/documents`)).toHaveLength(0);
  });

  it("uploads files dropped on the drop zone", async () => {
    const { mock } = setup("documents", {
      [`GET ${CAR_URL}/documents`]: [],
      [`POST ${CAR_URL}/documents`]: reply(201, buildDoc({ original_name: "rear.jpg" })),
    });
    const zone = (await screen.findByText("Drag photos or documents here, or")).parentElement!;
    fireEvent.dragOver(zone);
    expect(zone.style.boxShadow).toContain("--sea-green");
    fireEvent.dragLeave(zone);
    expect(zone.style.boxShadow).toBe("");
    fireEvent.drop(zone, { dataTransfer: { files: [buildFile("rear.jpg", "image/jpeg")] } });
    expect(await screen.findByText("rear.jpg uploaded.")).toBeInTheDocument();
    expect(mock.callsTo("POST", `${CAR_URL}/documents`)).toHaveLength(1);
  });

  it("ignores a drop without files", async () => {
    const { mock } = setup("documents", { [`GET ${CAR_URL}/documents`]: [] });
    const zone = (await screen.findByText("Drag photos or documents here, or")).parentElement!;
    fireEvent.drop(zone, { dataTransfer: { files: null } });
    expect(mock.callsTo("POST", `${CAR_URL}/documents`)).toHaveLength(0);
  });
});
