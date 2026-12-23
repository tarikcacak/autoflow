import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { startAuth } from "./lib/auth";
import { createQueryClient } from "./lib/queries";
import { buildDashboard } from "./test/builders";
import {
  LOGOUT_ROUTE,
  TEST_ME,
  TOKEN_ROUTE,
  apiError,
  buildSession,
  mockApi,
  reply,
  saveSession,
  type MockCall,
} from "./test/mock-api";

const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const UNAUTHORIZED = 401;
const NO_CONTENT = 204;
const TOTAL_CARS = 4;
const RETRY_DELAY_MS = 1;

const MARKO = {
  token: "marko-token",
  me: { id: 2, name: "Marko Ilić", email: "marko@example.com", initials: "MI" },
};

function recordTexts() {
  const texts = new Set<string>();
  const observer = new MutationObserver(() =>
    document.querySelectorAll("button").forEach((button) => texts.add(button.textContent)),
  );
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    observer.disconnect();
    return [...texts];
  };
}

async function openSignedOut(path: string) {
  window.history.pushState({}, "", path);
  await startAuth();
  const queryClient = createQueryClient(RETRY_DELAY_MS);
  return { ...render(<App queryClient={queryClient} />), queryClient, user: userEvent.setup() };
}

async function openAt(path: string) {
  saveSession();
  return openSignedOut(path);
}

const signInButton = () => screen.findByRole("button", { name: "Sign in" });

async function fillInAndSignIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "ana@example.com");
  await user.type(screen.getByLabelText("Password"), "made-up");
  await user.click(await signInButton());
}

describe("App", () => {
  beforeEach(() => {
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
  });

  it("retries a server error and then shows the dashboard", async () => {
    let attempts = 0;
    mockApi({
      "GET /dashboard": () => {
        attempts += 1;
        return attempts === 1
          ? apiError(SERVER_ERROR, "Busy")
          : buildDashboard({ total_cars: TOTAL_CARS });
      },
    });
    await openAt("/");
    expect(
      await screen.findByText(new RegExp(`${TOTAL_CARS} cars in the pipeline`)),
    ).toBeInTheDocument();
    expect(attempts).toBeGreaterThan(1);
  });

  it("does not retry a car that is not found", async () => {
    const mock = mockApi({
      "GET /dashboard": buildDashboard(),
      "GET /cars/999": apiError(NOT_FOUND, "That car doesn't exist."),
    });
    await openAt("/cars/999");
    expect(await screen.findByText("That car doesn't exist.")).toBeInTheDocument();
    expect(mock.callsTo("GET", "/cars/999")).toHaveLength(1);
  });

  it("shows the not found page for unknown addresses", async () => {
    mockApi({ "GET /dashboard": buildDashboard() });
    await openAt("/nowhere");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });
});

describe("App sign-in", () => {
  it.each(["/", "/cars/1", "/settings", "/nowhere"])(
    "shows only the sign-in screen at %s when signed out",
    async (path) => {
      const mock = mockApi({});
      await openSignedOut(path);
      expect(await signInButton()).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(mock.calls.filter((c) => c.path !== "/config.json")).toEqual([]);
    },
  );

  it("shows the page asked for after signing in", async () => {
    mockApi({
      [TOKEN_ROUTE]: buildSession(),
      "GET /dashboard": buildDashboard(),
      "GET /cars/999": apiError(NOT_FOUND, "That car doesn't exist."),
    });
    const { user } = await openSignedOut("/cars/999");
    await fillInAndSignIn(user);
    expect(await screen.findByText("That car doesn't exist.")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/cars/999");
  });

  it("asks again when the backend refuses, and returns to the same page", async () => {
    let refuse = true;
    mockApi({
      [TOKEN_ROUTE]: buildSession(),
      [LOGOUT_ROUTE]: reply(NO_CONTENT),
      "GET /dashboard": () => (refuse ? apiError(UNAUTHORIZED, "Sign in.") : buildDashboard()),
    });
    const { user } = await openAt("/nowhere");
    expect(
      await screen.findByText("You were signed out. Sign in to continue."),
    ).toBeInTheDocument();
    refuse = false;
    await fillInAndSignIn(user);
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });

  it("never shows the last person's name after someone else signs in", async () => {
    mockApi({
      [TOKEN_ROUTE]: buildSession({ access_token: MARKO.token }),
      [LOGOUT_ROUTE]: reply(NO_CONTENT),
      "GET /dashboard": buildDashboard(),
      "GET /me": ({ authorization }: MockCall) =>
        authorization === `Bearer ${MARKO.token}` ? MARKO.me : TEST_ME,
    });
    const { user } = await openAt("/");
    const menuButton = () => screen.findByRole("button", { name: "Your account" });
    expect(await within(await menuButton()).findByText(TEST_ME.initials)).toBeInTheDocument();
    await user.click(await menuButton());
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await signInButton();
    const shown = recordTexts();
    await fillInAndSignIn(user);
    expect(await within(await menuButton()).findByText(MARKO.me.initials)).toBeInTheDocument();
    expect(shown()).not.toContain(TEST_ME.initials);
  });

  it("signs out from the user menu and clears the loaded data", async () => {
    mockApi({ "GET /dashboard": buildDashboard(), [LOGOUT_ROUTE]: reply(NO_CONTENT) });
    const { queryClient, user } = await openAt("/");
    await waitFor(() => expect(queryClient.getQueryData(["dashboard"])).toBeDefined());
    await user.click(screen.getByRole("button", { name: "Your account" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    expect(await signInButton()).toBeInTheDocument();
    expect(screen.queryByText("You were signed out. Sign in to continue.")).not.toBeInTheDocument();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});
