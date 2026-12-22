"""Regression tests for the issues found in the review of mvp against main (see docs/STATUS.md)."""

import zipfile
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import backup, db
from app.backup import make_backup
from app.main import create_app
from app.seed import run_seed
from app.services import settings as settings_service

NOW = datetime(2026, 12, 21, 10, 0)
PDF = ("contract.pdf", b"%PDF-1.4 a real contract", "application/pdf")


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


def sample_car(client, stage="listed"):
    return client.get("/api/cars", params={"stage": stage}).json()["items"][0]


# 1. Remove sample data keeps real work done on a sample car.


def test_remove_sample_data_keeps_a_sample_car_with_real_records(seeded):
    d, app, c = seeded
    car = sample_car(c)
    buyer = c.post("/api/customers", json={"name": "Real Buyer"}).json()
    assert (
        c.post(
            f"/api/cars/{car['id']}/costs",
            json={
                "category": "repair",
                "description": "Real repair",
                "amount": {"cents": 50000, "currency": "EUR"},
            },
        ).status_code
        == 201
    )
    assert (
        c.post(
            f"/api/cars/{car['id']}/reserve",
            json={
                "customer_id": buyer["id"],
                "deposit": {"cents": 100000, "currency": "EUR"},
                "reserved_on": "2026-12-21",
            },
        ).status_code
        == 200
    )
    doc = c.post(f"/api/cars/{car['id']}/documents", files={"file": PDF}).json()
    stored = d / "uploads" / str(car["id"])
    assert len(list(stored.iterdir())) == 1

    assert c.post("/api/settings/remove-sample-data").status_code == 200

    kept = c.get(f"/api/cars/{car['id']}").json()
    assert kept["stage"] == "reserved" and kept["is_sample"] is False
    costs = c.get(f"/api/cars/{car['id']}/costs").json()
    assert "Real repair" in [x["description"] for x in costs]
    assert any(
        x["category"] == "purchase" for x in costs
    )  # its sample history stays with it, so it still adds up
    sale = c.get(f"/api/cars/{car['id']}/sales").json()[0]
    assert (
        sale["deposit"] == {"cents": 100000, "currency": "EUR"}
        and sale["customer"]["name"] == "Real Buyer"
    )
    assert c.get(f"/api/documents/{doc['id']}/file").content == PDF[1]
    # The kept car's sample supplier is still there, and the rest of the sample data is gone.
    assert c.get(f"/api/suppliers/{kept['supplier_id']}").status_code == 200
    assert count(app.state.engine, db.cars) == 1
    assert c.get("/api/settings").json()["has_sample_data"] is False


def test_remove_sample_data_still_removes_sample_cars_that_were_only_moved(seeded):
    _, app, c = seeded
    car = sample_car(c)
    assert (
        c.post(f"/api/cars/{car['id']}/move", json={"to_stage": "reconditioning"}).status_code
        == 200
    )
    c.post("/api/settings/remove-sample-data")
    assert c.get(f"/api/cars/{car['id']}").status_code == 404
    assert count(app.state.engine, db.cars) == 0


# 2. Only this machine, and only AutoFlow's own pages, can use the API.


def test_requests_for_another_host_name_are_refused(client):
    resp = client.get("/api/customers", headers={"Host": "evil.example:8000"})
    assert resp.status_code == 400 and resp.json()["error"]["code"] == "bad_host"
    for host in ("127.0.0.1:8000", "localhost:5173", "[::1]:8000"):
        assert client.get("/api/health", headers={"Host": host}).status_code == 200


def test_extra_host_names_can_be_allowed(data_dir, clock, monkeypatch):
    monkeypatch.setenv("AUTOFLOW_ALLOWED_HOSTS", "192.168.1.20, autoflow.office")
    app = create_app(data_dir=data_dir, clock=clock, seed_if_new=False)
    with TestClient(app, base_url="http://192.168.1.20:8000") as c:
        assert c.get("/api/health").status_code == 200
        assert c.get("/api/health", headers={"Host": "autoflow.office"}).status_code == 200
        assert c.get("/api/health", headers={"Host": "evil.example"}).status_code == 400


@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "https://evil.example"},
        {"Origin": "null"},
        {"Sec-Fetch-Site": "cross-site"},
    ],
)
def test_changes_from_other_sites_are_refused(api, client, headers):
    car = api.car()
    for resp in (
        client.post("/api/settings/remove-sample-data", headers=headers),
        client.post(f"/api/cars/{car['id']}/documents", files={"file": PDF}, headers=headers),
        client.delete(f"/api/cars/{car['id']}", headers=headers),
    ):
        assert resp.status_code == 403 and resp.json()["error"]["code"] == "cross_site"
    assert client.get(f"/api/cars/{car['id']}/documents").json() == []


def test_changes_from_autoflow_pages_and_tools_are_allowed(api, client):
    car = api.car()
    for headers in (
        {"Origin": "http://127.0.0.1:5173", "Sec-Fetch-Site": "same-site"},
        {"Origin": "http://localhost:8000", "Sec-Fetch-Site": "same-origin"},
        {},
    ):  # no Origin: curl, scripts and the tests themselves
        resp = client.post(f"/api/cars/{car['id']}/documents", files={"file": PDF}, headers=headers)
        assert resp.status_code == 201


# 3. Editing a sale keeps the selling rules.


@pytest.fixture
def sold(api, client):
    car = api.car()
    api.advance(car["id"], "sold")
    return next(
        s for s in client.get(f"/api/cars/{car['id']}/sales").json() if s["status"] == "sold"
    )


def test_editing_a_sale_refuses_vat_not_below_the_price(client, sold):
    price = sold["sale_price"]["cents"]
    for vat in (price, price * 2):
        resp = client.patch(f"/api/sales/{sold['id']}", json={"sale_vat_cents": vat})
        assert resp.status_code == 422 and "sale_vat_cents" in resp.json()["error"]["fields"]
    resp = client.patch(
        f"/api/sales/{sold['id']}",
        json={"sale_price": {"cents": sold["sale_vat"]["cents"], "currency": "EUR"}},
    )
    assert resp.status_code == 422 and "sale_vat_cents" in resp.json()["error"]["fields"]


def test_editing_a_sale_refuses_dates_out_of_order(client, sold):
    resp = client.patch(f"/api/sales/{sold['id']}", json={"sold_on": "2020-01-01"})
    assert resp.status_code == 422 and "sold_on" in resp.json()["error"]["fields"]
    resp = client.patch(f"/api/sales/{sold['id']}", json={"reserved_on": "2030-01-01"})
    assert resp.status_code == 422 and "sold_on" in resp.json()["error"]["fields"]


def test_editing_a_sale_still_accepts_valid_changes(client, sold):
    resp = client.patch(
        f"/api/sales/{sold['id']}", json={"sale_vat_cents": 0, "notes": "Paid in cash"}
    )
    assert resp.status_code == 200 and resp.json()["sale_vat"]["cents"] == 0


def test_editing_a_delivery_date_before_the_sale_is_refused(api, client):
    car = api.car()
    api.advance(car["id"], "delivered")
    sale = next(
        s for s in client.get(f"/api/cars/{car['id']}/sales").json() if s["status"] == "sold"
    )
    resp = client.patch(f"/api/sales/{sale['id']}", json={"delivered_on": "2020-01-01"})
    assert resp.status_code == 422 and "delivered_on" in resp.json()["error"]["fields"]


# 4. A backup is recorded only once it is written.


def _last_backup(data_dir):
    engine = db.make_engine(data_dir / "autoflow.db")
    try:
        with engine.connect() as conn:
            return settings_service.get_value(conn, "last_backup_at")
    finally:
        engine.dispose()


def test_a_failed_backup_is_not_recorded(seeded, tmp_path, monkeypatch):
    d, _, _ = seeded
    out = tmp_path / "backups"

    def disk_full(*args, **kwargs):
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(backup.zipfile.ZipFile, "write", disk_full)
    with pytest.raises(OSError):
        make_backup(d, out, NOW)
    assert _last_backup(d) is None
    assert list(out.iterdir()) == []  # no half-written zip is left behind


def test_a_finished_backup_is_recorded_in_the_app_and_in_the_zip(seeded, tmp_path):
    d, _, _ = seeded
    path = make_backup(d, tmp_path / "backups", NOW)
    assert _last_backup(d) == "2026-12-21T10:00:00"
    with zipfile.ZipFile(path) as zf:
        zf.extract("data/autoflow.db", tmp_path / "unzipped")
    assert _last_backup(tmp_path / "unzipped" / "data") == "2026-12-21T10:00:00"


def test_backup_command_reports_a_failure_plainly(seeded, monkeypatch, capsys):
    monkeypatch.setattr(
        backup, "make_backup", lambda: (_ for _ in ()).throw(OSError("No space left on device"))
    )
    assert backup.main() == 1
    assert "The backup failed and nothing was recorded" in capsys.readouterr().err


# 5. Files on disk follow the database: they change only when the database change is saved.


def test_a_deleted_document_keeps_its_file_if_the_request_fails(api, client, data_dir, monkeypatch):
    car = api.car()
    doc = api.ok(client.post(f"/api/cars/{car['id']}/documents", files={"file": PDF}), 201)
    folder = data_dir / "uploads" / str(car["id"])

    from app import files

    real_file_path = files.file_path

    def then_fail(conn, uploads, doc_id):
        real_file_path(conn, uploads, doc_id)
        conn.execute(db.documents.delete().where(db.documents.c.id == doc_id))
        raise RuntimeError("the database write failed")

    monkeypatch.setattr(files, "file_path", then_fail)
    with pytest.raises(RuntimeError):
        client.delete(f"/api/documents/{doc['id']}")
    monkeypatch.setattr(files, "file_path", real_file_path)
    assert len(list(folder.iterdir())) == 1
    assert client.get(f"/api/documents/{doc['id']}/file").content == PDF[1]
    # Deleting for real removes the file after the row is gone.
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert list(folder.iterdir()) == []


def test_a_failed_upload_leaves_no_file_behind(api, client, data_dir, monkeypatch):
    car = api.car()
    from app import files

    real_doc_out = files.doc_out

    def fail(d):
        raise RuntimeError("the database write failed")

    monkeypatch.setattr(files, "doc_out", fail)
    with pytest.raises(RuntimeError):
        client.post(f"/api/cars/{car['id']}/documents", files={"file": PDF})
    monkeypatch.setattr(files, "doc_out", real_doc_out)
    folder = data_dir / "uploads" / str(car["id"])
    assert not folder.exists() or list(folder.iterdir()) == []
    assert client.get(f"/api/cars/{car['id']}/documents").json() == []


def test_removing_sample_data_keeps_files_if_the_request_fails(seeded, monkeypatch):
    d, app, c = seeded
    car = sample_car(c)
    # Give a sample car a sample document, as if the seed had one.
    c.post(f"/api/cars/{car['id']}/documents", files={"file": PDF})
    with app.state.engine.begin() as conn:
        conn.execute(db.documents.update().values(is_sample=True))
    folder = d / "uploads" / str(car["id"])
    assert len(list(folder.iterdir())) == 1

    from app.routes import settings as settings_route

    def fail(conn):
        raise RuntimeError("failed after deleting the rows")

    real_get_settings = settings_route.settings.get_settings
    monkeypatch.setattr(settings_route.settings, "get_settings", fail)
    with pytest.raises(RuntimeError):
        c.post("/api/settings/remove-sample-data")
    assert len(list(folder.iterdir())) == 1
    assert count(app.state.engine, db.cars) > 30  # the rows came back too

    monkeypatch.setattr(settings_route.settings, "get_settings", real_get_settings)
    assert c.post("/api/settings/remove-sample-data").status_code == 200
    assert not folder.exists() or list(folder.iterdir()) == []


# Second review: leads and shipments count as real work, and a backup reports exactly what happened.


def test_a_real_lead_keeps_its_sample_car(seeded):
    _, _, c = seeded
    car = sample_car(c)
    buyer = c.post("/api/customers", json={"name": "Real Lead"}).json()
    lead = c.post(
        "/api/leads",
        json={"customer_id": buyer["id"], "car_id": car["id"], "notes": "Wants a test drive"},
    ).json()
    c.post("/api/settings/remove-sample-data")
    assert c.get(f"/api/cars/{car['id']}").json()["is_sample"] is False
    assert (
        c.get(f"/api/leads/{lead['id']}").json()["car"]["id"] == car["id"]
    )  # the lead keeps its car


def test_putting_a_sample_car_in_a_shipment_keeps_it(seeded):
    _, _, c = seeded
    loose = next(
        x
        for x in c.get("/api/cars", params={"stage": "in_transit"}).json()["items"]
        if not x["shipment"]
    )
    ship = c.post(
        "/api/shipments", json={"reference": "TR-9001", "mode": "truck", "stage": "in_transit"}
    ).json()
    assert c.post(f"/api/shipments/{ship['id']}/cars/{loose['id']}").status_code == 200
    c.post("/api/settings/remove-sample-data")
    kept = c.get(f"/api/shipments/{ship['id']}").json()
    assert [x["id"] for x in kept["cars"]] == [loose["id"]]
    assert c.get(f"/api/cars/{loose['id']}").json()["shipment"]["reference"] == "TR-9001"


def test_a_complete_backup_whose_time_cant_be_saved_says_so(seeded, tmp_path, monkeypatch, capsys):
    from sqlalchemy.exc import OperationalError

    d, _, _ = seeded
    real_record = backup._record_backup

    def locked_live_db(db_file, stamp):
        if db_file == d / "autoflow.db":
            raise OperationalError("UPDATE settings", {}, Exception("database is locked"))
        real_record(db_file, stamp)

    monkeypatch.setattr(backup, "_record_backup", locked_live_db)
    with pytest.raises(backup.BackupNotRecorded) as err:
        make_backup(d, tmp_path / "backups", NOW)
    assert err.value.path.exists()  # the zip is complete
    assert _last_backup(d) is None

    monkeypatch.setattr(backup.config, "data_dir", lambda: d)
    monkeypatch.setattr(backup.config, "backup_dir", lambda: tmp_path / "backups2")
    monkeypatch.setattr(backup, "datetime", type("T", (), {"now": staticmethod(lambda: NOW)}))
    assert backup.main() == 0
    out = capsys.readouterr()
    assert "Backup written to" in out.out and "Settings still shows the previous backup" in out.err


def test_a_database_error_during_the_copy_is_reported_plainly(seeded, monkeypatch, capsys):
    import sqlite3

    monkeypatch.setattr(
        backup,
        "make_backup",
        lambda: (_ for _ in ()).throw(sqlite3.OperationalError("disk I/O error")),
    )
    assert backup.main() == 1
    assert "The backup failed and nothing was recorded: disk I/O error" in capsys.readouterr().err
