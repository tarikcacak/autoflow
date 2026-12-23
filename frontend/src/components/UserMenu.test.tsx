import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { i18n } from "../i18n";
import { signOut } from "../lib/auth";
import { THEME_STORAGE_KEY } from "../lib/theme";
import { TEST_ME, apiError, mockApi } from "../test/mock-api";
import { renderWithApp } from "../test/render";
import { UserMenu } from "./UserMenu";

vi.mock("../lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/auth")>()),
  signOut: vi.fn(),
}));

const SERVER_ERROR = 500;
const page = document.documentElement;

const setup = (me: unknown = TEST_ME) => {
  mockApi({ "GET /me": me });
  return renderWithApp(<UserMenu />);
};

const menuButton = () => screen.getByRole("button", { name: "Your account" });
const themeItem = (name: string) => screen.getByRole("menuitemradio", { name });

async function openMenu(me?: unknown) {
  const view = setup(me);
  await waitFor(() => expect(menuButton()).not.toBeEmptyDOMElement());
  await view.user.click(menuButton());
  return { ...view, menu: screen.getByRole("menu") };
}

beforeEach(() => {
  vi.mocked(signOut).mockReset();
  localStorage.removeItem(THEME_STORAGE_KEY);
  page.classList.remove("dark");
});

describe("the person", () => {
  it("shows the initials on the button, and the name above the email", async () => {
    const { menu } = await openMenu();
    expect(screen.getByRole("button", { hidden: true })).toHaveTextContent(TEST_ME.initials);
    const name = within(menu).getByText("Ana Kovač");
    const email = within(menu).getByText(TEST_ME.email);
    expect(name.compareDocumentPosition(email)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the email once when there is no display name", async () => {
    const { menu } = await openMenu({ ...TEST_ME, name: null, initials: "A" });
    expect(within(menu).getAllByText(TEST_ME.email)).toHaveLength(1);
  });

  it("still offers signing out while the person is loading", async () => {
    const { user } = setup(() => new Promise(() => {}));
    await user.click(menuButton());
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("still offers signing out when the person can't be loaded", async () => {
    const { user } = await openMenu(() => apiError(SERVER_ERROR, "Something went wrong"));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
  });
});

describe("the theme", () => {
  it("lists the three themes, with System checked when nothing is saved", async () => {
    await openMenu();
    const themes = screen.getByRole("group", { name: "Theme" });
    expect(
      within(themes)
        .getAllByRole("menuitemradio")
        .map((item) => item.textContent),
    ).toEqual(["Light", "Dark", "System"]);
    expect(themeItem("System")).toBeChecked();
    expect(themeItem("Light")).not.toBeChecked();
    expect(themeItem("Dark")).not.toBeChecked();
  });

  it("changes the page at once and moves the check mark", async () => {
    const { user } = await openMenu();
    await user.click(themeItem("Dark"));
    expect(page).toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    await user.click(menuButton());
    expect(themeItem("Dark")).toBeChecked();
    expect(themeItem("Dark").querySelector("svg")).toBeInTheDocument();
    expect(themeItem("System").querySelector("svg")).not.toBeInTheDocument();
  });

  it("starts from the saved choice", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    await openMenu();
    expect(themeItem("Light")).toBeChecked();
  });

  it("goes back to the device's theme with System", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    page.classList.add("dark");
    const { user } = await openMenu();
    await user.click(themeItem("System"));
    expect(page).not.toHaveClass("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
  });
});

describe("the keyboard", () => {
  it("opens the menu, picks a theme and returns to the button", async () => {
    const { user } = setup();
    await user.tab();
    expect(menuButton()).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(themeItem("Light")).toHaveFocus();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(page).toHaveClass("dark");
    await waitFor(() => expect(menuButton()).toHaveFocus());
  });

  it("reaches Sign out", async () => {
    const { user } = setup();
    await user.tab();
    await user.keyboard("{Enter}{End}{Enter}");
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("closes with Escape and changes nothing", async () => {
    const { user } = await openMenu();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(menuButton()).toHaveFocus();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("the language", () => {
  it.each([
    ["de", "Ihr Konto", ["Hell", "Dunkel", "System"], "Abmelden"],
    ["es", "Su cuenta", ["Claro", "Oscuro", "Sistema"], "Cerrar sesión"],
  ])("shows the menu in %s", async (language, label, themes, signOutLabel) => {
    await i18n.changeLanguage(language);
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: label }));
    expect(screen.getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual(themes);
    expect(screen.getByRole("menuitem", { name: signOutLabel })).toBeInTheDocument();
  });
});
