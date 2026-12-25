import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TEST_TOKEN, apiError, fileReply, mockApi, reply, saveSession } from "../test/mock-api";
import { api, ApiError, buildQuery } from "./api";
import { startAuth, useAuth } from "./auth";

const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const UNAUTHORIZED = 401;
const UNAVAILABLE = 503;
const UNPROCESSABLE = 422;
const NO_CONTENT = 204;
const OFFLINE_MESSAGE = "AutoFlow can't be reached. Check your internet connection and try again.";

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (e) {
    if (e instanceof ApiError) return e;
  }
  throw new Error("Expected an ApiError");
}

describe("buildQuery", () => {
  it("returns nothing without params", () => {
    expect(buildQuery()).toBe("");
  });

  it("skips empty values and repeats array values", () => {
    expect(
      buildQuery({ q: "golf", page: 2, empty: "", none: null, off: false, ids: [1, 2], on: true }),
    ).toBe("?q=golf&page=2&ids=1&ids=2&on=true");
  });

  it("returns nothing when every value is empty", () => {
    expect(buildQuery({ q: "", missing: undefined })).toBe("");
  });
});

describe("api", () => {
  it("gets JSON with the query string", async () => {
    const mock = mockApi({ "GET /cars": { items: [] } });
    await expect(api.get("/cars", { q: "bmw" })).resolves.toEqual({ items: [] });
    expect(mock.callsTo("GET", "/cars")[0].query.get("q")).toBe("bmw");
  });

  it("posts an empty object when no body is given", async () => {
    const mock = mockApi({ "POST /backup": { ok: true } });
    await api.post("/backup");
    expect(mock.callsTo("POST", "/backup")[0].body).toEqual({});
  });

  it("patches with a JSON body", async () => {
    const mock = mockApi({ "PATCH /cars/1": { id: 1 } });
    await api.patch("/cars/1", { notes: "Clean" });
    expect(mock.callsTo("PATCH", "/cars/1")[0].body).toEqual({ notes: "Clean" });
  });

  it("returns nothing for a 204 reply", async () => {
    mockApi({ "DELETE /cars/1": reply(NO_CONTENT) });
    await expect(api.del("/cars/1")).resolves.toBeUndefined();
  });

  it("uploads a file as form data", async () => {
    const mock = mockApi({ "POST /cars/1/documents": { id: 3 } });
    const file = new File(["pdf"], "invoice.pdf");
    await api.upload("/cars/1/documents", file);
    const body = mock.callsTo("POST", "/cars/1/documents")[0].body as FormData;
    expect(body.get("file")).toBeInstanceOf(File);
  });

  it("loads a file with its own type", async () => {
    mockApi({ "GET /documents/1/file": fileReply("content", "application/pdf") });
    const file = await api.file("/documents/1/file");
    expect(file.type).toBe("application/pdf");
    await expect(file.text()).resolves.toBe("content");
  });

  it("turns a refused file into an ApiError", async () => {
    mockApi({ "GET /documents/1/file": apiError(NOT_FOUND, "That file is gone.") });
    const error = await caught(api.file("/documents/1/file"));
    expect(error).toMatchObject({ status: NOT_FOUND, message: "That file is gone." });
  });

  it("turns an error reply into an ApiError with its fields", async () => {
    mockApi({ "POST /cars": apiError(UNPROCESSABLE, "Check the form.", { vin: "Bad VIN" }) });
    const error = await caught(api.post("/cars", {}));
    expect(error).toMatchObject({
      status: UNPROCESSABLE,
      code: "error",
      message: "Check the form.",
      fields: { vin: "Bad VIN" },
    });
  });

  it("describes an error reply that has no JSON body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("oops", { status: SERVER_ERROR })),
    );
    const error = await caught(api.get("/cars"));
    expect(error).toMatchObject({
      status: SERVER_ERROR,
      code: "error",
      message: `The server answered ${SERVER_ERROR}.`,
      fields: {},
    });
  });

  it("reports the server as unreachable when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const error = await caught(api.get("/cars"));
    expect(error).toMatchObject({ status: 0, code: "offline", message: OFFLINE_MESSAGE });
  });

  it("does not call a cancelled request unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_, reject) =>
            init.signal!.addEventListener("abort", () => reject(init.signal!.reason)),
          ),
      ),
    );
    const cancel = new AbortController();
    const request = api.post("/copilot", {}, cancel.signal);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    cancel.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("api when signed in", () => {
  async function signedIn(routes: Record<string, unknown>) {
    const mock = mockApi(routes);
    saveSession();
    await startAuth();
    const { result } = renderHook(() => useAuth());
    return { mock, auth: result };
  }

  it("sends the token with every kind of request", async () => {
    const { mock } = await signedIn({
      "GET /cars": [],
      "POST /cars": {},
      "PATCH /cars/1": {},
      "DELETE /cars/1": reply(NO_CONTENT),
      "POST /cars/1/documents": {},
      "GET /documents/1/file": fileReply("content", "application/pdf"),
    });
    await api.get("/cars");
    await api.post("/cars");
    await api.patch("/cars/1", {});
    await api.del("/cars/1");
    await api.upload("/cars/1/documents", new File(["pdf"], "invoice.pdf"));
    await api.file("/documents/1/file");
    const sent = mock.calls.filter((c) => c.path !== "/config.json");
    expect(sent).toHaveLength(6);
    expect(new Set(sent.map((c) => c.authorization))).toEqual(new Set([`Bearer ${TEST_TOKEN}`]));
  });

  it("asks for a new sign-in after a 401", async () => {
    const { auth } = await signedIn({ "GET /cars": apiError(UNAUTHORIZED, "Sign in.") });
    await act(async () => {
      expect((await caught(api.get("/cars"))).status).toBe(UNAUTHORIZED);
    });
    expect(auth.current).toEqual({ status: "signedOut", wasSignedOut: true });
  });

  it("stays signed in when the server can't check the sign-in", async () => {
    const { auth } = await signedIn({ "GET /cars": apiError(UNAVAILABLE, "Try again.") });
    const error = await caught(api.get("/cars"));
    expect(error.status).toBe(UNAVAILABLE);
    expect(auth.current.status).toBe("signedIn");
  });

  it("stays signed in without a connection", async () => {
    const { auth } = await signedIn({
      "GET /cars": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const error = await caught(api.get("/cars"));
    expect(error).toMatchObject({ code: "offline", message: OFFLINE_MESSAGE });
    expect(auth.current.status).toBe("signedIn");
  });
});
