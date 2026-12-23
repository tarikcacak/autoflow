import { generateKeyPairSync, randomUUID, sign, verify } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const HOST = "127.0.0.1";
const DEFAULT_PORT = 8001;
export const E2E_AUTH_PORT = 8766;
const AUTH_PATH = "/auth/v1";
const FILE_NAME = "auth-stand-in.ts";

const TOKEN_LIFETIME_SECONDS = 3600;
const SIGNING_ALGORITHM = "ES256";
const DIGEST = "sha256";
const SIGNATURE_ENCODING = "ieee-p1363";
const CURVE = "P-256";
const AUDIENCE = "authenticated";
const CREATED_AT = "2026-01-05T08:00:00Z";

const OK = 200;
const NO_CONTENT = 204;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;

export type Person = { id: string; email: string; password: string; name: string };

export const ANA: Person = {
  id: "0a4a5c1e-7a52-4d0e-9a57-1f0c5a3b1a01",
  email: "ana.kovac@autoflow.example",
  password: "made-up-for-ana",
  name: "Ana Kovač",
};
export const MARKO: Person = {
  id: "0a4a5c1e-7a52-4d0e-9a57-1f0c5a3b1a02",
  email: "marko.ilic@autoflow.example",
  password: "made-up-for-marko",
  name: "Marko Ilić",
};
export const PEOPLE = [ANA, MARKO];

export const KEYS_PATH = `${AUTH_PATH}/.well-known/jwks.json`;
export const PASSWORD_SIGN_IN_PATH = `${AUTH_PATH}/token?grant_type=password`;

export const standInUrl = (port: number) => `http://${HOST}:${port}`;

type Reply = { status: number; body?: unknown };
type Claims = { sub: string; session_id: string; exp: number };
type SavedSession = { person: Person; sessionId: string };
type StandInRequest = { url: URL; body: Record<string, unknown>; token: string };
type Handler = (request: StandInRequest) => Reply;

const nowInSeconds = () => Math.floor(Date.now() / 1000);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function refuse(status: number, code: string, message: string): Reply {
  return { status, body: { code: status, error_code: code, msg: message } };
}

function userOf(person: Person) {
  return {
    id: person.id,
    aud: AUDIENCE,
    role: AUDIENCE,
    email: person.email,
    phone: "",
    email_confirmed_at: CREATED_AT,
    created_at: CREATED_AT,
    updated_at: CREATED_AT,
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: person.name, email_verified: true },
    identities: [],
    is_anonymous: false,
  };
}

function createSigner(issuer: string) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: CURVE });
  const keyId = randomUUID();
  const publicJwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: keyId,
    alg: SIGNING_ALGORITHM,
    use: "sig",
    key_ops: ["verify"],
  };

  function tokenFor({ person, sessionId }: SavedSession): string {
    const { id, email, app_metadata, user_metadata, is_anonymous } = userOf(person);
    const issuedAt = nowInSeconds();
    const header = encode({ alg: SIGNING_ALGORITHM, kid: keyId, typ: "JWT" });
    const claims = encode({
      iss: issuer,
      sub: id,
      aud: AUDIENCE,
      role: AUDIENCE,
      iat: issuedAt,
      exp: issuedAt + TOKEN_LIFETIME_SECONDS,
      session_id: sessionId,
      email,
      app_metadata,
      user_metadata,
      is_anonymous,
    });
    const content = `${header}.${claims}`;
    const signature = sign(DIGEST, Buffer.from(content), {
      key: privateKey,
      dsaEncoding: SIGNATURE_ENCODING,
    });
    return `${content}.${signature.toString("base64url")}`;
  }

  function claimsOf(token: string): Claims | null {
    const [header, claims, signature] = token.split(".");
    if (!header || !claims || !signature) return null;
    const isGenuine = verify(
      DIGEST,
      Buffer.from(`${header}.${claims}`),
      { key: publicKey, dsaEncoding: SIGNATURE_ENCODING },
      Buffer.from(signature, "base64url"),
    );
    if (!isGenuine) return null;
    const read = JSON.parse(Buffer.from(claims, "base64url").toString()) as Claims;
    return read.exp > nowInSeconds() ? read : null;
  }

  return { publicJwk, tokenFor, claimsOf };
}

function createHandlers(issuer: string): Record<string, Handler> {
  const signer = createSigner(issuer);
  const sessions = new Map<string, SavedSession>();

  function startSession(session: SavedSession): Reply {
    const refreshToken = randomUUID();
    sessions.set(refreshToken, session);
    return {
      status: OK,
      body: {
        access_token: signer.tokenFor(session),
        token_type: "bearer",
        expires_in: TOKEN_LIFETIME_SECONDS,
        expires_at: nowInSeconds() + TOKEN_LIFETIME_SECONDS,
        refresh_token: refreshToken,
        user: userOf(session.person),
      },
    };
  }

  function signInWithPassword({ body }: StandInRequest): Reply {
    const person = PEOPLE.find((p) => p.email === body.email && p.password === body.password);
    return person
      ? startSession({ person, sessionId: randomUUID() })
      : refuse(BAD_REQUEST, "invalid_credentials", "Invalid login credentials");
  }

  function renewSession({ body }: StandInRequest): Reply {
    const session = sessions.get(String(body.refresh_token));
    return session
      ? startSession(session)
      : refuse(BAD_REQUEST, "refresh_token_not_found", "Invalid Refresh Token");
  }

  const grants: Record<string, Handler> = {
    password: signInWithPassword,
    refresh_token: renewSession,
  };

  function giveToken(request: StandInRequest): Reply {
    const grant = grants[request.url.searchParams.get("grant_type") ?? ""];
    return grant
      ? grant(request)
      : refuse(BAD_REQUEST, "validation_failed", "Unsupported grant type");
  }

  function endSession({ token }: StandInRequest): Reply {
    const claims = signer.claimsOf(token);
    if (!claims) return refuse(FORBIDDEN, "bad_jwt", "Invalid token");
    for (const [refreshToken, session] of sessions) {
      if (session.sessionId === claims.session_id) sessions.delete(refreshToken);
    }
    return { status: NO_CONTENT };
  }

  function giveUser({ token }: StandInRequest): Reply {
    const claims = signer.claimsOf(token);
    const person = PEOPLE.find((p) => p.id === claims?.sub);
    return person
      ? { status: OK, body: userOf(person) }
      : refuse(FORBIDDEN, "bad_jwt", "Invalid token");
  }

  return {
    [`GET ${KEYS_PATH}`]: () => ({ status: OK, body: { keys: [signer.publicJwk] } }),
    [`POST ${AUTH_PATH}/token`]: giveToken,
    [`POST ${AUTH_PATH}/logout`]: endSession,
    [`GET ${AUTH_PATH}/user`]: giveUser,
  };
}

async function readBody(incoming: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString();
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function send(incoming: IncomingMessage, outgoing: ServerResponse, reply: Reply): void {
  outgoing.writeHead(reply.status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": incoming.headers["access-control-request-headers"] ?? "*",
  });
  outgoing.end(reply.body === undefined ? undefined : JSON.stringify(reply.body));
}

async function answer(
  handlers: Record<string, Handler>,
  baseUrl: string,
  incoming: IncomingMessage,
): Promise<Reply> {
  if (incoming.method === "OPTIONS") return { status: NO_CONTENT };
  const url = new URL(incoming.url ?? "/", baseUrl);
  const handler = handlers[`${incoming.method} ${url.pathname}`];
  if (!handler) return refuse(NOT_FOUND, "not_found", "The stand-in doesn't cover this request");
  const token = (incoming.headers.authorization ?? "").replace(/^Bearer /i, "");
  return handler({ url, body: await readBody(incoming), token });
}

export function startStandIn(port: number) {
  const baseUrl = standInUrl(port);
  const handlers = createHandlers(`${baseUrl}${AUTH_PATH}`);
  return createServer((incoming, outgoing) => {
    answer(handlers, baseUrl, incoming)
      .catch(() => refuse(SERVER_ERROR, "unexpected_failure", "The stand-in failed"))
      .then((reply) => send(incoming, outgoing, reply));
  }).listen(port, HOST);
}

if (process.argv[1]?.endsWith(FILE_NAME)) {
  startStandIn(Number(process.env.AUTOFLOW_STAND_IN_PORT ?? DEFAULT_PORT));
}
