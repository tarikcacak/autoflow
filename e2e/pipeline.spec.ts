import { expect, test, type Page } from "@playwright/test";
import { advance, makeCar, ok } from "./helpers";

async function dragTo(
  page: Page,
  from: ReturnType<Page["locator"]>,
  to: ReturnType<Page["locator"]>,
) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 40, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2, b.y + 60, { steps: 15 });
  await page.mouse.up();
}

test("move a car with its button, then drag it to the next lane; the timeline shows both", async ({
  page,
  request,
}) => {
  const car = await makeCar(request, { model: "Button Drag" });
  await page.goto("/pipeline?phase=buying");
  const card = page.getByTestId(`card-${car.id}`);
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Purchased" }).click();
  await expect(page.getByTestId("lane-purchased").getByTestId(`card-${car.id}`)).toBeVisible();

  await dragTo(page, page.getByTestId(`card-${car.id}`), page.getByTestId("lane-paid"));
  await expect(page.getByTestId("lane-paid").getByTestId(`card-${car.id}`)).toBeVisible();

  await page.goto(`/cars/${car.id}?tab=timeline`);
  const events = page.getByTestId("timeline-event");
  await expect(events).toHaveCount(3);
  await expect(events.nth(0)).toContainText("Purchased");
  await expect(events.nth(0)).toContainText("Paid");
  await expect(events.nth(1)).toContainText("Sourcing");
  await expect(events.nth(1)).toContainText("Purchased");
});

test("a skip is not offered, and dragging two lanes ahead does nothing", async ({
  page,
  request,
}) => {
  const car = await makeCar(request, { model: "No Skip" });
  await page.goto("/pipeline?phase=buying");
  const card = page.getByTestId(`card-${car.id}`);
  // Only one forward button, to the next stage. No back from Sourcing.
  await expect(card.getByRole("button", { name: "Purchased" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Paid" })).toHaveCount(0);
  await expect(card.getByText(/^Back to/)).toHaveCount(0);
  await dragTo(page, card, page.getByTestId("lane-paid"));
  await page.waitForTimeout(500);
  await expect(page.getByTestId("lane-sourcing").getByTestId(`card-${car.id}`)).toBeVisible();
  const fresh = await ok(await request.get(`/api/cars/${car.id}`));
  expect(fresh.stage).toBe("sourcing");
});

test("a car in a shipment offers no moves of its own", async ({ page, request }) => {
  const car = await makeCar(request, { model: "Locked" });
  await advance(request, car.id, "awaiting_pickup");
  const ship = await ok(
    await request.post("/api/shipments", { data: { reference: `LK-${car.id}`, mode: "truck" } }),
  );
  await ok(await request.post(`/api/shipments/${ship.id}/cars/${car.id}`));
  await page.goto("/pipeline?phase=shipping");
  const card = page.getByTestId(`card-${car.id}`);
  await expect(card.getByText("Moves with its shipment")).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(1); // only the car name link
  await page.goto(`/cars/${car.id}`);
  await expect(page.getByText(`In shipment LK-${car.id}`)).toBeVisible();
  await expect(page.getByTestId("primary-move")).toHaveCount(0);
});

test("reserve, sell, then cancel the sale: the car returns to Listed and the deposit outcome is shown", async ({
  page,
  request,
}) => {
  const car = await makeCar(request, { model: "Deal" });
  await advance(request, car.id, "listed");
  const cust = await ok(
    await request.post("/api/customers", { data: { name: `Selma Deal ${car.id}` } }),
  );

  await page.goto(`/cars/${car.id}`);
  await page.getByTestId("primary-move").click(); // Move to Reserved opens the form
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Customer").selectOption({ label: cust.name });
  await dialog.getByLabel("Deposit").fill("500");
  await dialog.getByRole("button", { name: "Reserve car" }).click();
  await expect(page.getByTestId("primary-move")).toHaveText(/Move to Sold/);

  await page.getByTestId("primary-move").click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(cust.name);
  await dialog.getByLabel("Sale price, including VAT").fill("14040");
  await dialog.getByLabel(/VAT on the sale/).fill("2040");
  await dialog.getByRole("button", { name: "Record sale" }).click();
  await expect(page.getByTestId("primary-move")).toHaveText(/Move to Delivered/);

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Cancel sale" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByText("Deposit kept").click();
  await dialog.getByRole("button", { name: "Cancel sale" }).click();

  await expect(page.getByTestId("primary-move")).toHaveText(/Move to Reserved/);
  await page.getByRole("tab", { name: "Sale" }).click();
  await expect(page.getByTestId("deposit-outcome")).toHaveText("Kept");
  await page.getByRole("tab", { name: "Timeline" }).click();
  await expect(page.getByTestId("timeline-event").first()).toContainText(
    "Sale cancelled, deposit kept.",
  );
});

test("marking a shipment in transit then arrived moves every car, which then move on their own", async ({
  page,
  request,
}) => {
  const cars = [
    await makeCar(request, { model: "Ship A" }),
    await makeCar(request, { model: "Ship B" }),
  ];
  for (const c of cars) await advance(request, c.id, "awaiting_pickup");
  const ship = await ok(
    await request.post("/api/shipments", {
      data: { reference: `MV-${cars[0].id}`, mode: "container" },
    }),
  );
  for (const c of cars) await ok(await request.post(`/api/shipments/${ship.id}/cars/${c.id}`));

  await page.goto("/pipeline?phase=shipping");
  const group = page.getByTestId(`shipment-MV-${cars[0].id}`);
  await group.getByRole("button", { name: "Mark in transit" }).click();
  await expect(
    page.getByTestId("lane-in_transit").getByTestId(`shipment-MV-${cars[0].id}`),
  ).toBeVisible();

  await page.goto(`/shipments/${ship.id}`);
  await page.getByTestId("shipment-next").click(); // Mark arrived
  await expect(page.getByTestId("shipment-cars").getByText("Arrived")).toHaveCount(2);

  await page.goto(`/cars/${cars[0].id}`);
  await page.getByTestId("primary-move").click(); // Move to Customs clearance
  await expect(page.getByTestId("primary-move")).toHaveText(/Move to Inspection/);
  expect((await ok(await request.get(`/api/cars/${cars[1].id}`))).stage).toBe("arrived");
});
