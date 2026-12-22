"""Moving cars through the API: one step, entry requirements, cancel, drop, restore, delete."""

from sqlalchemy import select

from app import db
from app.stages import STAGE_KEYS


def test_every_forward_and_back_transition(api, client):
    car = api.car()
    cid = car["id"]
    for i in range(1, len(STAGE_KEYS)):
        car = api.advance(cid, STAGE_KEYS[i])
        assert car["stage"] == STAGE_KEYS[i]
    # Back one step from every stage down to Listed (Reserved -> Listed is a cancel, tested separately).
    for to in ("sold", "reserved"):
        car = api.move(cid, to)
        assert car["stage"] == to
    # Sold -> Reserved cleared the sale price and kept the reservation.
    sales = api.ok(client.get(f"/api/cars/{cid}/sales"))
    assert (
        sales[0]["status"] == "reserved" and sales[0]["sale_price"] is None and sales[0]["customer"]
    )


def test_back_moves_in_early_stages(api):
    car = api.car()
    api.advance(car["id"], "customs")
    assert api.move(car["id"], "arrived")["stage"] == "arrived"
    assert api.move(car["id"], "customs")["stage"] == "customs"


def test_skip_is_rejected_with_409(api, client):
    car = api.car()
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "paid"})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "skip"


def test_entry_requirements(api, client):
    sup = api.supplier()["id"]
    # No VIN: can't go to Purchased.
    car = api.ok(
        client.post(
            "/api/cars", json={"make": "Audi", "model": "A4", "year": 2019, "supplier_id": sup}
        ),
        201,
    )
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "purchased"})
    assert r.status_code == 409 and "VIN" in r.json()["error"]["message"]
    api.ok(client.patch(f"/api/cars/{car['id']}", json={"vin": api.vin()}))
    api.move(car["id"], "purchased")
    # No purchase cost: can't go to Paid.
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "paid"})
    assert r.status_code == 409 and "purchase cost" in r.json()["error"]["message"]
    # Listed -> Reserved needs the reservation form.
    car2 = api.car()
    api.advance(car2["id"], "listed")
    r = client.post(f"/api/cars/{car2['id']}/move", json={"to_stage": "reserved"})
    assert r.status_code == 409
    r = client.post(
        f"/api/cars/{car2['id']}/reserve",
        json={"deposit": {"cents": 1000, "currency": "EUR"}, "reserved_on": "2026-12-20"},
    )
    assert r.status_code == 422 and "customer_id" in r.json()["error"]["fields"]
    # Reserved -> Sold needs price, VAT and date.
    api.advance(car2["id"], "reserved")
    r = client.post(
        f"/api/cars/{car2['id']}/sell",
        json={"sale_price": {"cents": 100000, "currency": "EUR"}, "sold_on": "2026-12-20"},
    )
    assert r.status_code == 422 and "sale_vat_cents" in r.json()["error"]["fields"]
    # Sold -> Delivered needs a delivery date.
    api.advance(car2["id"], "sold")
    r = client.post(f"/api/cars/{car2['id']}/deliver", json={})
    assert r.status_code == 422


def test_cancel_sale_returns_to_listed_and_records_deposit(api, client):
    car = api.car()
    api.advance(car["id"], "sold")
    r = client.post(f"/api/cars/{car['id']}/cancel-sale", json={})
    assert r.status_code == 422  # must say kept or refunded
    car = api.ok(
        client.post(
            f"/api/cars/{car['id']}/cancel-sale",
            json={"deposit_outcome": "kept", "note": "Changed mind"},
        )
    )
    assert car["stage"] == "listed"
    sale = api.ok(client.get(f"/api/cars/{car['id']}/sales"))[0]
    assert (
        sale["status"] == "cancelled"
        and sale["deposit_outcome"] == "kept"
        and sale["cancelled_on"] == "2026-12-21"
    )
    events = api.ok(client.get(f"/api/cars/{car['id']}/timeline"))
    assert events[0]["kind"] == "cancel" and "deposit kept" in events[0]["note"]
    # The car can be reserved again with a new sale.
    car = api.advance(car["id"], "reserved")
    assert car["stage"] == "reserved"


def test_reserved_back_to_listed_is_a_cancel(api, client):
    car = api.car()
    api.advance(car["id"], "reserved")
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "listed"})
    assert r.status_code == 422
    car = api.move(car["id"], "listed", deposit_outcome="refunded")
    assert car["stage"] == "listed"
    sale = api.ok(client.get(f"/api/cars/{car['id']}/sales"))[0]
    assert sale["status"] == "cancelled" and sale["deposit_outcome"] == "refunded"


def test_cancel_not_allowed_from_listed(api, client):
    car = api.car()
    api.advance(car["id"], "listed")
    r = client.post(f"/api/cars/{car['id']}/cancel-sale", json={"deposit_outcome": "kept"})
    assert r.status_code == 409


def test_drop_and_restore_only_from_sourcing(api, client):
    car = api.car()
    r = client.post(f"/api/cars/{car['id']}/drop", json={})
    assert r.status_code == 422
    car = api.ok(client.post(f"/api/cars/{car['id']}/drop", json={"reason": "Too much rust"}))
    assert car["status"] == "dropped"
    # Dropped cars leave the board but are still found by search.
    board = api.ok(client.get("/api/cars/board"))
    assert all(c["id"] != car["id"] for s in board["stages"] for c in s["cars"])
    found = api.ok(client.get("/api/cars", params={"q": car["vin"], "status": "all"}))
    assert found["total"] == 1
    r = client.post(f"/api/cars/{car['id']}/move", json={"to_stage": "purchased"})
    assert r.status_code == 409
    car = api.ok(client.post(f"/api/cars/{car['id']}/restore"))
    assert car["status"] == "active" and car["stage"] == "sourcing"
    kinds = [e["kind"] for e in api.ok(client.get(f"/api/cars/{car['id']}/timeline"))]
    assert kinds[:2] == ["restore", "drop"]

    other = api.car()
    api.advance(other["id"], "purchased")
    assert client.post(f"/api/cars/{other['id']}/drop", json={"reason": "x"}).status_code == 409
    assert client.post(f"/api/cars/{other['id']}/restore").status_code == 409


def test_delete_only_empty_sourcing_car(api, client, engine):
    empty = api.car(purchase_cents=None)
    assert client.delete(f"/api/cars/{empty['id']}").status_code == 204
    assert client.get(f"/api/cars/{empty['id']}").status_code == 404
    with engine.connect() as conn:
        assert (
            conn.execute(
                select(db.stage_events).where(db.stage_events.c.car_id == empty["id"])
            ).first()
            is None
        )
    with_cost = api.car()
    assert client.delete(f"/api/cars/{with_cost['id']}").status_code == 409
    moved = api.car(purchase_cents=None)
    api.move(moved["id"], "purchased")
    assert client.delete(f"/api/cars/{moved['id']}").status_code == 409


def test_every_move_writes_a_timeline_event(api, client):
    car = api.car()
    api.move(car["id"], "purchased", note="Deal agreed by phone")
    api.move(car["id"], "sourcing")
    events = api.ok(client.get(f"/api/cars/{car['id']}/timeline"))
    assert [(e["from_stage"], e["to_stage"]) for e in events] == [
        ("purchased", "sourcing"),
        ("sourcing", "purchased"),
        (None, "sourcing"),
    ]
    assert events[1]["note"] == "Deal agreed by phone"
    assert events[0]["at"] == "2026-12-21T10:00:00"
