import { screen } from "@testing-library/react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

const { startAuth, followDeviceTheme } = vi.hoisted(() => ({
  startAuth: vi.fn(),
  followDeviceTheme: vi.fn(),
}));

vi.mock("./App", () => ({ App: () => <p>AutoFlow app</p> }));
vi.mock("./lib/auth", async (original) => ({ ...(await original<object>()), startAuth }));
vi.mock("./lib/theme", async (original) => ({
  ...(await original<object>()),
  followDeviceTheme,
}));

describe("main", () => {
  it("restores the sign-in, follows the device's theme and mounts the app into the root element", async () => {
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    await act(async () => {
      await import("./main");
    });
    expect(startAuth).toHaveBeenCalledOnce();
    expect(followDeviceTheme).toHaveBeenCalledOnce();
    expect(screen.getByText("AutoFlow app").parentElement).toBe(root);
  });
});
