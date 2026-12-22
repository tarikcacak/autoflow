import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PHASES, STAGES } from "../lib/stages";
import type { Board, Card } from "../lib/types";
import { buildActions, buildCar } from "../test/builders";
import { buildCardIn, buildFullBoard } from "../test/builders-board";
import { apiError, mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { Pipeline } from "./Pipeline";

const BOARD = "GET /cars/board";
const MOVE_CAR = "POST /cars/1/move";
const SERVER_ERROR = 500;
const COLUMN_WIDTH = 100;
const TAB_HEIGHT = 40;
const LANE_TOP = 100;
const LANE_HEIGHT = 400;
const CARD_TOP = 150;
const CARD_HEIGHT = 80;
const ARROW_STEP_PX = 25;
const STEPS_PER_COLUMN = COLUMN_WIDTH / ARROW_STEP_PX;
const STEPS_TO_TABS = Math.ceil((CARD_TOP - TAB_HEIGHT / 2) / ARROW_STEP_PX);

const shipmentRef = (id: number, reference: string, stage: Card["stage"]) => ({
  id,
  reference,
  stage,
});

function renderPipeline(board: Board, route = "/pipeline") {
  const mock = mockApi({ [BOARD]: board, [MOVE_CAR]: buildCar({ stage_label: "Paid" }) });
  const view = renderWithApp(<Pipeline />, { route, path: "/pipeline" });
  return { ...view, mock };
}

const lane = (key: string) => screen.getByTestId(`lane-${key}`);
const tab = (key: string) => screen.getByTestId(`tab-${key}`);
const laneWrapper = (key: string) => lane(key).parentElement!;

function makeRect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    width,
    height,
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  };
}

const ZERO_RECT = makeRect(0, 0, 0, 0);

const columnOf = (stage: string) => STAGES.findIndex((s) => s.key === stage);

function laneRect(section: Element) {
  const stage = section.getAttribute("data-testid")!.replace("lane-", "");
  return makeRect(columnOf(stage) * COLUMN_WIDTH, LANE_TOP, COLUMN_WIDTH, LANE_HEIGHT);
}

function cardRect(cardId: string) {
  const section = document.querySelector(`section [data-testid="${cardId}"]`)!.closest("section")!;
  const lane = laneRect(section);
  return makeRect(lane.x, CARD_TOP, COLUMN_WIDTH, CARD_HEIGHT);
}

function rectFor(el: Element): DOMRect {
  const testId = el.getAttribute("data-testid") ?? "";
  if (testId.startsWith("tab-")) {
    const index = PHASES.findIndex((p) => `tab-${p.key}` === testId);
    return makeRect(index * COLUMN_WIDTH, 0, COLUMN_WIDTH, TAB_HEIGHT);
  }
  if (testId.startsWith("lane-")) return laneRect(el);
  const card = el.matches("[data-testid^='card-']")
    ? el
    : el.querySelector("[data-testid^='card-']");
  return card ? cardRect(card.getAttribute("data-testid")!) : ZERO_RECT;
}

function stubLayout() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rectFor(this);
  });
  Element.prototype.scrollIntoView = vi.fn();
}

function draggableFor(cardId: number) {
  return screen.getByTestId(`card-${cardId}`).closest("[aria-roledescription='car card']")!;
}

const repeatKey = (key: string, times: number) => `{${key}}`.repeat(times);

describe("Pipeline board", () => {
  it("opens on the phase with the most stuck cars", async () => {
    renderPipeline(
      buildFullBoard([buildCardIn("purchased"), buildCardIn("in_transit", { id: 2, stuck: true })]),
    );
    expect(await screen.findByTestId("tab-shipping")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("1 stuck")).toBeInTheDocument();
    expect(screen.getByTestId("lane-in_transit")).toBeInTheDocument();
    expect(screen.queryByTestId("lane-purchased")).not.toBeInTheDocument();
  });

  it("opens on the phase named in the URL and ignores an unknown one", async () => {
    const board = buildFullBoard([buildCardIn("listed")]);
    renderPipeline(board, "/pipeline?phase=clearing");
    expect(await screen.findByTestId("tab-clearing")).toHaveAttribute("aria-selected", "true");
  });

  it("falls back to the first phase with cars when the URL phase is unknown", async () => {
    renderPipeline(buildFullBoard([buildCardIn("listed")]), "/pipeline?phase=nowhere");
    expect(await screen.findByTestId("tab-selling")).toHaveAttribute("aria-selected", "true");
  });

  it("switches lanes when another phase tab is picked", async () => {
    const { user } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await user.click(await screen.findByRole("tab", { name: /Preparing/ }));
    expect(tab("preparing")).toHaveAttribute("aria-selected", "true");
    expect(lane("reconditioning")).toHaveAccessibleName("Reconditioning, 0 cars");
    expect(within(lane("reconditioning")).getByText("No cars here.")).toBeInTheDocument();
  });

  it("shows an error with a retry that reloads the board", async () => {
    const mock = mockApi({ [BOARD]: apiError(SERVER_ERROR, "Board is down") });
    const { user } = renderWithApp(<Pipeline />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Board is down");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mock.callsTo("GET", "/cars/board")).toHaveLength(2));
  });

  it("describes each card", async () => {
    const cards = [
      buildCardIn("purchased", { stuck: true, over: 4, days: 11, limit: 7 }),
      buildCardIn("purchased", { id: 2, vin_tail: null, location: null, model: "X5" }),
    ];
    renderPipeline(buildFullBoard(cards));
    const stuck = await screen.findByTestId("card-1");
    expect(stuck).toHaveAttribute("data-stuck", "true");
    expect(within(stuck).getByTitle("4 days over the limit")).toHaveTextContent("11 / 7 d");
    expect(within(stuck).getByText("…123456")).toBeInTheDocument();
    expect(within(stuck).getByText("Munich")).toBeInTheDocument();
    const plain = screen.getByTestId("card-2");
    expect(plain).toHaveAttribute("data-stuck", "false");
    expect(within(plain).getByText("No VIN")).toBeInTheDocument();
    expect(within(plain).queryByText("Munich")).not.toBeInTheDocument();
  });

  it("moves a car forward with its button", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await user.click(await screen.findByRole("button", { name: "Paid" }));
    await waitFor(() => expect(mock.callsTo("POST", "/cars/1/move")).toHaveLength(1));
    expect(mock.callsTo("POST", "/cars/1/move")[0].body).toEqual({ to_stage: "paid" });
    expect(await screen.findByText("BMW 320d moved to Paid.")).toBeInTheDocument();
  });

  it("moves a car back with its back link", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await user.click(await screen.findByRole("button", { name: "Back to Sourcing" }));
    await waitFor(() =>
      expect(mock.callsTo("POST", "/cars/1/move")[0]?.body).toEqual({ to_stage: "sourcing" }),
    );
  });

  it("asks before cancelling a reservation", async () => {
    const { user } = renderPipeline(buildFullBoard([buildCardIn("reserved")]));
    await user.click(await screen.findByRole("button", { name: "Cancel reservation" }));
    expect(await screen.findByRole("dialog", { name: "Cancel reservation" })).toBeInTheDocument();
  });

  it("offers no moves on a car at the end of the line", async () => {
    renderPipeline(buildFullBoard([buildCardIn("sourcing", { actions: buildActions() })]));
    const card = await screen.findByTestId("card-1");
    expect(within(card).queryByRole("button", { name: /Back to/ })).not.toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: "Purchased" })).not.toBeInTheDocument();
  });

  it("opens the car when its name is clicked", async () => {
    const { user } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await user.click(await screen.findByRole("button", { name: /BMW 320d/ }));
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("hints at the next phase under the last lane", async () => {
    const board = buildFullBoard([buildCardIn("purchased"), buildCardIn("awaiting_pickup")]);
    renderPipeline(board);
    expect(
      await screen.findByText("Next phase: Shipping · Awaiting pickup has 1 car"),
    ).toBeVisible();
    expect(within(lane("purchased")).queryByText(/Next phase/)).not.toBeInTheDocument();
  });

  it("counts cars in the next phase hint in the plural", async () => {
    renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    expect(
      await screen.findByText("Next phase: Shipping · Awaiting pickup has 0 cars"),
    ).toBeInTheDocument();
  });

  it("shows no next phase hint in the last phase and no limit when a stage has none", async () => {
    const board = buildFullBoard([buildCardIn("delivered")]);
    board.stages = board.stages.map((s) => (s.key === "delivered" ? { ...s, limit: null } : s));
    renderPipeline(board, "/pipeline?phase=selling");
    expect(
      await within(await screen.findByTestId("lane-delivered")).findByText("no limit"),
    ).toBeInTheDocument();
    expect(within(lane("listed")).getByText("limit 7 d")).toBeInTheDocument();
    expect(screen.queryByText(/Next phase/)).not.toBeInTheDocument();
  });

  it("shows one lane at a time on phones, picked from the stage list", async () => {
    const { user } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    const picker = await screen.findByRole("combobox", { name: "Stage" });
    expect(laneWrapper("sourcing")).toHaveClass("contents");
    expect(laneWrapper("paid")).toHaveClass("hidden");
    await user.selectOptions(picker, "Paid (0)");
    expect(laneWrapper("paid")).toHaveClass("contents");
    expect(laneWrapper("sourcing")).toHaveClass("hidden");
  });

  it("has no stage picker when a phase has a single lane", async () => {
    renderPipeline(buildFullBoard([buildCardIn("reconditioning")]), "/pipeline?phase=preparing");
    await screen.findByTestId("lane-reconditioning");
    expect(screen.queryByRole("combobox", { name: "Stage" })).not.toBeInTheDocument();
  });
});

describe("Pipeline shipments", () => {
  const shipped = (stage: Card["stage"]) => [
    buildCardIn(stage, {
      id: 1,
      shipment: shipmentRef(9, "SH-9", stage),
      actions: buildActions({ next: null, back: null, locked_by: "SH-9" }),
    }),
    buildCardIn(stage, {
      id: 2,
      shipment: shipmentRef(9, "SH-9", stage),
      actions: buildActions({ next: null, back: null, locked_by: "SH-9" }),
    }),
    buildCardIn(stage, { id: 3, model: "X1" }),
  ];

  it("groups shipped cars under their shipment, locked to it", async () => {
    renderPipeline(buildFullBoard(shipped("arrived")), "/pipeline?phase=shipping");
    const group = await screen.findByTestId("shipment-SH-9");
    expect(within(group).getByRole("link", { name: "Shipment SH-9 · 2 cars" })).toHaveAttribute(
      "href",
      "/shipments/9",
    );
    expect(within(group).getAllByText("Moves with its shipment")).toHaveLength(2);
    expect(within(group).queryByRole("button", { name: /Mark/ })).not.toBeInTheDocument();
    expect(within(lane("arrived")).getByTestId("card-3")).toBeInTheDocument();
  });

  it("moves a whole shipment on with one button", async () => {
    const board = buildFullBoard(shipped("awaiting_pickup"));
    const mock = mockApi({ [BOARD]: board, "POST /shipments/9/move": {} });
    const { user } = renderWithApp(<Pipeline />, {
      route: "/pipeline?phase=shipping",
      path: "/pipeline",
    });
    await user.click(await screen.findByRole("button", { name: "Mark in transit" }));
    await waitFor(() =>
      expect(mock.callsTo("POST", "/shipments/9/move")[0]?.body).toEqual({
        to_stage: "in_transit",
      }),
    );
    expect(
      await screen.findByText("Shipment SH-9 moved to In transit with 2 cars."),
    ).toBeInTheDocument();
  });

  it("names a one-car shipment in the singular", async () => {
    const [single] = shipped("in_transit");
    renderPipeline(buildFullBoard([single]), "/pipeline?phase=shipping");
    expect(await screen.findByRole("link", { name: "Shipment SH-9 · 1 car" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark arrived" })).toBeInTheDocument();
  });
});

describe("Pipeline drag and drop", () => {
  async function pickUp(cardId: number) {
    stubLayout();
    const handle = draggableFor(cardId) as HTMLElement;
    handle.focus();
    return handle;
  }

  it("drops a car on the next lane", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await screen.findByTestId("card-1");
    await pickUp(1);
    await user.keyboard(`{ }${repeatKey("ArrowRight", STEPS_PER_COLUMN)}{ }`);
    await waitFor(() =>
      expect(mock.callsTo("POST", "/cars/1/move")[0]?.body).toEqual({ to_stage: "paid" }),
    );
  });

  it("refuses a drop two lanes ahead", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("sourcing")]));
    await screen.findByTestId("card-1");
    await pickUp(1);
    await user.keyboard(`{ }${repeatKey("ArrowRight", 2 * STEPS_PER_COLUMN)}{ }`);
    await screen.findByTestId("card-1");
    expect(mock.callsTo("POST", "/cars/1/move")).toHaveLength(0);
  });

  it("drops a car from the last lane onto the next phase tab", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("paid")]));
    await screen.findByTestId("card-1");
    await pickUp(1);
    await user.keyboard("{ }");
    expect(screen.getAllByTestId("card-1")).toHaveLength(2);
    expect(tab("shipping").getAttribute("style")).toContain("--input-ring");
    await user.keyboard(
      `${repeatKey("ArrowUp", STEPS_TO_TABS)}${repeatKey("ArrowLeft", STEPS_PER_COLUMN)}`,
    );
    expect(tab("shipping").getAttribute("style")).toContain("--sea-green");
    await user.keyboard("{ }");
    await waitFor(() =>
      expect(mock.callsTo("POST", "/cars/1/move")[0]?.body).toEqual({
        to_stage: "awaiting_pickup",
      }),
    );
  });

  it("ignores a drop on a tab from a lane that is not the last", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await screen.findByTestId("card-1");
    await pickUp(1);
    await user.keyboard(`{ }${repeatKey("ArrowUp", STEPS_TO_TABS)}{ }`);
    await screen.findByTestId("card-1");
    expect(mock.callsTo("POST", "/cars/1/move")).toHaveLength(0);
  });

  it("puts a car back when the drag is cancelled", async () => {
    const { user, mock } = renderPipeline(buildFullBoard([buildCardIn("purchased")]));
    await screen.findByTestId("card-1");
    await pickUp(1);
    await user.keyboard(`{ }${repeatKey("ArrowRight", STEPS_PER_COLUMN)}{Escape}`);
    await waitFor(() => expect(screen.getAllByTestId("card-1")).toHaveLength(1));
    expect(mock.callsTo("POST", "/cars/1/move")).toHaveLength(0);
  });
});
