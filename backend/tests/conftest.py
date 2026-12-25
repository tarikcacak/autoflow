"""Test fixtures. Every test gets its own temporary data folder, so tests never touch data/."""

import os
import shutil
import socket
from datetime import datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.pool import QueuePool
from sqlalchemy.schema import DropSchema

from app import config, migrate
from app.auth import Identity, InvalidToken, TokenChecker
from app.clock import Clock as ClockFunction
from app.config import Settings
from app.db import POOL_OVERFLOW, POOL_SIZE, SCHEMA, make_engine, make_postgres_engine
from app.main import create_app
from app.openrouter import ChatModel
from app.storage import FileStore, LocalFileStore

NOW = datetime(2026, 12, 21, 10, 0, 0)
TEST_POSTGRES = "AUTOFLOW_TEST_POSTGRES"
POOL_WAIT_SECONDS = 5
BASE_URL = "http://127.0.0.1:8000"
MADE_UP_SETTINGS = Settings(
    database_url="postgresql+psycopg://autoflow@database.example/postgres",
    supabase_url="https://project.example",
    supabase_publishable_key="made-up-publishable-key",
    supabase_secret_key="made-up-secret-key",
)
ANA = Identity(auth_id="person-ana", email="ana.kovac@autoflow.example", name="Ana Kovač")
MARKO = Identity(auth_id="person-marko", email="marko.ilic@autoflow.example", name="Marko Ilić")
PEOPLE_BY_TOKEN = {f"token-of-{person.auth_id}": person for person in (ANA, MARKO)}


class NetworkBlocked(Exception):
    pass


def check_made_up_token(token: str) -> Identity:
    if token not in PEOPLE_BY_TOKEN:
        raise InvalidToken
    return PEOPLE_BY_TOKEN[token]


def authorization(person: Identity) -> dict[str, str]:
    return {"Authorization": f"Bearer token-of-{person.auth_id}"}


def make_app(
    engine: Engine,
    clock: ClockFunction = lambda: NOW,
    settings: Settings = MADE_UP_SETTINGS,
    file_store: FileStore | None = None,
    seed_if_new: bool = False,
    token_checker: TokenChecker | None = check_made_up_token,
    model: ChatModel | None = None,
) -> FastAPI:
    return create_app(
        settings=settings,
        engine=engine,
        file_store=file_store or LocalFileStore(config.uploads_dir()),
        token_checker=token_checker,
        model=model,
        clock=clock,
        seed_if_new=seed_if_new,
    )


def client_for(app: FastAPI, person: Identity = ANA) -> TestClient:
    return TestClient(app, base_url=BASE_URL, headers=authorization(person))


class Clock:
    """A frozen clock the tests can move forward."""

    def __init__(self, now: datetime):
        self.now = now

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture(autouse=True)
def _never_leave_this_machine(monkeypatch):
    real_connect, real_lookup = socket.socket.connect, socket.getaddrinfo

    def refuse_other_machines(host) -> None:
        if host not in config.LOCAL_HOST_NAMES:
            raise NetworkBlocked(f"A test tried to reach {host}.")

    def connect(self, address):
        if self.family in (socket.AF_INET, socket.AF_INET6):
            refuse_other_machines(address[0])
        return real_connect(self, address)

    def lookup(host, *args, **kwargs):
        refuse_other_machines(host)
        return real_lookup(host, *args, **kwargs)

    monkeypatch.setattr(socket.socket, "connect", connect)
    monkeypatch.setattr(socket, "getaddrinfo", lookup)


@pytest.fixture(autouse=True)
def _never_use_real_settings(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ENV_FILE", tmp_path / "no-settings")
    for name in (*config.REQUIRED_SETTINGS, *config.OPTIONAL_SETTINGS):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture(autouse=True)
def _never_touch_real_data(tmp_path, monkeypatch):
    monkeypatch.setenv("AUTOFLOW_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("AUTOFLOW_BACKUP_DIR", str(tmp_path / "backups"))


@pytest.fixture(scope="session")
def migrated_template(tmp_path_factory):
    """Run the real Alembic migrations once, then copy the file for each test."""
    path = tmp_path_factory.mktemp("template") / "autoflow.db"
    engine = make_engine(path)
    migrate.upgrade(engine)
    engine.dispose()
    return path


@pytest.fixture
def data_dir(tmp_path, migrated_template):
    d = tmp_path / "data"
    d.mkdir(exist_ok=True)
    shutil.copy(migrated_template, config.db_path(d))
    return d


@pytest.fixture
def clock():
    return Clock(NOW)


def _emptied_postgres(url: str) -> Engine:
    if make_url(url).host not in config.LOCAL_HOST_NAMES:
        raise NetworkBlocked(f"{TEST_POSTGRES} must be a throwaway database on this machine.")
    engine = make_postgres_engine(url)
    with engine.begin() as conn:
        conn.execute(DropSchema(SCHEMA, cascade=True, if_exists=True))
    migrate.upgrade(engine)
    return engine


@pytest.fixture
def engine(data_dir):
    postgres = os.environ.get(TEST_POSTGRES)
    engine = _emptied_postgres(postgres) if postgres else make_engine(config.db_path(data_dir))
    yield engine
    engine.dispose()


@pytest.fixture
def small_pool(data_dir):
    engine = create_engine(
        f"sqlite:///{config.db_path(data_dir)}",
        poolclass=QueuePool,
        pool_size=POOL_SIZE,
        max_overflow=POOL_OVERFLOW,
        pool_timeout=POOL_WAIT_SECONDS,
        connect_args={"check_same_thread": False},
    )
    yield engine
    engine.dispose()


@pytest.fixture
def app(engine, clock):
    return make_app(engine, clock)


@pytest.fixture
def client(app):
    with client_for(app) as signed_in:
        yield signed_in


@pytest.fixture
def marko(app):
    with client_for(app, MARKO) as signed_in:
        yield signed_in


@pytest.fixture
def signed_out(app):
    with TestClient(app, base_url=BASE_URL) as visitor:
        yield visitor


class Api:
    """Small helpers to build records through the API."""

    def __init__(self, client):
        self.c = client
        self._vin = 0

    def vin(self) -> str:
        self._vin += 1
        return f"WVWZZZ1KZAW{self._vin:06d}"

    def ok(self, resp, status=200):
        assert resp.status_code == status, resp.text
        return resp.json() if resp.content else None

    def supplier(self, name="Autohaus Test", kind="dealer"):
        return self.ok(self.c.post("/api/suppliers", json={"name": name, "kind": kind}), 201)

    def customer(self, name="Amra Hodžić"):
        return self.ok(self.c.post("/api/customers", json={"name": name}), 201)

    def car(self, purchase_cents=1000000, currency="EUR", rate=None, **kw):
        sup = kw.pop("supplier_id", None) or self.supplier()["id"]
        body = {
            "make": "Volkswagen",
            "model": "Golf",
            "year": 2019,
            "supplier_id": sup,
            "vin": self.vin(),
            **kw,
        }
        if purchase_cents:
            body["purchase_cost"] = {"cents": purchase_cents, "currency": currency, "rate": rate}
        return self.ok(self.c.post("/api/cars", json=body), 201)

    def move(self, car_id, to, status=200, **kw):
        r = self.c.post(f"/api/cars/{car_id}/move", json={"to_stage": to, **kw})
        assert r.status_code == status, r.text
        return r.json()

    def advance(self, car_id, to):
        """Walk a car forward one stage at a time, filling forms where needed."""
        from app.stages import STAGE_KEYS

        car = self.ok(self.c.get(f"/api/cars/{car_id}"))
        while car["stage"] != to:
            nxt = STAGE_KEYS[STAGE_KEYS.index(car["stage"]) + 1]
            if nxt == "reserved":
                cust = self.customer()["id"]
                car = self.ok(
                    self.c.post(
                        f"/api/cars/{car_id}/reserve",
                        json={
                            "customer_id": cust,
                            "deposit": {"cents": 50000, "currency": "EUR"},
                            "reserved_on": "2026-12-15",
                        },
                    )
                )
            elif nxt == "sold":
                car = self.ok(
                    self.c.post(
                        f"/api/cars/{car_id}/sell",
                        json={
                            "sale_price": {"cents": 1404000, "currency": "EUR"},
                            "sale_vat_cents": 204000,
                            "sold_on": "2026-12-18",
                        },
                    )
                )
            elif nxt == "delivered":
                car = self.ok(
                    self.c.post(f"/api/cars/{car_id}/deliver", json={"delivered_on": "2026-12-20"})
                )
            else:
                car = self.move(car_id, nxt)
        return car


@pytest.fixture
def api(client):
    return Api(client)
