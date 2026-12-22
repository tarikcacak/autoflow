import { describe, expect, it, vi } from "vitest";
import { apiError, mockApi, reply } from "../test/mock-api";
import { api, ApiError, buildQuery } from "./api";

const SERVER_ERROR = 500;
const UNPROCESSABLE = 422;
const NO_CONTENT = 204;
const OFFLINE_MESSAGE =
  "Can't reach the AutoFlow server. Check that it is running, then try again.";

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
});
