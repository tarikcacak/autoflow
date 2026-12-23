import {
  test as base,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";
import {
  ANA,
  E2E_AUTH_PORT,
  PASSWORD_SIGN_IN_PATH,
  PEOPLE,
  standInUrl,
  type Person,
} from "./auth-stand-in";
import { signInOnScreen } from "./helpers";

export { ANA, MARKO, type Person } from "./auth-stand-in";
export { expect, type Page } from "@playwright/test";

type SavedState = Exclude<BrowserContextOptions["storageState"], string | undefined>;
type SignIn = { state: SavedState; authorization: string };
type SignIns = Map<string, SignIn>;

type PersonFixtures = {
  pageOf: (person: Person) => Promise<Page>;
  requestOf: (person: Person) => Promise<APIRequestContext>;
};
type WorkerFixtures = { signIns: SignIns };

const SIGN_IN_MARK = "refresh_token";
export const SIGNED_OUT: SavedState = { cookies: [], origins: [] };

function onlySignIn(state: SavedState): SavedState {
  const origins = state.origins.map((origin) => ({
    ...origin,
    localStorage: origin.localStorage.filter((item) => item.value.includes(SIGN_IN_MARK)),
  }));
  return { cookies: [], origins };
}

async function signedInState(browser: Browser, baseURL: string, person: Person) {
  const context = await browser.newContext({ baseURL, storageState: SIGNED_OUT });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await signInOnScreen(page, person);
    return onlySignIn(await context.storageState());
  } finally {
    await context.close();
  }
}

async function authorizationOf(person: Person): Promise<string> {
  const response = await fetch(`${standInUrl(E2E_AUTH_PORT)}${PASSWORD_SIGN_IN_PATH}`, {
    method: "POST",
    body: JSON.stringify({ email: person.email, password: person.password }),
  });
  const { access_token } = (await response.json()) as { access_token: string };
  return `Bearer ${access_token}`;
}

function signInOf(signIns: SignIns, person: Person): SignIn {
  const signIn = signIns.get(person.id);
  if (!signIn) throw new Error(`${person.name} isn't one of the stand-in's people.`);
  return signIn;
}

export const test = base.extend<PersonFixtures, WorkerFixtures>({
  signIns: [
    async ({ browser }, use, workerInfo) => {
      const baseURL = workerInfo.project.use.baseURL ?? "";
      const signIns: SignIns = new Map();
      for (const person of PEOPLE) {
        signIns.set(person.id, {
          state: await signedInState(browser, baseURL, person),
          authorization: await authorizationOf(person),
        });
      }
      await use(signIns);
    },
    { scope: "worker" },
  ],

  storageState: async ({ signIns }, use) => {
    await use(signInOf(signIns, ANA).state);
  },

  pageOf: async ({ browser, baseURL, viewport, signIns }, use) => {
    const contexts: Awaited<ReturnType<Browser["newContext"]>>[] = [];
    await use(async (person) => {
      const { state } = signInOf(signIns, person);
      const context = await browser.newContext({ baseURL, viewport, storageState: state });
      contexts.push(context);
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },

  requestOf: async ({ playwright, baseURL, signIns }, use) => {
    const requests: APIRequestContext[] = [];
    await use(async (person) => {
      const { authorization } = signInOf(signIns, person);
      const request = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: { Authorization: authorization },
      });
      requests.push(request);
      return request;
    });
    for (const request of requests) await request.dispose();
  },

  request: async ({ requestOf }, use) => {
    await use(await requestOf(ANA));
  },
});
