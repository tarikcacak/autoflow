import { expect, test } from "@playwright/test";

test("inventory filters and sorting work and survive a reload", async ({ page }) => {
  await page.goto("/inventory");
  await expect(page.getByTestId("inventory-row").first()).toBeVisible();

  await page.getByLabel("Make", { exact: true }).selectOption("BMW");
  await page.getByRole("button", { name: "Stuck only" }).click();
  await expect(page).toHaveURL(/make=BMW/);
  await expect(page).toHaveURL(/stuck=1/);
  const rows = page.getByTestId("inventory-row");
  await expect(rows).toHaveCount(2); // BMW X3 (in transit) and BMW 520d (reconditioning) are stuck in the sample data
  await expect(rows.first()).toContainText("BMW");

  await page.getByRole("button", { name: "Stuck only" }).click();
  await page.getByRole("columnheader", { name: /Year/ }).getByRole("button").click();
  await page.getByRole("columnheader", { name: /Year/ }).getByRole("button").click(); // descending
  await expect(page).toHaveURL(/sort=year/);
  await expect(page).toHaveURL(/order=desc/);
  const years = async () =>
    (await rows.allInnerTexts()).map((t) => Number(t.match(/\b(19|20)\d{2}\b/)![0]));
  await expect.poll(years).toEqual([...(await years())].sort((a, b) => b - a));
  const before = await rows.allInnerTexts();

  await page.reload();
  await expect(page.getByLabel("Make", { exact: true })).toHaveValue("BMW");
  await expect(page.getByRole("columnheader", { name: /Year/ })).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await expect.poll(() => rows.allInnerTexts()).toEqual(before);

  await page.getByRole("button", { name: "Customs clearance" }).click();
  await expect(page).toHaveURL(/stage=customs/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/make=/);
});
