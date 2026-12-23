"""Run Alembic migrations from code, so the app and the tests always use the real schema."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import func, inspect, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.schema import CreateSchema

from app.db import SCHEMA, is_postgres

BACKEND = Path(__file__).resolve().parents[1]
START_UP_LOCK = 20261223


def alembic_config() -> Config:
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    return cfg


def _wait_for_other_starts(conn: Connection) -> None:
    conn.execute(select(func.pg_advisory_xact_lock(START_UP_LOCK)))


def _is_new(conn: Connection) -> bool:
    return not inspect(conn).get_table_names(schema=SCHEMA if is_postgres(conn) else None)


def upgrade_within(conn: Connection) -> bool:
    if is_postgres(conn):
        _wait_for_other_starts(conn)
        conn.execute(CreateSchema(SCHEMA, if_not_exists=True))
    is_new = _is_new(conn)
    cfg = alembic_config()
    cfg.attributes["connection"] = conn
    command.upgrade(cfg, "head")
    return is_new


def upgrade(engine: Engine) -> bool:
    with engine.begin() as conn:
        return upgrade_within(conn)
