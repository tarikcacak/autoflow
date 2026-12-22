import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageBadge, StuckBadge } from "./Badge";

describe("StageBadge", () => {
  it("shows the full stage label in its phase colour", () => {
    render(<StageBadge stage="inspection" />);
    expect(screen.getByText("Inspection / homologation")).toHaveClass("badge", "clearing");
  });

  it("shows the short label when asked", () => {
    render(<StageBadge stage="inspection" short />);
    expect(screen.getByText("Inspection")).toBeInTheDocument();
  });
});

describe("StuckBadge", () => {
  it("shows nothing when no cars are stuck", () => {
    const { container } = render(<StuckBadge count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the stuck count, or a custom label", () => {
    const { rerender } = render(<StuckBadge count={3} />);
    expect(screen.getByText("3 stuck")).toBeInTheDocument();
    rerender(<StuckBadge count={3} label="Over limit" />);
    expect(screen.getByText("Over limit")).toBeInTheDocument();
  });
});
