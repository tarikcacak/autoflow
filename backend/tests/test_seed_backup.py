"""Sample data, the seed guard, removing sample data and backups."""

import sqlite3
import zipfile
from datetime import datetime

import pytest
from sqlalchemy import select

from app import config, db, seed
from app.backup import SNAPSHOT_IN_ZIP, make_backup
from app.seed import SeedRefused, run_seed
from app.services.common import landed_costs_by_car, net_sale_eur
from app.storage import FileStoreError, LocalFileStore
from tests.conftest import MADE_UP_SETTINGS, MARKO, NOW, client_for, make_app
from tests.seeding import count, seed_app, stored_files, use_made_up_services

PDF = ("a.pdf", b"%PDF-1.4 test", "application/pdf")
LONG_AGO = datetime(2020, 1, 1)


@pytest.fixture
def store(tmp_path):
    return LocalFileStore(tmp_path / "files")


@pytest.fixture
def seeded(engine, store):
    return seed_app(engine, store)


@pytest.fixture
def new_engine(tmp_path):
    engine = db.make_engine(tmp_path / "new.db")
    yield engine
    engine.dispose()


def upload(client, car_id, status=201):
    response = client.post(f"/api/cars/{car_id}/documents", files={"file": PDF})
    assert response.status_code == status, response.text
    return response.json()


def test_sample_data_covers_every_stage(seeded):
    client, e = seeded.client, seeded.engine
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
    client = seeded.client
    with seeded.engine.connect() as conn:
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
    seeded.seed_again()  # only sample data: allowed
    seeded.client.post("/api/customers", json={"name": "Real Customer"})
    is_real = db.customers.c.name == "Real Customer"
    with pytest.raises(SeedRefused):
        seeded.seed_again()
    with pytest.raises(SeedRefused):
        seeded.seed_again(empty=True)
    assert seeded.count(db.customers, is_real) == 1
    seeded.seed_again(force=True)
    assert seeded.count(db.customers, is_real) == 0


def test_a_reset_keeps_the_people(seeded):
    seeded.client.post("/api/customers", json={"name": "Real Customer"})
    upload(seeded.client, 1)
    assert seeded.count(db.users) == 1
    seeded.seed_again(force=True)
    seeded.seed_again(empty=True)
    assert seeded.count(db.users) == 1


def test_a_reset_deletes_only_the_files_of_the_replaced_records(seeded):
    upload(seeded.client, 1)
    seeded.store.save("elsewhere/kept.pdf", PDF[1], PDF[2])
    seeded.seed_again(force=True)
    assert stored_files(seeded.store) == ["elsewhere/kept.pdf"]


def test_a_failed_reset_keeps_records_and_files(seeded, monkeypatch):
    upload(seeded.client, 1)

    def fail(_conn, _now):
        raise RuntimeError("the database write failed")

    monkeypatch.setattr(seed, "seed_sample", fail)
    with pytest.raises(RuntimeError):
        seeded.seed_again(force=True)
    assert seeded.count(db.documents) == 1 and len(stored_files(seeded.store)) == 1


def test_a_reset_succeeds_when_old_files_cant_be_deleted(seeded, monkeypatch):
    upload(seeded.client, 1)

    def unreachable(_store, _paths):
        raise FileStoreError("The file storage can't be reached.")

    monkeypatch.setattr(LocalFileStore, "delete", unreachable)
    assert "couldn't be deleted" in seeded.seed_again(force=True)
    assert seeded.count(db.documents) == 0


def test_seed_cli_exit_code(seeded, monkeypatch, capsys):
    use_made_up_services(monkeypatch, seed, seeded.engine, seeded.store)
    assert seed.main([]) == 0
    seeded.client.post("/api/suppliers", json={"name": "Real Supplier", "kind": "dealer"})
    assert seed.main([]) == 1
    assert "npm run seed -- --force" in capsys.readouterr().err


def test_seed_cli_names_the_database_host_before_doing_anything(monkeypatch, capsys):
    printed_before = []

    def record_output(*_args, **_options):
        printed_before.append(capsys.readouterr().out)
        return "Done."

    monkeypatch.setattr(config, "load_settings", lambda: MADE_UP_SETTINGS)
    monkeypatch.setattr(seed, "run_seed", record_output)
    assert seed.main([]) == 0
    assert "database.example" in printed_before[0]


def test_seed_cli_names_missing_settings(capsys):
    assert seed.main([]) == 1
    assert config.DATABASE_URL in capsys.readouterr().err


def test_seed_empty_gives_clean_database(new_engine, store):
    run_seed(new_engine, store, empty=True, now=NOW)
    for t in db.DATA_TABLES:
        assert count(new_engine, t) == 0


def test_new_database_is_filled_with_sample_data(new_engine):
    make_app(new_engine, seed_if_new=True)
    cars = count(new_engine, db.cars)
    assert cars > 30
    # A second start does not seed again.
    make_app(new_engine, seed_if_new=True)
    assert count(new_engine, db.cars) == cars


def test_remove_sample_data_keeps_real_rows(seeded):
    client = seeded.client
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
    e = seeded.engine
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


def authorship_rows(engine):
    with engine.connect() as conn:
        return {
            (table.name, row.id): (row.created_by, row.updated_by, row.created_at, row.updated_at)
            for table in db.DATA_TABLES
            if "updated_by" in table.c
            for row in conn.execute(select(table))
        }


def test_removing_sample_data_changes_nobodys_authorship(seeded):
    with seeded.engine.begin() as conn:
        for table in db.DATA_TABLES:
            conn.execute(table.update().values(updated_at=LONG_AGO))
    upload(seeded.client, 1)
    before = authorship_rows(seeded.engine)
    marko = client_for(seeded.app, MARKO)
    assert marko.post("/api/settings/remove-sample-data").status_code == 200
    after = authorship_rows(seeded.engine)
    assert ("cars", 1) in after
    assert after == {record: before[record] for record in after}


def test_documents_say_who_added_them(seeded):
    document = upload(seeded.client, 1)
    assert document["created_by"]["name"] == "Ana Kovač"
    assert document["updated_by"] == document["created_by"]
    assert document["created_at"] == document["updated_at"] == "2026-12-21T10:00:00"
    listed = client_for(seeded.app, MARKO).get("/api/cars/1/documents").json()
    assert listed == [document]


def unzip_snapshot(path, folder):
    with zipfile.ZipFile(path) as zf:
        return sqlite3.connect(zf.extract(SNAPSHOT_IN_ZIP, folder))


def test_backup_writes_a_zip(seeded, tmp_path):
    client = seeded.client
    car = client.get("/api/cars").json()["items"][0]
    upload(client, car["id"])
    backup = make_backup(seeded.engine, seeded.store, tmp_path / "backups", now=NOW)
    assert backup.path.name == "autoflow-20261221-100000.zip" and backup.missing_files == []
    with zipfile.ZipFile(backup.path) as zf:
        names = zf.namelist()
        uploads = [n for n in names if n.startswith(f"data/uploads/{car['id']}/")]
        assert [zf.read(n) for n in uploads] == [PDF[1]]
    assert "data/autoflow.db" in names
    assert client.get("/api/settings").json()["last_backup_at"] == "2026-12-21T10:00:00"


def test_backup_holds_every_row_of_every_table(seeded, tmp_path):
    upload(seeded.client, 1)
    backup = make_backup(seeded.engine, seeded.store, tmp_path / "backups", now=NOW)
    snapshot = unzip_snapshot(backup.path, tmp_path / "unzipped")
    for table in db.metadata.sorted_tables:
        copied = snapshot.execute(f"select count(*) from {table.name}").fetchone()[0]
        assert copied == seeded.count(table) > 0, table.name
    snapshot.close()


def test_backup_names_files_the_store_no_longer_has(seeded, tmp_path):
    upload(seeded.client, 1)
    upload(seeded.client, 2)
    gone = next(path for path in stored_files(seeded.store) if path.startswith("1/"))
    seeded.store.delete([gone])
    backup = make_backup(seeded.engine, seeded.store, tmp_path / "backups", now=NOW)
    assert backup.missing_files == [gone]
    with zipfile.ZipFile(backup.path) as zf:
        assert len([n for n in zf.namelist() if n.startswith("data/uploads/2/")]) == 1
