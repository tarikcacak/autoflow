import { ANA, expect, test as base, type Page } from "./fixtures";
import { advance, makeCar, ok, openCar, signInOnScreen } from "./helpers";

type CarOnTheBoard = { id: number; model: string };

const FIRST_STAGE = "sourcing";
const HELP_QUESTION = "How do I add a car?";
const HELP_ANSWER = "Fill in the make and model.";
const EMPTY_LINE = "Ask about a car, a deal or how to do something.";
const UNREACHABLE = "The copilot can't be reached. Try again in a moment.";
const PHONE = { width: 390, height: 780 };
const LAPTOP_WIDTH = 1280;
const LAPTOP_HEIGHT = 800;
const SHORT_WINDOW_HEIGHT = 500;
const LONG_CONVERSATION = 6;
const MOSTLY_VISIBLE = 0.9;
const LANGUAGES = [
  {
    name: "Deutsch",
    question: "Ihre Frage",
    send: "Senden",
    newChat: "Neuer Chat",
    ask: (car: string) => `In welcher Stufe ist der ${car}?`,
    answer: (car: string) => `Der ${car} ist in Beschaffung.`,
  },
  {
    name: "Español",
    question: "Su pregunta",
    send: "Enviar",
    newChat: "Nuevo chat",
    ask: (car: string) => `¿En qué etapa está el ${car}?`,
    answer: (car: string) => `El ${car} está en Búsqueda.`,
  },
];

const button = (page: Page) => page.getByRole("button", { name: "Copilot" });
const chat = (page: Page) => page.getByRole("dialog", { name: "Copilot" });
const questionBox = (page: Page) => chat(page).getByRole("textbox");
const stageQuestion = (car: string) => `Which stage is the ${car} in?`;

async function ask(page: Page, question: string) {
  await questionBox(page).fill(question);
  await questionBox(page).press("Enter");
}

async function openWithAnAnswer(page: Page) {
  await page.goto("/");
  await button(page).click();
  await ask(page, HELP_QUESTION);
  await expect(chat(page).getByText(HELP_ANSWER)).toBeVisible();
}

async function expectEmpty(page: Page) {
  await expect(chat(page).getByText(EMPTY_LINE)).toBeVisible();
  await expect(chat(page).getByText(HELP_QUESTION)).toHaveCount(0);
}

const test = base.extend<{ car: CarOnTheBoard }>({
  car: async ({ request }, use) => {
    const model = `Copilot${Date.now()}`;
    const { id } = await makeCar(request, { model });
    await use({ id, model });
    const { stage } = await ok(await request.get(`/api/cars/${id}`));
    if (stage !== FIRST_STAGE) {
      await ok(await request.post(`/api/cars/${id}/move`, { data: { to_stage: FIRST_STAGE } }));
    }
    await ok(await request.post(`/api/cars/${id}/drop`, { data: { reason: "Test finished" } }));
  },
});

test("the copilot gives the stage that the car's page shows, also after a move", async ({
  page,
  request,
  car,
}) => {
  for (const stage of ["Sourcing", "Purchased"]) {
    await advance(request, car.id, stage.toLowerCase());
    await openCar(page, car.id);
    await expect(page.locator("main .badge", { hasText: stage }).first()).toBeVisible();
    await button(page).click();
    await ask(page, stageQuestion(car.model));
    await expect(chat(page).getByText(`The ${car.model} is in ${stage}.`)).toBeVisible();
  }
});

test("asking again in the same conversation gives the new stage", async ({
  page,
  request,
  car,
}) => {
  await page.goto("/");
  await button(page).click();
  await ask(page, stageQuestion(car.model));
  await expect(chat(page).getByText(`The ${car.model} is in Sourcing.`)).toBeVisible();
  await advance(request, car.id, "purchased");
  await ask(page, stageQuestion(car.model));
  await expect(chat(page).getByText(`The ${car.model} is in Purchased.`)).toBeVisible();
});

test("a click inside keeps the chat open, and a click outside closes it and still works", async ({
  page,
}) => {
  await openWithAnAnswer(page);
  await chat(page).getByText(HELP_ANSWER).click();
  await expect(chat(page)).toBeVisible();
  await page.getByRole("link", { name: "Inventory" }).click();
  await expect(chat(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
  await button(page).click();
  await expect(chat(page).getByText(HELP_QUESTION)).toBeVisible();
  await expect(chat(page).getByText(HELP_ANSWER)).toBeVisible();
});

for (const height of [SHORT_WINDOW_HEIGHT, LAPTOP_HEIGHT]) {
  test(`a long conversation reopens at its newest message in a window ${height} px high`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: LAPTOP_WIDTH, height });
    await openWithAnAnswer(page);
    const answers = chat(page).getByText(HELP_ANSWER);
    for (let count = 2; count <= LONG_CONVERSATION; count += 1) {
      await ask(page, HELP_QUESTION);
      await expect(answers).toHaveCount(count);
    }
    await expect(answers.last()).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(chat(page)).toHaveCount(0);
    await button(page).click();
    await expect(answers.last()).toBeInViewport({ ratio: MOSTLY_VISIBLE });
    await expect(answers.first()).not.toBeInViewport();
  });
}

test("New chat and a reload each empty the conversation", async ({ page }) => {
  await openWithAnAnswer(page);
  await chat(page).getByRole("button", { name: "New chat" }).click();
  await expectEmpty(page);
  await openWithAnAnswer(page);
  await page.reload();
  await button(page).click();
  await expectEmpty(page);
});

test("signing out empties the conversation", async ({ page }) => {
  await openWithAnAnswer(page);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Your account" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signInOnScreen(page, ANA);
  await button(page).click();
  await expectEmpty(page);
});

test("a failure keeps the question, and Try again answers it", async ({ page }) => {
  const question = `${HELP_QUESTION} ${Date.now()} [fail once]`;
  await page.goto("/");
  await button(page).click();
  await ask(page, question);
  await expect(chat(page).getByRole("alert")).toContainText(UNREACHABLE);
  await expect(chat(page).getByText(question)).toBeVisible();
  await chat(page).getByRole("button", { name: "Try again" }).click();
  await expect(chat(page).getByText(HELP_ANSWER)).toBeVisible();
  await expect(chat(page).getByRole("alert")).toHaveCount(0);
});

test("on a phone the chat fills the screen and its close button works", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openWithAnAnswer(page);
  await expect
    .poll(() => chat(page).boundingBox())
    .toEqual({ x: 0, y: 0, width: PHONE.width, height: PHONE.height });
  await chat(page).getByRole("button", { name: "Close" }).click();
  await expect(chat(page)).toHaveCount(0);
  await expect(button(page)).toBeVisible();
});

for (const language of LANGUAGES) {
  test(`the chat is in ${language.name} when that is picked`, async ({ page, car }) => {
    await page.goto("/");
    await page.getByRole("combobox", { name: "Language" }).selectOption({ label: language.name });
    await button(page).click();
    await expect(chat(page).getByRole("button", { name: language.newChat })).toBeVisible();
    await chat(page)
      .getByRole("textbox", { name: language.question })
      .fill(language.ask(car.model));
    await chat(page).getByRole("button", { name: language.send }).click();
    await expect(chat(page).getByText(language.answer(car.model))).toBeVisible();
  });
}
