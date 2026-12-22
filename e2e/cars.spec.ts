import { expect, test } from "@playwright/test";
import { randomVin, supplier } from "./helpers";

test("add a car with its purchase cost in six fields, then find it by VIN", async ({
  page,
  request,
}) => {
  const sup = await supplier(request);
  const vin = randomVin("TMB");
  await page.goto("/");
  await page.getByRole("button", { name: "Add car" }).click();
  const dialog = page.getByRole("dialog", { name: "Add car" });
  // The six fields: make, model, year, supplier, VIN, purchase cost.
  await dialog.getByLabel("Make").fill("Škoda");
  await dialog.getByLabel("Model").fill("Fabia Combi");
  await dialog.getByLabel("Year").fill("2021");
  await dialog.getByLabel("Supplier").selectOption({ label: sup.name });
  await dialog.getByLabel("VIN").fill(vin.toLowerCase());
  await dialog.getByLabel("Purchase cost (optional)").fill("9,850.00");
  await expect(dialog.locator("input, select").filter({ visible: true })).toHaveCount(7); // 6 fields + currency, which keeps its default
  await dialog.getByRole("button", { name: "Add car" }).click();

  // Lands on the new car, in Sourcing, with its landed cost.
  await expect(page.getByRole("heading", { name: /Škoda Fabia Combi/ })).toBeVisible();
  await expect(page.getByTestId("car-vin")).toHaveText(vin);
  await page.getByRole("tab", { name: "Costs and profit" }).click();
  await expect(page.getByTestId("landed-cost")).toHaveText("€9,850.00");

  // Find it from another page by VIN: type, then Enter (two interactions).
  await page.goto("/inventory");
  await page.getByRole("combobox", { name: /Search cars/ }).fill(vin.slice(-8));
  await expect(page.getByRole("option").first()).toContainText("Fabia Combi");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/cars\/\d+$/);
  await expect(page.getByTestId("car-vin")).toHaveText(vin);
});

test("the add car form explains what is wrong", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Add car" }).click();
  const dialog = page.getByRole("dialog", { name: "Add car" });
  await dialog.getByLabel("VIN").fill("WVWZZZ1KZAW12345O");
  await dialog.getByRole("button", { name: "Add car" }).click();
  await expect(dialog.getByText("Enter the make.")).toBeVisible();
  await expect(
    dialog.getByText("A VIN has 17 letters and digits, without I, O or Q."),
  ).toBeVisible();
  await dialog.getByLabel("Currency").selectOption("BAM");
  await expect(dialog.getByText("1.95583 KM = €1")).toBeVisible();
});
