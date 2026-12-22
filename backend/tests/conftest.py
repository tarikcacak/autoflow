"""Test fixtures. Every test gets its own temporary data folder, so tests never touch data/."""

import shutil
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app import config, migrate
from app.db import make_engine
from app.main import create_app

NOW = datetime(2026, 12, 21, 10, 0, 0)


class Clock:
    """A frozen clock the tests can move forward."""

    def __init__(self, now: datetime):
        self.now = now

    def __call__(self) -> datetime:
        return self.now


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


@pytest.fixture
def app(data_dir, clock):
    return create_app(data_dir=data_dir, clock=clock, seed_if_new=False)


@pytest.fixture
def client(app):
    with TestClient(app, base_url="http://127.0.0.1:8000") as c:
        yield c


@pytest.fixture
def engine(app):
    return app.state.engine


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
