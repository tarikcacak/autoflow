import { ANA, expect, MARKO, SIGNED_OUT, test, type Page } from "./fixtures";
import { signInButton, signInOnScreen } from "./helpers";

const LIGHT_BACKGROUND = "rgb(240, 244, 245)";
const DARK_BACKGROUND = "rgb(4, 35, 46)";
const DARK_CLASS = /dark/;
const THEMES = ["Light", "Dark", "System"];

const menuButton = (page: Page) => page.getByRole("button", { name: "Your account" });
const menu = (page: Page) => page.getByRole("menu");
const theme = (page: Page, name: string) => menu(page).getByRole("menuitemradio", { name });
const signOutItem = (page: Page) => menu(page).getByRole("menuitem", { name: "Sign out" });

async function openMenu(page: Page) {
  await menuButton(page).click();
  await expect(menu(page)).toBeVisible();
}

async function pickTheme(page: Page, name: string) {
  await openMenu(page);
  await theme(page, name).click();
  await expect(menu(page)).toHaveCount(0);
}

async function expectPicked(page: Page, picked: string) {
  await openMenu(page);
  for (const name of THEMES) {
    await expect(theme(page, name)).toBeChecked({ checked: name === picked });
  }
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
}

async function expectLight(page: Page) {
  await expect(page.locator("html")).not.toHaveClass(DARK_CLASS);
  await expect(page.locator("body")).toHaveCSS("background-color", LIGHT_BACKGROUND);
  await expect(page.getByTestId("money-tied-up")).toBeVisible();
}

async function expectDark(page: Page) {
  await expect(page.locator("html")).toHaveClass(DARK_CLASS);
  await expect(page.locator("body")).toHaveCSS("background-color", DARK_BACKGROUND);
  await expect(page.getByTestId("money-tied-up")).toBeVisible();
}

test("the menu shows who is signed in", async ({ page }) => {
  await page.goto("/");
  await expect(menuButton(page)).toHaveText("AK");
  await openMenu(page);
  await expect(menu(page)).toContainText(ANA.name);
  await expect(menu(page)).toContainText(ANA.email);
});

test("light and dark both render, and the choice survives a reload", async ({ page }) => {
  await page.goto("/");
  await pickTheme(page, "Dark");
  await expectDark(page);
  await page.reload();
  await expectDark(page);
  await expectPicked(page, "Dark");

  await pickTheme(page, "Light");
  await expectLight(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expectLight(page);
  await expectPicked(page, "Light");
});

test("System is the default and follows the device at once", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expectLight(page);
  await expectPicked(page, "System");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectDark(page);

  await pickTheme(page, "Light");
  await expectLight(page);
  await pickTheme(page, "System");
  await expectDark(page);
  await page.emulateMedia({ colorScheme: "light" });
  await expectLight(page);
});

test("the menu works with the keyboard, and Escape closes it", async ({ page }) => {
  await page.goto("/");
  await menuButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(theme(page, "Light")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(theme(page, "Dark")).toBeFocused();
  await page.keyboard.press("Enter");
  await expectDark(page);

  await expect(menuButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(theme(page, "Light")).toBeFocused();
  await page.keyboard.press("End");
  await expect(signOutItem(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
});

test.describe("signing out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("returns to the sign-in screen, and the next person gets their own menu", async ({
    page,
  }) => {
    await page.goto("/customers");
    await signInOnScreen(page, ANA);
    await openMenu(page);
    await expect(menu(page)).toContainText(ANA.name);
    await signOutItem(page).click();
    await expect(signInButton(page)).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await page.reload();
    await expect(signInButton(page)).toBeVisible();

    await signInOnScreen(page, ANA);
    await openMenu(page);
    await signOutItem(page).click();
    await signInOnScreen(page, MARKO);
    await expect(page).toHaveURL(/\/customers$/);
    await expect(menuButton(page)).toHaveText("MI");
    await openMenu(page);
    await expect(menu(page)).toContainText(MARKO.name);
    await expect(menu(page)).toContainText(MARKO.email);
    await expect(menu(page)).not.toContainText(ANA.name);
  });
});
