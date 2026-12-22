import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./Toast";

const INFO_DURATION_MS = 3500;
const ERROR_DURATION_MS = 7000;

function Trigger({ text, kind }: { text: string; kind?: "info" | "error" }) {
  const toast = useToast();
  return <button onClick={() => toast(text, kind)}>Show</button>;
}

function showToast(text: string, kind?: "info" | "error") {
  render(
    <ToastProvider>
      <Trigger text={text} kind={kind} />
    </ToastProvider>,
  );
  act(() => screen.getByRole("button", { name: "Show" }).click());
}

describe("Toast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows an info toast and hides it after a while", () => {
    showToast("Saved.");
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByText("Saved.")).not.toHaveClass("error");
    act(() => vi.advanceTimersByTime(INFO_DURATION_MS));
    expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
  });

  it("keeps an error toast on screen longer", () => {
    showToast("Car is locked.", "error");
    expect(screen.getByText("Car is locked.")).toHaveClass("toast", "error");
    act(() => vi.advanceTimersByTime(INFO_DURATION_MS));
    expect(screen.getByText("Car is locked.")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(ERROR_DURATION_MS - INFO_DURATION_MS));
    expect(screen.queryByText("Car is locked.")).not.toBeInTheDocument();
  });

  it("does nothing outside a provider", () => {
    render(<Trigger text="Lost" />);
    act(() => screen.getByRole("button", { name: "Show" }).click());
    expect(screen.queryByText("Lost")).not.toBeInTheDocument();
  });
});
