import json
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler
from socketserver import TCPServer
from threading import Thread

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jwt.algorithms import ECAlgorithm

from app.auth import (
    AUTH_PATH,
    SIGNING_KEYS_PATH,
    Identity,
    InvalidToken,
    SignInUnavailable,
    SupabaseTokenChecker,
)
from app.i18n import LANGUAGES
from tests.conftest import ANA, BASE_URL, MADE_UP_SETTINGS, MARKO, authorization, make_app

KEY_ID = "made-up-key"
CLOSED_PORT_URL = "http://127.0.0.1:1"
HTTP_METHODS = ("get", "post", "patch", "delete", "put", "options", "head")
EXTRA_API_PATHS = ("/api", "/api/", "/api/docs", "/api/openapi.json", "/api/nope", "/%61pi/cars")
UNUSABLE_KEYS = [b"", b"not json", b"[]", b"{}", b'{"keys": []}']
SIGN_IN_MESSAGES = {
    "en": "Sign in to continue.",
    "de": "Melden Sie sich an, um fortzufahren.",
    "es": "Inicie sesión para continuar.",
}
OUR_KEY = ec.generate_private_key(ec.SECP256R1())
OTHER_KEY = ec.generate_private_key(ec.SECP256R1())


def _public_keys(**keys: ec.EllipticCurvePrivateKey) -> bytes:
    published = [
        {**ECAlgorithm.to_jwk(key.public_key(), as_dict=True), "kid": key_id, "use": "sig"}
        for key_id, key in keys.items()
    ]
    return json.dumps({"keys": published}).encode()


@dataclass
class KeyServer:
    answer: bytes = b""
    status: int = 200
    asked: list[str] = field(default_factory=list)
    url: str = ""


@pytest.fixture
def key_server():
    published = KeyServer(answer=_public_keys(**{KEY_ID: OUR_KEY}))

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            published.asked.append(self.path)
            self.send_response(published.status)
            self.end_headers()
            self.wfile.write(published.answer)

        def log_message(self, format, *args):
            pass

    server = TCPServer(("127.0.0.1", 0), Handler)
    published.url = f"http://127.0.0.1:{server.server_address[1]}"
    thread = Thread(target=lambda: server.serve_forever(poll_interval=0.01))
    thread.start()
    yield published
    server.shutdown()
    thread.join()
    server.server_close()


@dataclass(frozen=True)
class TokenBuilder:
    supabase_url: str
    audience: str = "authenticated"
    subject: str = ANA.auth_id
    email: str | None = ANA.email
    details: dict | None = field(default_factory=lambda: {"display_name": ANA.name})
    lifetime: timedelta = timedelta(hours=1)
    issued_after: timedelta = timedelta()
    key: ec.EllipticCurvePrivateKey = OUR_KEY
    key_id: str | None = KEY_ID
    left_out: tuple[str, ...] = ()

    def claims(self) -> dict:
        now = datetime.now(UTC)
        claims = {
            "iss": f"{self.supabase_url}{AUTH_PATH}",
            "aud": self.audience,
            "sub": self.subject,
            "email": self.email,
            "user_metadata": self.details,
            "iat": now + self.issued_after,
            "exp": now + self.lifetime,
        }
        return {name: value for name, value in claims.items() if name not in self.left_out}

    def build(self) -> str:
        headers = {"kid": self.key_id} if self.key_id else {}
        return jwt.encode(self.claims(), self.key, algorithm="ES256", headers=headers)


@pytest.fixture
def token(key_server):
    return TokenBuilder(key_server.url)


@pytest.fixture
def check(key_server):
    return SupabaseTokenChecker(key_server.url)


def test_a_valid_token_says_who_signed_in(check, token):
    assert check(token.build()) == ANA


def test_the_signing_keys_are_fetched_once_from_supabase(check, token, key_server):
    for _ in range(3):
        check(token.build())
    assert key_server.asked == [f"{AUTH_PATH}{SIGNING_KEYS_PATH}"]


@pytest.mark.parametrize(
    "details, name",
    [
        ({"full_name": "Ana K."}, "Ana K."),
        ({"display_name": "Ana", "name": "Other"}, "Ana"),
        ({"display_name": " ", "name": "Ana"}, "Ana"),
        ({"display_name": 7}, None),
        ({}, None),
        (None, None),
    ],
)
def test_the_display_name_comes_from_the_token(check, token, details, name):
    signed_in = check(replace(token, details=details).build())
    assert signed_in == Identity(ANA.auth_id, ANA.email, name)


@pytest.mark.parametrize(
    "change",
    [
        {"lifetime": timedelta(minutes=-1)},
        {"key": OTHER_KEY},
        {"key_id": "unknown"},
        {"key_id": None},
        {"supabase_url": "https://other.example"},
        {"audience": "anon"},
        {"email": None},
        {"email": ""},
        *({"left_out": (claim,)} for claim in ("exp", "iss", "aud", "sub", "email")),
    ],
    ids=str,
)
def test_a_token_that_is_not_right_is_refused(check, token, change):
    with pytest.raises(InvalidToken):
        check(replace(token, **change).build())


@pytest.mark.parametrize("malformed", ["x", "a.b.c", "é.é.é", ".."])
def test_a_malformed_token_is_refused(check, malformed):
    with pytest.raises(InvalidToken):
        check(malformed)


def test_a_token_signed_without_a_key_pair_is_refused(check, token):
    claims, headers = token.claims(), {"kid": KEY_ID}
    unsigned = jwt.encode(claims, "", algorithm="none", headers=headers)
    shared_secret = jwt.encode(claims, "made-up" * 10, algorithm="HS256", headers=headers)
    for forged in (unsigned, shared_secret):
        with pytest.raises(InvalidToken):
            check(forged)


def test_a_clock_a_few_seconds_behind_supabase_still_signs_in(check, token):
    assert check(replace(token, issued_after=timedelta(seconds=10)).build()) == ANA


def test_a_new_signing_key_is_picked_up(check, token, key_server):
    check(token.build())
    check.keys.cooldown_duration = 0
    key_server.answer = _public_keys(**{KEY_ID: OUR_KEY, "next": OTHER_KEY})
    assert check(replace(token, key=OTHER_KEY, key_id="next").build()) == ANA


@pytest.mark.parametrize("answer", UNUSABLE_KEYS)
def test_unusable_signing_keys_are_not_a_wrong_token(check, token, key_server, answer):
    key_server.answer = answer
    with pytest.raises(SignInUnavailable):
        check(token.build())


def test_a_failing_key_address_is_not_a_wrong_token(check, token, key_server):
    key_server.status = 500
    with pytest.raises(SignInUnavailable):
        check(token.build())


def _real_check_app(engine, supabase_url: str):
    settings = replace(MADE_UP_SETTINGS, supabase_url=supabase_url)
    return make_app(engine, settings=settings, token_checker=None)


def test_the_app_checks_tokens_with_the_projects_keys(engine, token, key_server):
    app = _real_check_app(engine, key_server.url)
    with TestClient(app, base_url=BASE_URL) as visitor:
        signed_in = visitor.get("/api/me", headers={"Authorization": f"Bearer {token.build()}"})
        refused = visitor.get("/api/me", headers=authorization(ANA))
    assert (signed_in.status_code, signed_in.json()["email"]) == (200, ANA.email)
    assert refused.status_code == 401


def test_unreachable_signing_keys_give_503(engine):
    app = _real_check_app(engine, CLOSED_PORT_URL)
    headers = {"Authorization": f"Bearer {TokenBuilder(CLOSED_PORT_URL).build()}"}
    with TestClient(app, base_url=BASE_URL) as visitor:
        answer = visitor.get("/api/me", headers=headers)
    assert answer.status_code == 503
    assert answer.json()["error"]["code"] == "sign_in_unavailable"


@pytest.mark.parametrize("method", HTTP_METHODS)
def test_every_api_route_refuses_without_a_sign_in(app, signed_out, method):
    paths = [*app.openapi()["paths"], *EXTRA_API_PATHS]
    assert len(paths) > 30
    for path in paths:
        answer = signed_out.request(method, path.replace("{", "").replace("}", ""))
        assert answer.status_code == 401, path


def test_the_documentation_is_only_served_under_api(app):
    addresses = {getattr(route, "path", None) for route in app.routes}
    assert {"/api/docs", "/api/openapi.json"} <= addresses
    assert not addresses & {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}


@pytest.mark.parametrize("language", LANGUAGES)
@pytest.mark.parametrize("header", [None, "", "Bearer", "Bearer  ", "Basic abc", "Bearer wrong"])
def test_a_refusal_is_in_the_chosen_language(signed_out, language, header):
    headers = {"Accept-Language": language}
    if header is not None:
        headers["Authorization"] = header
    refused = signed_out.get("/api/cars", headers=headers)
    assert refused.status_code == 401
    error = {"code": "not_signed_in", "message": SIGN_IN_MESSAGES[language]}
    assert refused.json() == {"error": error}


def test_a_person_named_in_the_request_is_ignored(client):
    named = {"X-User": MARKO.email, "X-Auth-Id": MARKO.auth_id}
    params = {"email": MARKO.email, "auth_id": MARKO.auth_id}
    assert client.get("/api/me", headers=named, params=params).json()["email"] == ANA.email
    body = {"name": "Lejla", "created_by": 99, "updated_by": 99}
    added = client.post("/api/customers", json=body, headers=named).json()
    assert (added["created_by"]["name"], added["updated_by"]["name"]) == (ANA.name, ANA.name)
