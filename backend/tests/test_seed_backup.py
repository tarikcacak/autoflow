"""Sample data, the seed guard, removing sample data and backups."""

import zipfile
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import config, db, seed
from app.backup import make_backup
from app.main import create_app
from app.seed import SeedRefused, run_seed
from app.services.common import landed_costs_by_car, net_sale_eur

NOW = datetime(2026, 12, 21, 10, 0)


@pytest.fixture
def seeded(tmp_path):
    d = tmp_path / "seeded"
    run_seed(d, now=NOW)
    app = create_app(data_dir=d, clock=lambda: NOW, seed_if_new=False)
    with TestClient(app, base_url="http://127.0.0.1:8000") as c:
        yield d, app, c


def count(engine, table, *where):
    with engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(table).where(*where)).scalar_one()


def test_sample_data_covers_every_stage(seeded):
    _, app, client = seeded
    e = app.state.engine
    assert 30 <= count(e, db.cars, db.cars.c.status == "active") <= 36
    with e.connect() as conn:
        stages = {
            r[0] for r in conn.execute(select(db.cars.c.stage).where(db.cars.c.status == "active"))
        }
        currencies = {r[0] for r in conn.execute(select(db.costs.c.currency))}
        ship_stages = sorted(r[0] for r in conn.execute(select(db.shipments.c.stage)))
    from app.stages import STAGE_KEYS

    assert stages == set(STAGE_KEYS)
    assert currencies == {"EUR", "BAM", "USD"}
    assert ship_stages == ["arrived", "awaiting_pickup", "in_transit"]
    assert count(e, db.suppliers) == 8 and count(e, db.customers) == 15 and count(e, db.leads) == 12
    assert count(e, db.sales, db.sales.c.status == "sold") == 6
    assert count(e, db.sales, db.sales.c.status == "cancelled") == 1
    for t in db.DATA_TABLES:
        assert count(e, t, t.c.is_sample.is_(False)) == 0, t.name
    dash = client.get("/api/dashboard").json()
    assert dash["stuck_total"] >= 5
    assert dash["profit_this_month"]["cents"] > 0


def test_sample_profits_match_by_hand(seeded):
    """Acceptance 4: for every sold car, profit shown = net sale - landed cost, to the cent."""
    _, app, client = seeded
    with app.state.engine.connect() as conn:
        sold = [
            dict(r)
            for r in conn.execute(select(db.sales).where(db.sales.c.status == "sold")).mappings()
        ]
        landed = landed_costs_by_car(conn)
    assert len(sold) == 6
    for s in sold:
        fin = client.get(f"/api/cars/{s['car_id']}/financials").json()
        expected = net_sale_eur(s) - landed[s["car_id"]]
        assert fin["profit"]["cents"] == expected
        assert fin["profit"]["cents"] > 0


def test_seed_guard_refuses_when_real_data_exists(seeded):
    d, _, client = seeded
    run_seed(d, now=NOW)  # only sample data: allowed
    client.post("/api/customers", json={"name": "Real Customer"})
    with pytest.raises(SeedRefused):
        run_seed(d, now=NOW)
    with pytest.raises(SeedRefused):
        run_seed(d, empty=True, now=NOW)
    engine = db.make_engine(config.db_path(d))
    assert count(engine, db.customers, db.customers.c.name == "Real Customer") == 1
    run_seed(d, force=True, now=NOW)
    assert count(engine, db.customers, db.customers.c.name == "Real Customer") == 0
    engine.dispose()


def test_seed_cli_exit_code(seeded, monkeypatch, capsys):
    d, _, client = seeded
    monkeypatch.setenv("AUTOFLOW_DATA_DIR", str(d))
    client.post("/api/suppliers", json={"name": "Real Supplier", "kind": "dealer"})
    assert seed.main([]) == 1
    assert "npm run seed -- --force" in capsys.readouterr().err


def test_seed_empty_gives_clean_database(tmp_path):
    d = tmp_path / "clean"
    run_seed(d, empty=True, now=NOW)
    engine = db.make_engine(config.db_path(d))
    for t in db.DATA_TABLES:
        assert count(engine, t) == 0
    engine.dispose()


def test_new_database_is_filled_with_sample_data(tmp_path):
    app = create_app(data_dir=tmp_path / "fresh")
    assert count(app.state.engine, db.cars) > 30
    # A second start does not seed again.
    app2 = create_app(data_dir=tmp_path / "fresh")
    assert count(app2.state.engine, db.cars) == count(app.state.engine, db.cars)


def test_remove_sample_data_keeps_real_rows(seeded):
    _, app, client = seeded
    sup = client.post("/api/suppliers", json={"name": "Real Supplier", "kind": "dealer"}).json()
    car = client.post(
        "/api/cars",
        json={
            "make": "Audi",
            "model": "A6",
            "year": 2020,
            "supplier_id": sup["id"],
            "vin": "WAUZZZ4G1LN000001",
            "purchase_cost": {"cents": 3000000, "currency": "EUR"},
        },
    ).json()
    # A real customer with a real lead on a sample car: that is real work, so the car is kept as a real car.
    cust = client.post("/api/customers", json={"name": "Real Customer"}).json()
    sample_car = client.get("/api/cars", params={"q": "Golf"}).json()["items"][0]
    lead = client.post(
        "/api/leads", json={"customer_id": cust["id"], "car_id": sample_car["id"]}
    ).json()

    r = client.post("/api/settings/remove-sample-data")
    assert r.status_code == 200
    assert r.json()["settings"]["has_sample_data"] is False
    e = app.state.engine
    for t in db.DATA_TABLES:
        assert count(e, t, t.c.is_sample.is_(True)) == 0, t.name
    assert count(e, db.cars) == 2
    assert client.get(f"/api/cars/{car['id']}").json()["landed_cost"]["cents"] == 3000000
    assert count(e, db.costs, db.costs.c.car_id == car["id"]) == 1
    assert count(e, db.stage_events, db.stage_events.c.car_id == car["id"]) == 1
    kept = client.get(f"/api/cars/{sample_car['id']}").json()
    assert (
        kept["is_sample"] is False and kept["landed_cost"] == sample_car["landed_cost"]
    )  # its history came with it
    assert client.get(f"/api/leads/{lead['id']}").json()["car"]["id"] == sample_car["id"]
    # The real customer, plus the buyers on the kept car's own sales, which came with it.
    buyers = {
        x["customer"]["id"]
        for x in client.get(f"/api/cars/{sample_car['id']}/sales").json()
        if x["customer"]
    }
    assert count(e, db.leads) == 1 and count(e, db.customers) == len({cust["id"]} | buyers)
    # The real supplier, and the kept car's supplier, which is real data now.
    assert {s["name"] for s in client.get("/api/suppliers").json()["items"]} >= {"Real Supplier"}
    assert count(e, db.suppliers) == len({sup["id"], kept["supplier_id"]})


def test_backup_writes_a_zip(seeded, tmp_path):
    d, _, client = seeded
    car = client.get("/api/cars").json()["items"][0]
    client.post(
        f"/api/cars/{car['id']}/documents",
        files={"file": ("a.pdf", b"%PDF-1.4 test", "application/pdf")},
    )
    target = make_backup(d, tmp_path / "backups", now=NOW)
    assert target.name == "autoflow-20261221-100000.zip"
    with zipfile.ZipFile(target) as zf:
        names = zf.namelist()
    assert "data/autoflow.db" in names
    assert any(n.startswith(f"data/uploads/{car['id']}/") and n.endswith(".pdf") for n in names)
    assert client.get("/api/settings").json()["last_backup_at"] == "2026-12-21T10:00:00"


def test_tests_never_use_the_real_data_folder():
    assert config.data_dir() != (config.ROOT / "data").resolve()
