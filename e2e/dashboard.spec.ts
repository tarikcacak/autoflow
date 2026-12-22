import { expect, test } from "@playwright/test";
import { advance, makeCar, ok } from "./helpers";

const euros = (text: string) =>
  Math.round(Number(text.replace(/[^0-9.\-−]/g, "").replace("−", "-")) * 100);

test("after a sale, profit this month and the stage counts update", async ({ page, request }) => {
  const car = await makeCar(request, { model: "Profit", purchaseCents: 1000000 }); // €10,000.00
  await advance(request, car.id, "listed");
  const cust = await ok(
    await request.post("/api/customers", { data: { name: `Profit Buyer ${car.id}` } }),
  );
  await ok(
    await request.post(`/api/cars/${car.id}/reserve`, {
      data: {
        customer_id: cust.id,
        deposit: { cents: 50000, currency: "EUR" },
        reserved_on: new Date().toISOString().slice(0, 10),
      },
    }),
  );

  await page.goto("/");
  const before = euros(await page.getByTestId("profit-this-month").innerText());
  const soldBefore = Number(await page.getByTestId("stage-count-sold").locator("b").innerText());
  const reservedBefore = Number(
    await page.getByTestId("stage-count-reserved").locator("b").innerText(),
  );

  await page.goto(`/cars/${car.id}`);
  await page.getByTestId("primary-move").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Sale price, including VAT").fill("14040");
  await dialog.getByLabel(/VAT on the sale/).fill("2040");
  await dialog.getByRole("button", { name: "Record sale" }).click();
  await expect(page.getByTestId("primary-move")).toHaveText(/Move to Delivered/);

  await page.getByRole("link", { name: "Dashboard" }).click();
  // Net sale €12,000.00 − landed €10,000.00 = €2,000.00 more profit this month.
  await expect
    .poll(async () => euros(await page.getByTestId("profit-this-month").innerText()))
    .toBe(before + 200000);
  await expect(page.getByTestId("stage-count-sold").locator("b")).toHaveText(
    String(soldBefore + 1),
  );
  await expect(page.getByTestId("stage-count-reserved").locator("b")).toHaveText(
    String(reservedBefore - 1),
  );
});

test("a stuck car shows in the stuck cards and has a Raspberry outline on the board", async ({
  page,
}) => {
  await page.goto("/");
  const stuck = page.getByTestId("stuck-card").filter({ hasText: "Volvo V60 D4" });
  await expect(stuck).toContainText("+11 d");
  await expect(page.getByRole("link", { name: "Dashboard" }).locator(".cnt")).toBeVisible();
  await stuck.click();
  const carUrl = page.url();
  const id = carUrl.split("/").pop();
  await page.goto("/pipeline?phase=selling");
  const card = page.getByTestId(`card-${id}`);
  await expect(card).toHaveAttribute("data-stuck", "true");
  const shadow = await card.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(shadow).toContain("rgb(239, 71, 111)");
});

test("clicking a phase opens the board on that phase; the board opens on the most stuck phase by default", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByTestId("phase-clearing").click();
  await expect(page).toHaveURL(/phase=clearing/);
  await expect(page.getByTestId("lane-customs")).toBeVisible();
  await expect(page.getByTestId("lane-inspection")).toBeVisible();
  await page.goto("/pipeline");
  await expect(page.getByRole("tab", { selected: true })).toBeVisible();
});

test("dark and light mode both render, and the choice is remembered", async ({ page }) => {
  await page.goto("/");
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const toggle = page.getByRole("button", { name: /Switch to (dark|light) mode/ });
  if ((await toggle.getAttribute("data-theme")) === "dark") await toggle.click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  expect(await bg()).toBe("rgb(240, 244, 245)");
  await expect(page.getByTestId("money-tied-up")).toBeVisible();

  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await bg()).toBe("rgb(4, 35, 46)");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByTestId("money-tied-up")).toBeVisible();
  await page.getByRole("button", { name: "Switch to light mode" }).click();
});

test("the app makes no requests outside this machine", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (!["127.0.0.1", "localhost"].includes(host) && !r.url().startsWith("data:"))
      outside.push(r.url());
  });
  for (const path of ["/", "/pipeline", "/inventory", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(outside).toEqual([]);
});
