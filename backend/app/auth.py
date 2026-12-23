from collections.abc import Callable
from dataclasses import dataclass

import jwt
from jwt.exceptions import (
    InvalidTokenError,
    PyJWKClientConnectionError,
    PyJWKClientError,
    PyJWKSetError,
)

BEARER_SCHEME = "bearer"
AUTH_PATH = "/auth/v1"
SIGNING_KEYS_PATH = "/.well-known/jwks.json"
SIGNED_IN_AUDIENCE = "authenticated"
SIGNING_ALGORITHMS = ["ES256", "RS256"]
REQUIRED_CLAIMS = ["exp", "iss", "aud", "sub"]
DISPLAY_NAME_FIELDS = ("display_name", "full_name", "name")
CLOCK_LEEWAY_SECONDS = 30
KEYS_TIMEOUT_SECONDS = 5
KEYS_UNREACHABLE = (OSError, ValueError, PyJWKClientConnectionError, PyJWKSetError)


@dataclass(frozen=True)
class Identity:
    auth_id: str
    email: str
    name: str | None = None


class InvalidToken(Exception):
    pass


class SignInUnavailable(Exception):
    pass


TokenChecker = Callable[[str], Identity]


def bearer_token(authorization: str | None) -> str:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != BEARER_SCHEME or not token.strip():
        raise InvalidToken
    return token.strip()


def _display_name(claims: dict) -> str | None:
    details = claims.get("user_metadata")
    if not isinstance(details, dict):
        return None
    names = (details.get(field) for field in DISPLAY_NAME_FIELDS)
    return next((name for name in names if isinstance(name, str) and name.strip()), None)


def _identity(claims: dict) -> Identity:
    email = claims.get("email")
    if not isinstance(email, str) or not email:
        raise InvalidToken
    return Identity(auth_id=claims["sub"], email=email, name=_display_name(claims))


class SupabaseTokenChecker:
    def __init__(self, supabase_url: str):
        self.issuer = f"{supabase_url}{AUTH_PATH}"
        self.keys = jwt.PyJWKClient(
            f"{self.issuer}{SIGNING_KEYS_PATH}", timeout=KEYS_TIMEOUT_SECONDS
        )

    def __call__(self, token: str) -> Identity:
        try:
            return _identity(self._claims(token))
        except InvalidTokenError as error:
            raise InvalidToken from error

    def _claims(self, token: str) -> dict:
        key = self._signing_key(jwt.get_unverified_header(token).get("kid"))
        return jwt.decode(
            token,
            key,
            algorithms=SIGNING_ALGORITHMS,
            audience=SIGNED_IN_AUDIENCE,
            issuer=self.issuer,
            leeway=CLOCK_LEEWAY_SECONDS,
            options={"require": REQUIRED_CLAIMS},
        )

    def _signing_key(self, key_id: str | None) -> jwt.PyJWK:
        if not key_id:
            raise InvalidToken
        self._load_keys()
        try:
            return self.keys.get_signing_key(key_id)
        except KEYS_UNREACHABLE as error:
            raise SignInUnavailable from error
        except PyJWKClientError as error:
            raise InvalidToken from error

    def _load_keys(self) -> None:
        try:
            self.keys.get_signing_keys()
        except (*KEYS_UNREACHABLE, PyJWKClientError) as error:
            raise SignInUnavailable from error
