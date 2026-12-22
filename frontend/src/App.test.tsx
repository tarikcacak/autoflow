import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { buildDashboard } from "./test/builders";
import { apiError, mockApi } from "./test/mock-api";

const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const TOTAL_CARS = 4;
const RETRY_WAIT_MS = 3000;

function openAt(path: string) {
  window.history.pushState({}, "", path);
  render(<App />);
}

describe("App", () => {
  beforeEach(() => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("retries a server error and then shows the dashboard", async () => {
    let attempts = 0;
    mockApi({
      "GET /dashboard": () => {
        attempts += 1;
        return attempts === 1
          ? apiError(SERVER_ERROR, "Busy")
          : buildDashboard({ total_cars: TOTAL_CARS });
      },
    });
    openAt("/");
    expect(
      await screen.findByText(new RegExp(`${TOTAL_CARS} cars in the pipeline`), undefined, {
        timeout: RETRY_WAIT_MS,
      }),
    ).toBeInTheDocument();
    expect(attempts).toBeGreaterThan(1);
  });

  it("does not retry a car that is not found", async () => {
    const mock = mockApi({
      "GET /dashboard": buildDashboard(),
      "GET /cars/999": apiError(NOT_FOUND, "That car doesn't exist."),
    });
    openAt("/cars/999");
    expect(await screen.findByText("That car doesn't exist.")).toBeInTheDocument();
    expect(mock.callsTo("GET", "/cars/999")).toHaveLength(1);
  });

  it("shows the not found page for unknown addresses", async () => {
    mockApi({ "GET /dashboard": buildDashboard() });
    openAt("/nowhere");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });
});
