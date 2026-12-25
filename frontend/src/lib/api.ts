import { currentLanguage, translate } from "../i18n";
import { accessToken, refuseSignIn } from "./auth";

export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type Params = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export function buildQuery(params?: Params): string {
  if (!params) return "";
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, String(x)));
    else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}

const OFFLINE_STATUS = 0;
const NO_CONTENT = 204;
const UNAUTHORIZED = 401;

type RequestOptions = { body?: unknown; params?: Params; signal?: AbortSignal };

function buildInit(method: string, body: unknown, token: string | null): RequestInit {
  const headers: Record<string, string> = { "Accept-Language": currentLanguage() };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body === undefined) return { method, headers };
  if (body instanceof FormData) return { method, headers, body };
  headers["Content-Type"] = "application/json";
  return { method, headers, body: JSON.stringify(body) };
}

async function toApiError(res: Response): Promise<ApiError> {
  const data = await res.json().catch(() => null);
  const err = data?.error;
  return new ApiError(
    res.status,
    err?.code ?? "error",
    err?.message ?? translate("errors.serverAnswered", { status: res.status }),
    err?.fields ?? {},
  );
}

async function reach(
  method: string,
  url: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  try {
    return await fetch(url, { ...buildInit(method, body, await accessToken()), signal });
  } catch {
    signal?.throwIfAborted();
    throw new ApiError(OFFLINE_STATUS, "offline", translate("errors.offline"));
  }
}

async function send(
  method: string,
  path: string,
  { body, params, signal }: RequestOptions = {},
): Promise<Response> {
  const res = await reach(method, `/api${path}${buildQuery(params)}`, body, signal);
  if (res.status === UNAUTHORIZED) refuseSignIn();
  if (!res.ok) throw await toApiError(res);
  return res;
}

async function request<T>(method: string, path: string, options?: RequestOptions): Promise<T> {
  const res = await send(method, path, options);
  if (res.status === NO_CONTENT) return undefined as T;
  return (await res.json().catch(() => null)) as T;
}

export const api = {
  get: <T>(path: string, params?: Params) => request<T>("GET", path, { params }),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>("POST", path, { body: body ?? {}, signal }),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, { body }),
  del: <T = void>(path: string) => request<T>("DELETE", path),
  file: async (path: string): Promise<Blob> => (await send("GET", path)).blob(),
  upload: <T>(path: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<T>("POST", path, { body: fd });
  },
};
