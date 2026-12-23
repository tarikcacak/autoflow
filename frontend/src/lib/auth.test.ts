import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  LOGOUT_ROUTE,
  TEST_CONFIG,
  TEST_TOKEN,
  TOKEN_ROUTE,
  buildExpiredSession,
  buildSession,
  mockApi,
  reply,
  saveSession,
} from "../test/mock-api";
import {
  SESSION_STORAGE_KEY,
  accessToken,
  refuseSignIn,
  signIn,
  signOut,
  startAuth,
  useAuth,
} from "./auth";

const EMAIL = "ana@example.com";
const PASSWORD = "made-up";
const BAD_REQUEST = 400;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;
const NO_CONTENT = 204;
const NEW_TOKEN = "renewed-token";

const LOGGED_OUT = { [LOGOUT_ROUTE]: reply(NO_CONTENT) };

const buildRefusal = (status: number, code: string) =>
  reply(status, { code: status, error_code: code, msg: "Refused" });

const failToConnect = () => {
  throw new TypeError("Failed to fetch");
};

async function start(routes: Record<string, unknown> = {}) {
  const mock = mockApi({ ...LOGGED_OUT, ...routes });
  const { result } = renderHook(() => useAuth());
  await act(() => startAuth());
  return { mock, auth: result };
}

const savedSession = () => localStorage.getItem(SESSION_STORAGE_KEY);

describe("starting", () => {
  it("is signed out with nothing saved", async () => {
    const { auth } = await start();
    expect(auth.current).toEqual({ status: "signedOut", wasSignedOut: false });
    await expect(accessToken()).resolves.toBeNull();
  });

  it("restores a saved sign-in", async () => {
    saveSession();
    const { auth } = await start();
    expect(auth.current.status).toBe("signedIn");
    await expect(accessToken()).resolves.toBe(TEST_TOKEN);
  });

  it("renews an expired sign-in", async () => {
    saveSession(buildExpiredSession("renewable"));
    const { mock, auth } = await start({
      [TOKEN_ROUTE]: buildSession({ access_token: NEW_TOKEN }),
    });
    expect(auth.current.status).toBe("signedIn");
    await expect(accessToken()).resolves.toBe(NEW_TOKEN);
    expect(mock.callsTo("POST", "/auth/v1/token")[0].body).toMatchObject({
      refresh_token: "renewable",
    });
  });

  it("is signed out when the renewal is refused", async () => {
    saveSession(buildExpiredSession("revoked"));
    const { auth } = await start({
      [TOKEN_ROUTE]: buildRefusal(BAD_REQUEST, "refresh_token_not_found"),
    });
    expect(auth.current.status).toBe("signedOut");
    expect(savedSession()).toBeNull();
  });

  it("asks for the app's settings afresh, never from the browser's cache", async () => {
    vi.resetModules();
    const fresh = await import("./auth");
    mockApi({});
    await fresh.startAuth();
    expect(fetch).toHaveBeenCalledWith("/config.json", { cache: "no-store" });
  });

  it("keeps the sign-in when the app's settings can't be loaded, and tries again", async () => {
    vi.resetModules();
    const fresh = await import("./auth");
    saveSession();
    mockApi({ "GET /config.json": failToConnect });
    await fresh.startAuth();
    await expect(fresh.accessToken()).rejects.toThrow();
    mockApi({});
    await expect(fresh.accessToken()).resolves.toBe(TEST_TOKEN);
  });
});

describe("signing in", () => {
  it("sends the email and password with the publishable key and saves the sign-in", async () => {
    const { mock, auth } = await start({ [TOKEN_ROUTE]: buildSession() });
    let result;
    await act(async () => {
      result = await signIn(EMAIL, PASSWORD);
    });
    expect(result).toBe("ok");
    expect(auth.current).toEqual({ status: "signedIn", wasSignedOut: false });
    const [call] = mock.callsTo("POST", "/auth/v1/token");
    expect(call.query.get("grant_type")).toBe("password");
    expect(call.body).toMatchObject({ email: EMAIL, password: PASSWORD });
    expect(savedSession()).toContain(TEST_TOKEN);
    expect(savedSession()).not.toContain(TEST_CONFIG.supabase_publishable_key);
  });

  it.each([
    ["wrongDetails", buildRefusal(BAD_REQUEST, "invalid_credentials")],
    ["failed", buildRefusal(TOO_MANY_REQUESTS, "over_request_rate_limit")],
    ["unreachable", buildRefusal(SERVER_ERROR, "unexpected_failure")],
    ["unreachable", failToConnect],
  ])("answers %s and stays signed out", async (expected, route) => {
    const { auth } = await start({ [TOKEN_ROUTE]: route });
    await expect(signIn(EMAIL, PASSWORD)).resolves.toBe(expected);
    expect(auth.current.status).toBe("signedOut");
  });

  it("is unreachable while the app's settings can't be loaded", async () => {
    vi.resetModules();
    const fresh = await import("./auth");
    mockApi({ "GET /config.json": reply(SERVER_ERROR) });
    await expect(fresh.signIn(EMAIL, PASSWORD)).resolves.toBe("unreachable");
  });
});

describe("signing out", () => {
  it("forgets the sign-in and ends it at Supabase for this browser only", async () => {
    saveSession();
    const { mock, auth } = await start();
    await act(() => signOut());
    expect(auth.current).toEqual({ status: "signedOut", wasSignedOut: false });
    expect(savedSession()).toBeNull();
    await expect(accessToken()).resolves.toBeNull();
    expect(mock.callsTo("POST", "/auth/v1/logout")[0].query.get("scope")).toBe("local");
  });

  it("works without a connection", async () => {
    saveSession();
    const { auth } = await start({ [LOGOUT_ROUTE]: failToConnect });
    await act(() => signOut());
    expect(auth.current.status).toBe("signedOut");
    expect(savedSession()).toBeNull();
  });

  it("works when the app's settings never loaded", async () => {
    vi.resetModules();
    const fresh = await import("./auth");
    saveSession();
    mockApi({ "GET /config.json": failToConnect });
    await fresh.startAuth();
    await fresh.signOut();
    expect(savedSession()).toBeNull();
  });
});

describe("a refused sign-in", () => {
  it("is forgotten and says so", async () => {
    saveSession();
    const { auth } = await start();
    act(() => refuseSignIn());
    expect(auth.current).toEqual({ status: "signedOut", wasSignedOut: true });
    await waitFor(() => expect(savedSession()).toBeNull());
  });

  it("doesn't change a chosen sign-out", async () => {
    saveSession();
    const { auth } = await start();
    await act(() => signOut());
    act(() => refuseSignIn());
    expect(auth.current.wasSignedOut).toBe(false);
  });
});
