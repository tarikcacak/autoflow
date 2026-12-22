import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import { Empty, ErrorBox, Loading } from "./States";

const CONFLICT = 409;

describe("Loading", () => {
  it("shows a busy label", () => {
    render(<Loading label="Loading cars" />);
    expect(screen.getByText("Loading cars…")).toHaveAttribute("aria-busy", "true");
  });

  it("defaults to Loading", () => {
    render(<Loading />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });
});

describe("ErrorBox", () => {
  it("shows an API error message and retries", async () => {
    const retry = vi.fn();
    render(<ErrorBox error={new ApiError(CONFLICT, "rule", "Car is locked.")} retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Car is locked.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("shows a plain error without a retry button", () => {
    render(<ErrorBox error={new Error("Broken")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Broken");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows a generic message for unknown errors", () => {
    render(<ErrorBox error="weird" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong.");
  });
});

describe("Empty", () => {
  it("shows its message", () => {
    render(<Empty>No cars yet.</Empty>);
    expect(screen.getByText("No cars yet.")).toHaveClass("empty");
  });
});
