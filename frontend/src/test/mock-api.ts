import { vi } from "vitest";

export class MockReply {
  constructor(
    readonly status: number,
    readonly body: unknown = null,
  ) {}
}

export type MockHandler = (call: MockCall) => unknown;
export type MockCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  language?: string;
};

const LANGUAGE_HEADER = "Accept-Language";

const OK = 200;
const NO_CONTENT = 204;
const NOT_FOUND = 404;

function parseBody(init?: RequestInit): unknown {
  if (!init?.body || init.body instanceof FormData) return init?.body;
  return JSON.parse(String(init.body));
}

function toResponse(result: unknown): Response {
  const reply = result instanceof MockReply ? result : new MockReply(OK, result);
  if (reply.status === NO_CONTENT) return new Response(null, { status: reply.status });
  return new Response(JSON.stringify(reply.body), {
    status: reply.status,
    headers: { "Content-Type": "application/json" },
  });
}

export function mockApi(routes: Record<string, MockHandler | unknown>) {
  const calls: MockCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const path = url.pathname.replace(/^\/api/, "");
    const language = (init?.headers as Record<string, string> | undefined)?.[LANGUAGE_HEADER];
    const call = { method, path, query: url.searchParams, body: parseBody(init), language };
    calls.push(call);
    const route = routes[`${method} ${path}`];
    if (route === undefined) {
      return toResponse(
        new MockReply(NOT_FOUND, {
          error: { code: "not_found", message: `No mock for ${method} ${path}` },
        }),
      );
    }
    return toResponse(typeof route === "function" ? (route as MockHandler)(call) : route);
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    callsTo: (method: string, path: string) =>
      calls.filter((c) => c.method === method && c.path === path),
  };
}

export const reply = (status: number, body: unknown = null) => new MockReply(status, body);

export const apiError = (status: number, message: string, fields: Record<string, string> = {}) =>
  new MockReply(status, { error: { code: "error", message, fields } });
