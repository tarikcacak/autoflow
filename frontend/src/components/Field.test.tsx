import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field, FormError } from "./Field";

const LABEL = "Make";

function renderField(props: { error?: string; hint?: string } = {}) {
  return render(
    <Field label={LABEL} {...props}>
      {(id, invalid) => <input id={id} aria-invalid={invalid} />}
    </Field>,
  );
}

describe("Field", () => {
  it("labels its input", () => {
    renderField();
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-invalid", "false");
  });

  it("shows the error and marks the input invalid", () => {
    renderField({ error: "Enter the make.", hint: "A hint" });
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the make.");
    expect(screen.getByLabelText(LABEL)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText("A hint")).not.toBeInTheDocument();
  });

  it("shows the hint when there is no error", () => {
    renderField({ hint: "For example Volkswagen" });
    expect(screen.getByText("For example Volkswagen")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("FormError", () => {
  it("shows nothing without a message", () => {
    const { container } = render(<FormError message={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the message as an alert", () => {
    render(<FormError message="Car is locked." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Car is locked.");
  });
});
