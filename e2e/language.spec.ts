import { expect, test, type Page } from "@playwright/test";
import { makeCar } from "./helpers";

const mainNav = (page: Page, name: string) => page.getByRole("navigation", { name });

test("English by default, German at once without a reload, kept after a reload", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const picker = page.getByRole("combobox", { name: "Language" });
  await expect(picker).toHaveValue("en");
  await expect(mainNav(page, "Main").getByRole("link", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByTestId("money-tied-up")).toContainText("€");

  await page.evaluate(() => ((window as unknown as { marker: string }).marker = "same page"));
  await picker.selectOption({ label: "Deutsch" });
  await expect(mainNav(page, "Hauptmenü").getByRole("link", { name: "Übersicht" })).toBeVisible();
  await expect(page.getByText("Wo die Autos sind")).toBeVisible();
  await expect(page.getByTestId("money-tied-up")).toContainText(/\d\s€/);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  expect(await page.evaluate(() => (window as unknown as { marker?: string }).marker)).toBe(
    "same page",
  );

  await page.reload();
  await expect(page.getByRole("combobox", { name: "Sprache" })).toHaveValue("de");
  await expect(mainNav(page, "Hauptmenü").getByRole("link", { name: "Bestand" })).toBeVisible();
});

test("Spanish works too, with the stage names from the server", async ({ page, request }) => {
  const car = await makeCar(request, { model: "Idioma" });
  await page.goto("/");
  await page.getByRole("combobox", { name: "Language" }).selectOption({ label: "Español" });
  await mainNav(page, "Principal").getByRole("link", { name: "Inventario" }).click();
  await expect(page.getByRole("heading", { name: "Inventario" })).toBeVisible();
  await page.goto(`/cars/${car.id}`);
  await expect(page.getByText("Búsqueda").first()).toBeVisible();
  await page.getByRole("combobox", { name: "Idioma" }).selectOption({ label: "English" });
  await expect(page.getByText("Sourcing").first()).toBeVisible();
});

test("a server error shows in the picked language", async ({ page, request }) => {
  const car = await makeCar(request, { model: "Doppelt" });
  const existing = (await (await request.get(`/api/cars/${car.id}`)).json()) as { vin: string };
  await page.goto("/");
  await page.getByRole("combobox", { name: "Language" }).selectOption({ label: "Deutsch" });
  await page.getByRole("button", { name: "Auto hinzufügen" }).click();
  const dialog = page.getByRole("dialog", { name: "Auto hinzufügen" });
  await dialog.getByLabel("Marke").fill("Volkswagen");
  await dialog.getByLabel("Modell").fill("Golf");
  await dialog.getByLabel("FIN").fill(existing.vin);
  await dialog.getByRole("button", { name: "Auto hinzufügen" }).click();
  await expect(dialog.getByText("Ein anderes Auto hat bereits diese FIN.")).toBeVisible();
});
