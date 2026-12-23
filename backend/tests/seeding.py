from dataclasses import dataclass

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Table, func, select
from sqlalchemy.engine import Engine

from app.seed import run_seed
from app.storage import LocalFileStore, supabase_file_store
from tests.conftest import MADE_UP_SETTINGS, NOW, client_for, make_app


@dataclass(frozen=True)
class SeededApp:
    engine: Engine
    store: LocalFileStore
    app: FastAPI
    client: TestClient

    def seed_again(self, **options) -> str:
        return run_seed(self.engine, self.store, now=NOW, **options)

    def count(self, table: Table, *where) -> int:
        return count(self.engine, table, *where)


def seed_app(engine: Engine, store: LocalFileStore) -> SeededApp:
    run_seed(engine, store, now=NOW)
    app = make_app(engine, file_store=store)
    return SeededApp(engine, store, app, client_for(app))


def count(engine: Engine, table: Table, *where) -> int:
    with engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(table).where(*where)).scalar_one()


def stored_files(store: LocalFileStore) -> list[str]:
    files = (path for path in store.folder.rglob("*") if path.is_file())
    return sorted(path.relative_to(store.folder).as_posix() for path in files)


def use_made_up_services(monkeypatch, command, engine: Engine, store) -> None:
    """Points a command's main() at a test database and file store."""
    monkeypatch.setattr(command.config, "load_settings", lambda: MADE_UP_SETTINGS)
    monkeypatch.setattr(command.db, "make_postgres_engine", lambda _url: engine)
    monkeypatch.setattr(command, supabase_file_store.__name__, lambda _settings: store)
