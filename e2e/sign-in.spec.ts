import { ANA, expect, SIGNED_OUT, test, type Page } from "./fixtures";
import { fillSignIn, makeCar, signInButton, signInOnScreen } from "./helpers";

const PAGES = [
  "/",
  "/pipeline",
  "/inventory",
  "/shipments",
  "/customers",
  "/suppliers",
  "/leads",
  "/settings",
  "/cars/1",
];
const API_ROUTES = ["/api/health", "/api/cars", "/api/me", "/api/docs", "/api/openapi.json"];
const UNAUTHORIZED = 401;
const REFUSED_TOKEN = "Bearer not-a-real-token";
const WRONG_DETAILS = "The email or password is wrong. Check both and try again.";
const UNREACHABLE = "Sign-in can't be reached. Check your internet connection and try again.";
const WAS_SIGNED_OUT = "You were signed out. Sign in to continue.";

const mainMenu = (page: Page) => page.getByRole("navigation", { name: "Main" });

test.describe("signed out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("every page shows the sign-in screen, and the API refuses", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      await expect(signInButton(page)).toBeVisible();
      await expect(mainMenu(page)).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(path);
    }
    for (const route of API_ROUTES) {
      expect((await page.request.get(route)).status(), route).toBe(UNAUTHORIZED);
    }
  });

  test("a wrong password is refused with a message", async ({ page }) => {
    await page.goto("/");
    await fillSignIn(page, ANA.email, "not-her-password");
    await expect(page.getByText(WRONG_DETAILS)).toBeVisible();
    await expect(mainMenu(page)).toHaveCount(0);
  });

  test("without a connection to the sign-in service, the message says so", async ({ page }) => {
    await page.route("**/auth/v1/token*", (route) => route.abort());
    await page.goto("/");
    await fillSignIn(page, ANA.email, ANA.password);
    await expect(page.getByText(UNREACHABLE)).toBeVisible();
  });

  test("signing in opens the page asked for and survives a reload", async ({ page, request }) => {
    const car = await makeCar(request, { model: "Asked For" });
    await page.goto(`/cars/${car.id}?tab=timeline`);
    await signInOnScreen(page, ANA);
    await expect(page).toHaveURL(new RegExp(`/cars/${car.id}\\?tab=timeline$`));
    await expect(page.getByRole("heading", { name: /Asked For/ })).toBeVisible();
    await expect(page.getByTestId("timeline-event").first()).toBeVisible();

    await page.reload();
    await expect(page.getByRole("heading", { name: /Asked For/ })).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
  });

  test("a refused token brings the sign-in screen back, and signing in returns to the page", async ({
    page,
    request,
  }) => {
    const car = await makeCar(request, { model: "Refused" });
    await page.goto(`/cars/${car.id}`);
    await signInOnScreen(page, ANA);
    await expect(page.getByRole("heading", { name: /Refused/ })).toBeVisible();

    await page.route("**/api/**", (route) =>
      route.continue({ headers: { ...route.request().headers(), authorization: REFUSED_TOKEN } }),
    );
    await page.getByRole("tab", { name: "Timeline" }).click();
    await expect(page.getByText(WAS_SIGNED_OUT)).toBeVisible();
    await expect(mainMenu(page)).toHaveCount(0);

    await page.unroute("**/api/**");
    await signInOnScreen(page, ANA);
    await expect(page).toHaveURL(new RegExp(`/cars/${car.id}(\\?|$)`));
    await expect(page.getByRole("heading", { name: /Refused/ })).toBeVisible();
    await expect(page.getByText(WAS_SIGNED_OUT)).toHaveCount(0);
  });
});
