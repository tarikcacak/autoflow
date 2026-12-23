import { ANA, expect, MARKO, test } from "./fixtures";
import { makeCar, ok, openCar } from "./helpers";

const PHOTO = {
  name: "front.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64",
  ),
};

type StoredFile = { url: string };
const UNAUTHORIZED = 401;

test("two people work on the same car, and each name shows on what they did", async ({
  page,
  pageOf,
  request,
}) => {
  const car = await makeCar(request, { model: "Shared" });
  await openCar(page, car.id);
  const authors = page.getByTestId("record-authors").first();
  await expect(authors).toContainText(`Added by ${ANA.name}`);
  await expect(authors).toContainText(`Last changed by ${ANA.name}`);

  const markosPage = await pageOf(MARKO);
  await openCar(markosPage, car.id);
  await markosPage.getByTestId("primary-move").click();
  await expect(markosPage.getByTestId("primary-move")).toHaveText(/Move to Paid/);

  await page.reload();
  await expect(authors).toContainText(`Added by ${ANA.name}`);
  await expect(authors).toContainText(`Last changed by ${MARKO.name}`);

  await openCar(page, car.id, "timeline");
  const events = page.getByTestId("timeline-event");
  await expect(events.nth(0)).toContainText(MARKO.name);
  await expect(events.nth(1)).toContainText(ANA.name);
});

test("an uploaded photo opens signed in, and its address refuses without a sign-in", async ({
  page,
  request,
  playwright,
  baseURL,
}) => {
  const car = await makeCar(request, { model: "Photo" });
  await openCar(page, car.id, "documents");
  await page.getByTestId("file-input").setInputFiles(PHOTO);
  const photo = page.getByRole("img", { name: PHOTO.name });
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  const [stored] = await ok<StoredFile[]>(await request.get(`/api/cars/${car.id}/documents`));
  const opened = await request.get(stored.url);
  expect(opened.headers()["content-type"]).toBe(PHOTO.mimeType);
  expect(await opened.body()).toEqual(PHOTO.buffer);

  const signedOut = await playwright.request.newContext({ baseURL });
  expect((await signedOut.get(stored.url)).status()).toBe(UNAUTHORIZED);
  await signedOut.dispose();
});
