import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { i18n } from "../i18n";
import { ApiError } from "../lib/api";
import { blankFrom, RecordForm, type FieldDef } from "./RecordForm";

const UNPROCESSABLE = 422;
const TITLE = "New supplier";
const SUBMIT = "Save supplier";

const buildFieldDef = (over: Partial<FieldDef> = {}): FieldDef => ({
  name: "name",
  label: "Name",
  required: true,
  ...over,
});

const FIELDS: FieldDef[] = [
  buildFieldDef(),
  buildFieldDef({
    name: "email",
    label: "Email",
    type: "email",
    required: false,
    placeholder: "x@y.z",
  }),
  buildFieldDef({
    name: "kind",
    label: "Kind",
    type: "select",
    required: false,
    options: [{ value: "dealer", label: "Dealer" }],
  }),
  buildFieldDef({
    name: "country",
    label: "Country",
    type: "select",
    options: [{ value: "de", label: "Germany" }],
    wide: true,
  }),
  buildFieldDef({ name: "notes", label: "Notes", type: "textarea", required: false }),
];

type FormProps = {
  onSubmit?: (values: Record<string, string | null>) => Promise<unknown>;
  onClose?: () => void;
  initial?: Record<string, string>;
};

function renderForm({
  onSubmit = vi.fn(async () => null),
  onClose = vi.fn(),
  initial,
}: FormProps = {}) {
  const user = userEvent.setup();
  render(
    <RecordForm
      title={TITLE}
      fields={FIELDS}
      initial={initial ?? blankFrom(FIELDS, null, { country: "de" })}
      submitLabel={SUBMIT}
      onSubmit={onSubmit}
      onClose={onClose}
    />,
  );
  return { user, onSubmit, onClose };
}

describe("RecordForm", () => {
  it("renders each kind of field", () => {
    renderForm();
    expect(screen.getByRole("dialog", { name: TITLE })).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByRole("option", { name: "Not set" })).toBeInTheDocument();
    expect(screen.getByLabelText("Country")).toHaveValue("de");
    expect(screen.getByLabelText("Notes").tagName).toBe("TEXTAREA");
  });

  it("asks for required fields before submitting", async () => {
    const { user, onSubmit } = renderForm();
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the name.");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits trimmed values, empty ones as null, and closes", async () => {
    const { user, onSubmit, onClose } = renderForm();
    await user.type(screen.getByLabelText("Name"), "  Auto Haus ");
    await user.selectOptions(screen.getByLabelText("Kind"), "dealer");
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Auto Haus",
      email: null,
      kind: "dealer",
      country: "de",
      notes: null,
    });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows a missing-field message in the newly picked language", async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the name.");
    await act(() => i18n.changeLanguage("de"));
    expect(screen.getByRole("alert")).toHaveTextContent("Bitte Name angeben.");
  });

  it("clears server messages when the language changes", async () => {
    const onSubmit = vi.fn(() =>
      Promise.reject(new ApiError(UNPROCESSABLE, "error", "Check", { email: "Bad email" })),
    );
    const { user } = renderForm({ onSubmit, initial: { name: "A", country: "de" } });
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bad email");
    await act(() => i18n.changeLanguage("de"));
    expect(screen.queryByText("Bad email")).not.toBeInTheDocument();
  });

  it("shows server field errors next to their fields", async () => {
    const onSubmit = vi.fn(() =>
      Promise.reject(new ApiError(UNPROCESSABLE, "error", "Check", { email: "Bad email" })),
    );
    const { user, onClose } = renderForm({ onSubmit, initial: { name: "A", country: "de" } });
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bad email");
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows other errors above the buttons", async () => {
    const onSubmit = vi.fn(() => Promise.reject(new Error("Server down")));
    const { user } = renderForm({ onSubmit, initial: { name: "A", country: "de" } });
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server down");
    expect(screen.getByRole("button", { name: SUBMIT })).toBeEnabled();
  });

  it("shows a generic message for unknown failures", async () => {
    const onSubmit = vi.fn(() => Promise.reject("nope"));
    const { user } = renderForm({ onSubmit, initial: { name: "A", country: "de" } });
    await user.click(screen.getByRole("button", { name: SUBMIT }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });

  it("closes from Cancel and from the close button", async () => {
    const { user, onClose } = renderForm();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("keeps typed text in a field", async () => {
    const { user } = renderForm();
    await user.type(screen.getByLabelText("Notes"), "Good");
    expect(screen.getByLabelText("Notes")).toHaveValue("Good");
  });
});

describe("blankFrom", () => {
  it("takes values from the record, then defaults, then blanks", () => {
    expect(
      blankFrom(FIELDS, { name: "Auto Haus", email: null, kind: 3 }, { notes: "n/a" }),
    ).toEqual({
      name: "Auto Haus",
      email: "",
      kind: "3",
      country: "",
      notes: "n/a",
    });
  });
});
