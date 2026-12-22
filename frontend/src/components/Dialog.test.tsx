import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";

const TITLE = "Edit supplier";

describe("Dialog", () => {
  it("shows the title, description and content", () => {
    render(
      <Dialog open onOpenChange={vi.fn()} title={TITLE} description="Change the details.">
        <p>Body</p>
      </Dialog>,
    );
    const dialog = screen.getByRole("dialog", { name: TITLE });
    expect(dialog).toHaveAccessibleDescription("Change the details.");
    expect(screen.getByText("Body")).toBeInTheDocument();
  });

  it("uses the title as a hidden description when none is given", () => {
    render(
      <Dialog open onOpenChange={vi.fn()} title={TITLE} wide>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.getByRole("dialog", { name: TITLE })).toHaveAccessibleDescription(TITLE);
  });

  it("asks to close from the close button", async () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog open onOpenChange={onOpenChange} title={TITLE}>
        <p>Body</p>
      </Dialog>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("renders nothing when closed", () => {
    render(
      <Dialog open={false} onOpenChange={vi.fn()} title={TITLE}>
        <p>Body</p>
      </Dialog>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
