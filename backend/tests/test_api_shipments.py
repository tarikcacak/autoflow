"""Shipments: adding cars, the lock, moving every car in one transaction, and the arrival rules."""

import pytest
from sqlalchemy import select

from app import db
from app.matching import ANY_LANGUAGE_COLLATION
from tests.test_authorship import postgres_statements


def make_shipment(api, ref="TR-0142", mode="truck"):
    return api.ok(
        api.c.post(
            "/api/shipments", json={"reference": ref, "mode": mode, "carrier": "Balkan Trans"}
        ),
        201,
    )


def car_at(api, stage):
    car = api.car()
    return api.advance(car["id"], stage)


def test_adding_a_car_needs_the_same_stage(api, client):
    ship = make_shipment(api)
    paid = car_at(api, "paid")
    r = client.post(f"/api/shipments/{ship['id']}/cars/{paid['id']}")
    assert r.status_code == 409 and r.json()["error"]["code"] == "stage_mismatch"
    ready = car_at(api, "awaiting_pickup")
    ship = api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{ready['id']}"))
    assert ship["car_count"] == 1
    # A car belongs to at most one open shipment.
    other = make_shipment(api, "TR-0143")
    r = client.post(f"/api/shipments/{other['id']}/cars/{ready['id']}")
    assert r.status_code == 409 and "TR-0142" in r.json()["error"]["message"]


def test_shipment_lock_returns_409_naming_the_shipment(api, client):
    ship = make_shipment(api)
    car = car_at(api, "awaiting_pickup")
    api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "in_transit"})
    assert r.status_code == 409
    assert r.json()["error"] == {
        "code": "shipment_lock",
        "message": "This car is in shipment TR-0142. Move the shipment, or remove the car from it first.",
    }
    detail = api.ok(client.get(f"/api/cars/{car['id']}"))
    assert detail["actions"]["locked_by"] == "TR-0142" and detail["actions"]["next"] is None
    # Removing the car leaves its stage unchanged and unlocks it.
    api.ok(client.delete(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    assert api.ok(client.get(f"/api/cars/{car['id']}"))["stage"] == "awaiting_pickup"
    assert api.move(car["id"], "in_transit")["stage"] == "in_transit"


def test_moving_a_shipment_moves_every_car_and_lifts_the_lock_on_arrival(api, client):
    ship = make_shipment(api, "CN-0148", "container")
    cars = [car_at(api, "awaiting_pickup") for _ in range(3)]
    for c in cars:
        api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{c['id']}"))
    r = client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "arrived"})
    assert r.status_code == 409  # one step at a time
    ship = api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"}))
    assert ship["stage"] == "in_transit" and ship["departed_on"] == "2026-12-21"
    for c in cars:
        assert api.ok(client.get(f"/api/cars/{c['id']}"))["stage"] == "in_transit"
        ev = api.ok(client.get(f"/api/cars/{c['id']}/timeline"))[0]
        assert (
            ev["note"] == "Moved with shipment CN-0148" and ev["shipment"]["reference"] == "CN-0148"
        )
    ship = api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "arrived"}))
    assert ship["stage"] == "arrived" and ship["arrived_on"] == "2026-12-21"
    # Arrived: the cars move on their own.
    first = api.move(cars[0]["id"], "customs")
    assert first["stage"] == "customs" and first["shipment"] is None
    # The shipment can't go back once a car has moved on past Arrived.
    r = client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "shipment_moved_on"
    # Cars can't be added to an arrived shipment.
    late = car_at(api, "arrived")
    assert client.post(f"/api/shipments/{ship['id']}/cars/{late['id']}").status_code == 409


def test_shipment_can_move_back_while_no_car_moved_on(api, client):
    ship = make_shipment(api)
    car = car_at(api, "awaiting_pickup")
    api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"}))
    api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "arrived"}))
    ship = api.ok(client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"}))
    assert ship["stage"] == "in_transit" and ship["arrived_on"] is None
    assert api.ok(client.get(f"/api/cars/{car['id']}"))["actions"]["locked_by"] == "TR-0142"


def test_shipment_move_is_one_transaction(api, client, engine, monkeypatch):
    """If the move fails once its cars have moved, the cars and the shipment stay where they were."""
    ship = make_shipment(api)
    cars = [car_at(api, "awaiting_pickup") for _ in range(2)]
    for c in cars:
        api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{c['id']}"))

    from app.services import shipments as svc

    real = svc.set_stages

    def move_the_cars_then_fail(*a, **kw):
        real(*a, **kw)
        raise RuntimeError("disk full")

    monkeypatch.setattr(svc, "set_stages", move_the_cars_then_fail)
    with pytest.raises(RuntimeError):
        client.post(f"/api/shipments/{ship['id']}/move", json={"to_stage": "in_transit"})
    with engine.connect() as conn:
        stages = {
            r.stage
            for r in conn.execute(
                select(db.cars.c.stage).where(db.cars.c.id.in_([c["id"] for c in cars]))
            )
        }
        assert stages == {"awaiting_pickup"}
        assert (
            conn.execute(
                select(db.shipments.c.stage).where(db.shipments.c.id == ship["id"])
            ).scalar()
            == "awaiting_pickup"
        )


@pytest.mark.parametrize(
    ("reference", "status"), [("šped-1_0", 422), (" ŠPED-1_0 ", 422), ("ŠPED-110", 201)]
)
def test_a_reference_is_taken_in_any_case(api, client, reference, status):
    make_shipment(api, "Šped-1_0")
    r = client.post("/api/shipments", json={"reference": reference, "mode": "truck"})
    assert r.status_code == status


def test_a_reference_is_compared_the_same_way_whatever_the_database_locale(api, client, engine):
    path = f"/api/shipments/{make_shipment(api)['id']}"
    with postgres_statements(engine) as statements:
        api.ok(client.patch(path, json={"reference": "Šped-1"}))
    checks = [s for s in statements if ANY_LANGUAGE_COLLATION in s]
    assert len(checks) == 1 and "shipments.reference" in checks[0]


def test_shipment_reference_unique_and_delete_guard(api, client):
    ship = make_shipment(api)
    r = client.post("/api/shipments", json={"reference": "tr-0142", "mode": "truck"})
    assert r.status_code == 422 and "reference" in r.json()["error"]["fields"]
    car = car_at(api, "awaiting_pickup")
    api.ok(client.post(f"/api/shipments/{ship['id']}/cars/{car['id']}"))
    assert client.delete(f"/api/shipments/{ship['id']}").status_code == 409
    cands = api.ok(client.get(f"/api/shipments/{ship['id']}/candidates"))
    assert all(c["id"] != car["id"] for c in cands)
