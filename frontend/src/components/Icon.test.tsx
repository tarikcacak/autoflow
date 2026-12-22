import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./Icon";

describe("Icon", () => {
  it("is hidden from assistive tech without a title", () => {
    const { container } = render(<Icon name="car" />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg?.innerHTML).not.toBe("");
  });

  it("is an image named by its title", () => {
    render(<Icon name="alert" title="Warning" className="big" />);
    expect(screen.getByRole("img", { name: "Warning" })).toHaveClass("i", "big");
  });

  it("draws nothing for an unknown name", () => {
    const { container } = render(<Icon name="unknown" />);
    expect(container.querySelector("svg")?.innerHTML).toBe("");
  });
});
