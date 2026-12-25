"""The settings AutoFlow starts with, and where its files are."""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT / ".env"

LOCAL_HOST = "127.0.0.1"
EVERY_ADDRESS = "0.0.0.0"
LOCAL_HOST_NAMES = frozenset({LOCAL_HOST, "localhost", "::1"})
DEFAULT_PORT = 8000

DATABASE_URL = "DATABASE_URL"
SUPABASE_URL = "SUPABASE_URL"
SUPABASE_PUBLISHABLE_KEY = "SUPABASE_PUBLISHABLE_KEY"
SUPABASE_SECRET_KEY = "SUPABASE_SECRET_KEY"
REQUIRED_SETTINGS = (
    DATABASE_URL,
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY,
)
OPENROUTER_API_KEY = "OPENROUTER_API_KEY"
OPENROUTER_MODEL = "OPENROUTER_MODEL"
ALLOWED_HOSTS = "AUTOFLOW_ALLOWED_HOSTS"
LOCAL_PORT = "AUTOFLOW_PORT"
RENDER = "RENDER"
RENDER_PORT = "PORT"
RENDER_HOST_NAME = "RENDER_EXTERNAL_HOSTNAME"
OPTIONAL_SETTINGS = (
    OPENROUTER_API_KEY,
    OPENROUTER_MODEL,
    ALLOWED_HOSTS,
    LOCAL_PORT,
    RENDER,
    RENDER_PORT,
    RENDER_HOST_NAME,
)

POSTGRES_SCHEMES = ("postgresql", "postgres")
POSTGRES_DRIVER_SCHEME = "postgresql+psycopg"
SUPABASE_SCHEME = "https"
TRANSACTION_POOLER_PORT = 6543

Environment = Mapping[str, str | None]


class SettingsError(Exception):
    pass


@dataclass(frozen=True)
class Settings:
    database_url: str = field(repr=False)
    supabase_url: str
    supabase_publishable_key: str
    supabase_secret_key: str = field(repr=False)
    openrouter_api_key: str = field(default="", repr=False)
    openrouter_model: str = ""
    host: str = LOCAL_HOST
    port: int = DEFAULT_PORT
    allowed_hosts: frozenset[str] = LOCAL_HOST_NAMES


def _value(env: Environment, name: str) -> str:
    return (env.get(name) or "").strip()


def _missing_settings(env: Environment) -> list[str]:
    return [name for name in REQUIRED_SETTINGS if not _value(env, name)]


def _database_url(env: Environment) -> str:
    scheme, _, address = _value(env, DATABASE_URL).partition("://")
    if scheme not in POSTGRES_SCHEMES or not address:
        raise SettingsError(f"{DATABASE_URL} must be a Postgres address (postgresql://…).")
    return _on_a_lasting_session(f"{POSTGRES_DRIVER_SCHEME}://{address}")


def _on_a_lasting_session(url: str) -> str:
    if make_url(url).port == TRANSACTION_POOLER_PORT:
        raise SettingsError(
            f"{DATABASE_URL} must be the session pooler address, "
            f"not the transaction pooler on port {TRANSACTION_POOLER_PORT}."
        )
    return url


def _supabase_url(env: Environment) -> str:
    url = _value(env, SUPABASE_URL).rstrip("/")
    parts = urlsplit(url)
    if parts.scheme != SUPABASE_SCHEME or not parts.hostname:
        raise SettingsError(f"{SUPABASE_URL} must be an https address.")
    return url


def _is_on_render(env: Environment) -> bool:
    return bool(_value(env, RENDER))


def listening_host(env: Environment) -> str:
    return EVERY_ADDRESS if _is_on_render(env) else LOCAL_HOST


def listening_port(env: Environment) -> int:
    name = RENDER_PORT if _is_on_render(env) else LOCAL_PORT
    value = _value(env, name) or str(DEFAULT_PORT)
    if not value.isdecimal():
        raise SettingsError(f"{name} must be a whole number.")
    return int(value)


def allowed_hosts(env: Environment) -> frozenset[str]:
    """Host names the app answers to, and that pages sending changes may come from."""
    names = [*_value(env, ALLOWED_HOSTS).split(","), _value(env, RENDER_HOST_NAME)]
    return LOCAL_HOST_NAMES | {name.strip().lower() for name in names if name.strip()}


def read_settings(env: Environment) -> Settings:
    missing = _missing_settings(env)
    if missing:
        raise SettingsError(f"AutoFlow can't start. Missing settings: {', '.join(missing)}.")
    return Settings(
        database_url=_database_url(env),
        supabase_url=_supabase_url(env),
        supabase_publishable_key=_value(env, SUPABASE_PUBLISHABLE_KEY),
        supabase_secret_key=_value(env, SUPABASE_SECRET_KEY),
        openrouter_api_key=_value(env, OPENROUTER_API_KEY),
        openrouter_model=_value(env, OPENROUTER_MODEL),
        host=listening_host(env),
        port=listening_port(env),
        allowed_hosts=allowed_hosts(env),
    )


def load_settings() -> Settings:
    return read_settings({**dotenv_values(ENV_FILE), **os.environ})


def data_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_DATA_DIR", ROOT / "data")).resolve()


def backup_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_BACKUP_DIR", ROOT / "backups")).resolve()


def db_path(base: Path | None = None) -> Path:
    return (base or data_dir()) / "autoflow.db"


def uploads_dir(base: Path | None = None) -> Path:
    return (base or data_dir()) / "uploads"
