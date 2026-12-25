import { expect, type APIRequestContext, type Page } from "@playwright/test";
import type { Person } from "./auth-stand-in";

const VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
export const randomVin = (prefix = "WVW") =>
  prefix +
  Array.from(
    { length: 17 - prefix.length },
    () => VIN_CHARS[Math.floor(Math.random() * VIN_CHARS.length)],
  ).join("");

const unique = () => Math.random().toString(36).slice(2, 7).toUpperCase();

export type ApiRecord = { id: number; name: string; stage: string };

export async function ok<T = ApiRecord>(
  resp: Awaited<ReturnType<APIRequestContext["get"]>>,
): Promise<T> {
  expect(resp.ok(), await resp.text()).toBeTruthy();
  return resp.status() === 204 ? (undefined as T) : ((await resp.json()) as T);
}

export async function supplier(api: APIRequestContext) {
  return ok(
    await api.post("/api/suppliers", {
      data: { name: `E2E Supplier ${unique()}`, kind: "dealer" },
    }),
  );
}

export async function customer(api: APIRequestContext, name = `E2E Customer ${unique()}`) {
  return ok(await api.post("/api/customers", { data: { name } }));
}

/** A car made through the API, with a purchase cost so it can move past Purchased. */
export async function makeCar(
  api: APIRequestContext,
  opts: { make?: string; model?: string; purchaseCents?: number } = {},
) {
  const sup = await supplier(api);
  return ok(
    await api.post("/api/cars", {
      data: {
        make: opts.make ?? "Testmobil",
        model: opts.model ?? `M${unique()}`,
        year: 2020,
        supplier_id: sup.id,
        vin: randomVin(),
        purchase_cost: { cents: opts.purchaseCents ?? 1000000, currency: "EUR" },
      },
    }),
  );
}

const ORDER = [
  "sourcing",
  "purchased",
  "paid",
  "awaiting_pickup",
  "in_transit",
  "arrived",
  "customs",
  "inspection",
  "reconditioning",
  "listed",
  "reserved",
  "sold",
  "delivered",
];

/** Walk a car forward through the API (only through stages that need no form). */
export async function advance(api: APIRequestContext, carId: number, to: string) {
  let car = await ok(await api.get(`/api/cars/${carId}`));
  while (car.stage !== to) {
    const next = ORDER[ORDER.indexOf(car.stage) + 1];
    car = await ok(await api.post(`/api/cars/${carId}/move`, { data: { to_stage: next } }));
  }
  return car;
}

export async function openCar(page: Page, id: number, tab?: string) {
  await page.goto(`/cars/${id}${tab ? `?tab=${tab}` : ""}`);
}

export const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in" });

export async function fillSignIn(page: Page, email: string, password: string) {
  const emailBox = page.getByLabel("Email");
  await expect(emailBox).toBeFocused();
  await emailBox.fill(email);
  await page.getByLabel("Password").fill(password);
  await signInButton(page).click();
}

export async function signInOnScreen(page: Page, person: Person) {
  await fillSignIn(page, person.email, person.password);
  await expect(page.getByRole("button", { name: "Add car" })).toBeVisible();
}
