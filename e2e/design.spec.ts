import { expect, test } from "./fixtures";
import { customer, ok } from "./helpers";

// Measurements taken from the chosen mockup (docs/mockups/autoflow-final.html) at 1440 x 900.

const box = async (page: import("./fixtures").Page, selector: string) =>
  (await page.locator(selector).first().boundingBox())!;

test("the shell keeps the mockup's sizes: 16px root, 28/36px page padding, 38px nav items", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("money-tied-up")).toBeVisible();
  const sizes = await page.evaluate(() => ({
    root: getComputedStyle(document.documentElement).fontSize,
    body: getComputedStyle(document.body).fontSize,
    padding: getComputedStyle(document.querySelector("main")!).padding,
  }));
  expect(sizes).toEqual({ root: "16px", body: "14px", padding: "28px 36px" });
  expect(Math.round((await box(page, "nav a")).height)).toBe(38);
  const money = await box(page, "section.panel >> nth=1");
  expect(Math.abs(money.height - 137)).toBeLessThanOrEqual(2);
});

test("pipeline lanes reach the bottom of the window, with 41px phase tabs", async ({ page }) => {
  await page.goto("/pipeline?phase=shipping");
  await expect(page.locator("[data-testid^=lane-]").first()).toBeVisible();
  const lane = await box(page, "[data-testid^=lane-]");
  expect(Math.round(lane.y + lane.height)).toBe(900 - 28);
  const tab = await box(page, "[role=tab][aria-selected=true]");
  expect(Math.abs(tab.height - 41)).toBeLessThanOrEqual(1); // text line heights land on sub-pixels
});

test("a follow-up without a car shows its note instead of a placeholder", async ({
  page,
  request,
}) => {
  const c = await customer(request, `Design Lead ${Date.now()}`);
  const today = new Date().toISOString().slice(0, 10);
  await ok(
    await request.post("/api/leads", {
      data: { customer_id: c.id, follow_up_on: today, notes: "Any estate under €20,000" },
    }),
  );
  await page.goto("/");
  const row = page.locator("[aria-labelledby=fu-h] a", { hasText: c.name });
  await expect(row).toContainText("Any estate under €20,000");
  await expect(page.getByText("No car picked yet")).toHaveCount(0);
});

const SMALL_LAPTOP = { width: 1280, height: 800 };
const MAIN_PAGES = [
  "/",
  "/inventory",
  "/pipeline",
  "/shipments",
  "/customers",
  "/leads",
  "/suppliers",
  "/settings",
];

for (const language of ["English", "Deutsch", "Español"]) {
  test(`the header stays on one row at 1280 px in ${language}`, async ({ page }) => {
    await page.setViewportSize(SMALL_LAPTOP);
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption({ label: language });
    for (const path of MAIN_PAGES) {
      await page.goto(path);
      const title = await box(page, ".page-title");
      const lastButton = await box(page, ".page-header > :last-child");
      expect(lastButton.y, path).toBeLessThan(title.y + title.height);
      expect(lastButton.x, path).toBeGreaterThan(title.x + title.width);
      expect(lastButton.x + lastButton.width, path).toBeLessThanOrEqual(SMALL_LAPTOP.width);
    }
  });
}
