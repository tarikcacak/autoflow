import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Dashboard as DashboardData } from "../lib/types";
import { buildCard, buildDashboard, buildLead, eur } from "../test/builders";
import { buildDashboardBoard, buildStuckCard } from "../test/builders-board";
import { apiError, mockApi } from "../test/mock-api";
import { i18n } from "../i18n";
import { renderWithApp } from "../test/render";
import { Dashboard, dueLabel, greeting } from "./Dashboard";

const DASHBOARD = "GET /dashboard";
const SERVER_ERROR = 500;
const CHART_WIDTH = 240;
const CHART_HEIGHT = 36;
const MORNING = 9;
const AFTERNOON = 15;
const EVENING = 20;
const TODAY = "2026-12-22";

class SizedResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = { width: CHART_WIDTH, height: CHART_HEIGHT } as DOMRectReadOnly;
    this.callback([{ target, contentRect } as ResizeObserverEntry], this as never);
  }
  unobserve() {}
  disconnect() {}
}

function chartRect(): DOMRect {
  return {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width: CHART_WIDTH,
    height: CHART_HEIGHT,
    right: CHART_WIDTH,
    bottom: CHART_HEIGHT,
    toJSON: () => ({}),
  };
}

function renderDashboard(over: Partial<DashboardData> = {}) {
  vi.stubGlobal("ResizeObserver", SizedResizeObserver);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(chartRect);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(CHART_WIDTH);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(CHART_HEIGHT);
  const mock = mockApi({ [DASHBOARD]: buildDashboard(over) });
  return { ...renderWithApp(<Dashboard />, { path: "/" }), mock };
}

const dashboardWithBoard = () =>
  buildDashboardBoard([
    buildCard({ stage: "purchased" }),
    buildCard({ id: 2, stage: "in_transit", stuck: true }),
  ]);

describe("greeting", () => {
  it("greets by the time of day", () => {
    expect(greeting(MORNING)).toBe("Good morning");
    expect(greeting(AFTERNOON)).toBe("Good afternoon");
    expect(greeting(EVENING)).toBe("Good evening");
  });
});

describe("the date in the header", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    ["America/New_York", "2026-12-22T23:30:00Z", 22, "Wednesday, 23 December 2026"],
    ["Asia/Tokyo", "2026-12-22T16:00:00Z", 23, "Tuesday, 22 December 2026"],
  ])("is the company's date on a device in %s", async (timezone, now, deviceDay, date) => {
    vi.stubEnv("TZ", timezone);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
    expect(new Date().getDate()).toBe(deviceDay);
    renderDashboard();
    expect(await screen.findByText(new RegExp(`^${date}`))).toBeInTheDocument();
  });
});

describe("dueLabel", () => {
  it("names how long ago a follow-up fell due", () => {
    expect(dueLabel(null, TODAY)).toBe("");
    expect(dueLabel(TODAY, TODAY)).toBe("Today");
    expect(dueLabel("2026-12-21", TODAY)).toBe("Yesterday");
    expect(dueLabel("2026-12-18", TODAY)).toBe("4 days ago");
    expect(dueLabel("2026-12-30", TODAY)).toBe("30 Dec 2026");
  });
});

describe("Dashboard", () => {
  it("greets with the date and the number of cars", async () => {
    renderDashboard(dashboardWithBoard());
    expect(await screen.findByText(/· 2 cars in the pipeline$/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /^Good (morning|afternoon|evening)$/,
    );
  });

  it("shows where the cars are and opens a phase on the board", async () => {
    const { user } = renderDashboard(dashboardWithBoard());
    const shipping = await screen.findByRole("button", {
      name: "Shipping: 1 car, 1 stuck. Open on the board.",
    });
    expect(within(shipping).getByTestId("stage-count-in_transit")).toHaveTextContent(
      "In transit 1",
    );
    expect(
      screen.getByRole("button", { name: "Buying: 1 car. Open on the board." }),
    ).toBeInTheDocument();
    await user.click(shipping);
    expect(await screen.findByText("Other page")).toBeInTheDocument();
  });

  it("shows the money figures", async () => {
    renderDashboard({
      money_tied_up: eur(4_500_000),
      money_tied_up_cars: 3,
      profit_this_month: eur(-120_000),
      sold_this_month: 2,
      average_margin: "12.5",
    });
    expect(await screen.findByTestId("money-tied-up")).toHaveTextContent("45,000");
    expect(screen.getByText("3 cars from Purchased to Reserved")).toBeInTheDocument();
    expect(screen.getByTestId("profit-this-month")).toHaveAttribute(
      "style",
      expect.stringContaining("--over"),
    );
    expect(screen.getByTestId("sold-this-month")).toHaveTextContent("2 sold");
    expect(screen.getByText(/average margin 12.5%/)).toBeInTheDocument();
  });

  it("shows the money figures in German and Spanish, keeping the currency", async () => {
    const figures = {
      money_tied_up: eur(123_450),
      money_tied_up_cars: 3,
      average_margin: "12.5",
    };
    await i18n.changeLanguage("de");
    const { unmount } = renderDashboard(figures);
    expect(await screen.findByTestId("money-tied-up")).toHaveTextContent("1.234,50 €");
    expect(screen.getByText("3 Autos von Gekauft bis Reserviert")).toBeInTheDocument();
    expect(screen.getByText(/durchschnittliche Marge 12,5 %/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Wo die Autos sind/ })).toBeInTheDocument();
    unmount();
    await i18n.changeLanguage("es");
    renderDashboard(figures);
    expect(await screen.findByTestId("money-tied-up")).toHaveTextContent("1234,50 €");
    expect(screen.getByRole("heading", { name: /Dónde están los coches/ })).toBeInTheDocument();
  });

  it("leaves out the margin when nothing was sold", async () => {
    renderDashboard({ average_margin: null });
    await screen.findByTestId("sold-this-month");
    expect(screen.queryByText(/average margin/)).not.toBeInTheDocument();
  });

  it("charts cars sold per month and names each bar on hover", async () => {
    renderDashboard({
      sold_per_month: [
        { month: "2026-11", count: 1 },
        { month: "2026-12", count: 3 },
      ],
    });
    const chart = await screen.findByRole("img", {
      name: "Cars sold per month, November 2026 to December 2026",
    });
    const surface = await waitFor(() => {
      const wrapper = chart.querySelector(".recharts-wrapper");
      expect(wrapper).not.toBeNull();
      return wrapper!;
    });
    fireEvent.mouseMove(surface, { clientX: CHART_WIDTH - 1, clientY: CHART_HEIGHT / 2 });
    expect(await screen.findByText("December 2026")).toBeInTheDocument();
    expect(screen.getByText("3 sold")).toBeInTheDocument();
  });

  it("has no month range without sales history", async () => {
    renderDashboard({ sold_per_month: [] });
    expect(await screen.findByRole("img", { name: "Cars sold per month," })).toBeInTheDocument();
  });

  it("lists stuck cars with links to them", async () => {
    renderDashboard({
      stuck_total: 2,
      stuck: [
        buildStuckCard({ over: 5, days: 12, limit: 7 }),
        buildStuckCard({ id: 2, model: "X5", location: null }),
      ],
    });
    const [first, second] = await screen.findAllByTestId("stuck-card");
    expect(screen.getByText("2 over their stage limit")).toBeInTheDocument();
    expect(first).toHaveAttribute("href", "/cars/1");
    expect(first).toHaveTextContent("+5 d");
    expect(first).toHaveTextContent("12 of 7 days · Munich");
    expect(second).toHaveTextContent("10 of 7 days");
    expect(second).not.toHaveTextContent("Munich");
  });

  it("says when nothing is stuck and no follow-ups are due", async () => {
    renderDashboard();
    expect(
      await screen.findByText("Nothing is stuck. Every car is within its stage limit."),
    ).toBeInTheDocument();
    expect(screen.getByText("No follow-ups due today.")).toBeInTheDocument();
  });

  it("lists follow-ups with the car or the notes", async () => {
    renderDashboard({
      today: TODAY,
      follow_ups: [
        buildLead({ follow_up_on: "2026-12-21", overdue: true, notes: "Call back" }),
        buildLead({
          id: 2,
          customer: { id: 7, name: "Edin Kovac" },
          car: null,
          follow_up_on: TODAY,
          notes: "Wants an SUV",
        }),
      ],
    });
    const amra = await screen.findByRole("link", { name: /Amra Hodzic/ });
    expect(amra).toHaveAttribute("href", "/customers/1");
    expect(within(amra).getByText("Yesterday")).toHaveClass("text-over");
    expect(within(amra).getByText("2019 BMW 320d")).toBeInTheDocument();
    expect(within(amra).getByText("Call back")).toBeInTheDocument();
    const edin = screen.getByRole("link", { name: /Edin Kovac/ });
    expect(within(edin).getByText("Today")).toHaveClass("text-ink");
    expect(within(edin).getByText("Wants an SUV")).toBeInTheDocument();
  });

  it("shows an error with a retry", async () => {
    const mock = mockApi({ [DASHBOARD]: apiError(SERVER_ERROR, "Dashboard is down") });
    const { user } = renderWithApp(<Dashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard is down");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(mock.callsTo("GET", "/dashboard")).toHaveLength(2));
  });
});
