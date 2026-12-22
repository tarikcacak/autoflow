import { screen } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./App", () => ({ App: () => <p>AutoFlow app</p> }));

describe("main", () => {
  it("mounts the app into the root element", async () => {
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    await act(async () => {
      await import("./main");
    });
    expect(screen.getByText("AutoFlow app").parentElement).toBe(root);
  });
});
