import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { customer, makeCar, ok, openCar, supplier } from "./helpers";

const LEADS_ON_A_PAGE = 25;
const EARLIER_FOLLOW_UP = "2090-01-01";
const LAST_FOLLOW_UP = "2099-12-31";

const searchBox = (page: Page) =>
  page.getByRole("combobox", { name: "Search cars, shipments, people" });
const results = (page: Page) => page.getByRole("listbox", { name: "Search results" });

const isUpperCase = (letter: string) => letter === letter.toUpperCase();
const inWrongCase = (text: string) =>
  Array.from(text, (letter) =>
    isUpperCase(letter) ? letter.toLowerCase() : letter.toUpperCase(),
  ).join("");

async function searchFor(page: Page, text: string, shown: string) {
  await searchBox(page).fill(inWrongCase(text));
  const result = results(page).getByRole("option", { name: shown });
  await expect(result).toHaveCount(1);
  return result;
}

async function addLead(request: APIRequestContext, customerId: number, day: string, notes: string) {
  return ok(
    await request.post("/api/leads", {
      data: { customer_id: customerId, follow_up_on: day, notes },
    }),
  );
}

async function addLeadPastTheFirstPage(request: APIRequestContext, notes: string) {
  const buyer = await customer(request);
  for (let added = 0; added < LEADS_ON_A_PAGE; added++) {
    await addLead(request, buyer.id, EARLIER_FOLLOW_UP, "Earlier follow-up");
  }
  const lead = await addLead(request, buyer.id, LAST_FOLLOW_UP, notes);
  return { lead, buyer };
}

test("finds a car by make and model, and Enter opens it", async ({ page, request }) => {
  const car = await makeCar(request, { make: "Škoda", model: `Čarobni ${Date.now()}` });
  const { make, model } = await ok<{ make: string; model: string }>(
    await request.get(`/api/cars/${car.id}`),
  );
  await page.goto("/settings");
  await searchFor(page, `${make} ${model}`, model);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/cars/${car.id}$`));
  await expect(page.getByRole("heading", { name: model })).toBeVisible();
});

test("finds a dropped car, marked as dropped", async ({ page, request }) => {
  const model = `Dropout ${Date.now()}`;
  const car = await makeCar(request, { model });
  await ok(await request.post(`/api/cars/${car.id}/drop`, { data: { reason: "Too much rust" } }));
  await page.goto("/pipeline");
  const result = await searchFor(page, model, model);
  await expect(result).toContainText("Dropped");
  await result.click();
  await expect(page).toHaveURL(new RegExp(`/cars/${car.id}$`));
});

test("finds a shipment by its carrier", async ({ page, request }) => {
  const reference = `SR-${Date.now()}`;
  const carrier = `Müller Spedition ${Date.now()}`;
  const shipment = await ok(
    await request.post("/api/shipments", { data: { reference, carrier, mode: "truck" } }),
  );
  await page.goto("/customers");
  await (await searchFor(page, carrier, reference)).click();
  await expect(page).toHaveURL(new RegExp(`/shipments/${shipment.id}$`));
  await expect(page.getByRole("heading", { name: reference })).toBeVisible();
});

test("finds a customer by name", async ({ page, request }) => {
  const buyer = await customer(request, `Šejla Ibáñez ${Date.now()}`);
  await page.goto("/leads");
  await (await searchFor(page, buyer.name, buyer.name)).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${buyer.id}$`));
  await expect(page.getByRole("heading", { name: buyer.name })).toBeVisible();
});

test("finds a supplier by name", async ({ page, request }) => {
  const seller = await supplier(request);
  const car = await makeCar(request);
  await openCar(page, car.id);
  await (await searchFor(page, seller.name, seller.name)).click();
  await expect(page).toHaveURL(new RegExp(`/suppliers/${seller.id}$`));
  await expect(page.getByRole("heading", { name: seller.name })).toBeVisible();
});

test("finds a lead by its notes, and opens its form from past the first page", async ({
  page,
  request,
}) => {
  const notes = `Wants a seven-seater ${Date.now()}`;
  const { lead, buyer } = await addLeadPastTheFirstPage(request, notes);
  const firstPage = await ok<{ items: { id: number }[] }>(
    await request.get("/api/leads?sort=follow_up_on&order=asc"),
  );
  expect(firstPage.items.map((item) => item.id)).not.toContain(lead.id);

  await page.goto("/");
  await (await searchFor(page, notes, buyer.name)).click();
  await expect(page).toHaveURL(/\/leads/);
  const form = page.getByRole("dialog", { name: "Edit lead" });
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Notes")).toHaveValue(notes);
});

test("results are grouped by type, and no match says what was typed", async ({ page, request }) => {
  const name = `Grouped ${Date.now()}`;
  const buyer = await customer(request, name);
  await makeCar(request, { model: name });
  await addLead(request, buyer.id, LAST_FOLLOW_UP, "Any car");
  await page.goto("/inventory");
  await searchBox(page).fill(name);
  await expect(results(page).getByRole("group")).toHaveCount(3);
  for (const heading of ["Cars", "Customers", "Leads"]) {
    await expect(results(page).getByRole("group", { name: heading })).toBeVisible();
  }

  const unknown = `${name} nowhere`;
  await searchBox(page).fill(unknown);
  await expect(page.getByText(`Nothing matches “${unknown}”.`)).toBeVisible();
});
