import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildDashboard } from "../test/builders";
import { mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { NotFound } from "./NotFound";

describe("NotFound", () => {
  it("explains the address is empty and links to the dashboard", async () => {
    mockApi({ "GET /dashboard": buildDashboard() });
    const { user } = renderWithApp(<NotFound />, { route: "/nowhere", path: "/nowhere" });
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText("There is nothing at this address.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Go to the dashboard" }));
    expect(screen.getByText("Other page")).toBeInTheDocument();
  });
});
