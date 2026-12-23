import { vi } from "vitest";
import { SESSION_STORAGE_KEY } from "../lib/auth";
import type { AppConfig, Me } from "../lib/types";

const JSON_TYPE = "application/json";

export const TEST_OBJECT_URL = "blob:http://localhost/test-file";

export const TEST_CONFIG: AppConfig = {
  supabase_url: "https://autoflow-test.supabase.co",
  supabase_publishable_key: "sb_publishable_test",
};

export const TEST_ME: Me = {
  id: 1,
  name: "Ana Kovač",
  email: "ana@example.com",
  initials: "AK",
};

const MS_PER_SECOND = 1000;
const TOKEN_LIFETIME_S = 3600;

export const TEST_TOKEN = "test-token";

export const buildSession = (over: Record<string, unknown> = {}) => ({
  access_token: TEST_TOKEN,
  token_type: "bearer",
  expires_in: TOKEN_LIFETIME_S,
  expires_at: Math.floor(Date.now() / MS_PER_SECOND) + TOKEN_LIFETIME_S,
  refresh_token: "test-refresh-token",
  user: { id: "test-user", email: TEST_ME.email },
  ...over,
});

export const buildExpiredSession = (refreshToken: string) =>
  buildSession({ expires_at: 1, refresh_token: refreshToken });

export const saveSession = (session = buildSession()) =>
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));

export const TOKEN_ROUTE = "POST /auth/v1/token";
export const LOGOUT_ROUTE = "POST /auth/v1/logout";

const DEFAULT_ROUTES: Record<string, unknown> = {
  "GET /config.json": TEST_CONFIG,
  "GET /me": TEST_ME,
};

export class MockReply {
  constructor(
    readonly status: number,
    readonly body: unknown = null,
    readonly contentType = JSON_TYPE,
  ) {}
}

export type MockHandler = (call: MockCall) => unknown;
export type MockCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  language?: string;
  authorization?: string;
};

const LANGUAGE_HEADER = "Accept-Language";
const AUTHORIZATION_HEADER = "Authorization";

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
  const body = reply.contentType === JSON_TYPE ? JSON.stringify(reply.body) : String(reply.body);
  return new Response(body, {
    status: reply.status,
    headers: { "Content-Type": reply.contentType },
  });
}

export function mockApi(routes: Record<string, MockHandler | unknown>) {
  const allRoutes = { ...DEFAULT_ROUTES, ...routes };
  const calls: MockCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    const path = url.pathname.replace(/^\/api/, "");
    const headers = new Headers(init?.headers);
    const call: MockCall = {
      method,
      path,
      query: url.searchParams,
      body: parseBody(init),
      language: headers.get(LANGUAGE_HEADER) ?? undefined,
      authorization: headers.get(AUTHORIZATION_HEADER) ?? undefined,
    };
    calls.push(call);
    const route = allRoutes[`${method} ${path}`];
    if (route === undefined) {
      return toResponse(
        new MockReply(NOT_FOUND, {
          error: { code: "not_found", message: `No mock for ${method} ${path}` },
        }),
      );
    }
    return toResponse(typeof route === "function" ? await (route as MockHandler)(call) : route);
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    callsTo: (method: string, path: string) =>
      calls.filter((c) => c.method === method && c.path === path),
  };
}

export const reply = (status: number, body: unknown = null) => new MockReply(status, body);

export const fileReply = (content: string, contentType: string) =>
  new MockReply(OK, content, contentType);

export const apiError = (status: number, message: string, fields: Record<string, string> = {}) =>
  new MockReply(status, { error: { code: "error", message, fields } });
