"""Cars: VIN rules, the add-car form, list filters, sorting and paging, and the error format."""

import pytest


def test_add_car_with_purchase_cost_in_six_fields(api, client):
    sup = api.supplier()["id"]
    body = {
        "make": "Škoda",
        "model": "Octavia",
        "year": 2020,
        "supplier_id": sup,
        "vin": "tmbjj7ne1l0123456",
        "purchase_cost": {"cents": 1290000, "currency": "EUR"},
    }
    car = api.ok(client.post("/api/cars", json=body), 201)
    assert car["vin"] == "TMBJJ7NE1L0123456"
    assert car["stage"] == "sourcing"
    assert car["landed_cost"] == {"cents": 1290000, "currency": "EUR"}
    costs = api.ok(client.get(f"/api/cars/{car['id']}/costs"))
    assert costs[0]["category"] == "purchase"


def test_vin_rules(api, client):
    sup = api.supplier()["id"]
    base = {"make": "Audi", "model": "A4", "year": 2019, "supplier_id": sup}
    for bad in (
        "SHORT",
        "WVWZZZ1KZAW12345I",
        "WVWZZZ1KZAW12345O",
        "WVWZZZ1KZAW12345Q",
        "WVWZZZ1KZAW1234567",
    ):
        r = client.post("/api/cars", json={**base, "vin": bad})
        assert r.status_code == 422, bad
        err = r.json()["error"]
        assert "vin" in err["fields"] and err["code"] == "invalid"
    car = api.ok(client.post("/api/cars", json={**base, "vin": "WAUZZZ8K9KA123456"}), 201)
    r = client.post("/api/cars", json={**base, "vin": "WAUZZZ8K9KA123456"})
    assert r.status_code == 422 and "already" in r.json()["error"]["fields"]["vin"]
    # Once dropped, the VIN may be used again.
    api.ok(client.post(f"/api/cars/{car['id']}/drop", json={"reason": "Not bought"}))
    api.ok(client.post("/api/cars", json={**base, "vin": "WAUZZZ8K9KA123456"}), 201)
    # Restoring the dropped one now clashes.
    assert client.post(f"/api/cars/{car['id']}/restore").status_code == 422


def test_vin_optional_in_sourcing_but_required_after(api, client):
    car = api.car()
    api.move(car["id"], "purchased")
    r = client.patch(f"/api/cars/{car['id']}", json={"vin": None})
    assert r.status_code == 422


def test_required_fields(client):
    r = client.post("/api/cars", json={"make": "", "model": ""})
    assert r.status_code == 422
    assert set(r.json()["error"]["fields"]) >= {"make", "model"}
    r = client.post("/api/cars", json={"model": "x"})
    assert r.status_code == 422 and "make" in r.json()["error"]["fields"]


def test_list_search_filters_sort_and_paging(api, client):
    sup = api.supplier()["id"]
    for make, model, year, loc in [
        ("BMW", "320d", 2018, "Sarajevo yard"),
        ("BMW", "X3", 2020, "Hamburg"),
        ("Audi", "A4", 2019, "Sarajevo yard"),
        ("Toyota", "Corolla", 2021, "Showroom"),
    ]:
        api.car(make=make, model=model, year=year, location=loc, supplier_id=sup)
    r = api.ok(client.get("/api/cars", params={"q": "bmw"}))
    assert r["total"] == 2
    r = api.ok(client.get("/api/cars", params={"q": "BMW X3"}))
    assert r["total"] == 1
    r = api.ok(client.get("/api/cars", params={"make": "bmw", "year_from": 2019}))
    assert [c["model"] for c in r["items"]] == ["X3"]
    r = api.ok(
        client.get("/api/cars", params={"location": "sarajevo", "sort": "year", "order": "desc"})
    )
    assert [c["year"] for c in r["items"]] == [2019, 2018]
    r = api.ok(
        client.get("/api/cars", params={"sort": "make", "order": "asc", "page": 2, "page_size": 2})
    )
    assert r["total"] == 4 and [c["make"] for c in r["items"]] == ["BMW", "Toyota"]
    r = api.ok(client.get("/api/cars", params={"stage": ["sourcing", "purchased"]}))
    assert r["total"] == 4
    r = client.get("/api/cars", params={"page_size": 0})
    assert r.status_code == 422 and r.json()["error"]["code"] == "invalid"


@pytest.mark.parametrize(
    ("filters", "found"),
    [
        ({"make": "šKODA"}, True),
        ({"make": "Škod"}, False),
        ({"make": "Škod_"}, False),
        ({"make": "%"}, False),
        ({"location": "ČAPLJINA 100%"}, True),
        ({"location": "yard"}, True),
        ({"location": "1_0"}, False),
        ({"location": "%yard%"}, False),
    ],
)
def test_make_and_location_filters_ignore_case_and_take_text_as_typed(api, client, filters, found):
    api.car(make="Škoda", location="Čapljina 100% yard")
    assert api.ok(client.get("/api/cars", params=filters))["total"] == int(found)


def test_not_found_uses_error_format(client):
    r = client.get("/api/cars/999")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Car 999 was not found."}}


def test_board_cards_and_allowed_moves(api, client):
    car = api.car()
    board = api.ok(client.get("/api/cars/board"))
    sourcing = next(s for s in board["stages"] if s["key"] == "sourcing")
    card = next(c for c in sourcing["cars"] if c["id"] == car["id"])
    assert card["vin_tail"] == car["vin"][-6:]
    assert card["actions"]["next"] == "purchased" and card["actions"]["back"] is None
    assert [p["key"] for p in board["phases"]] == [
        "buying",
        "shipping",
        "clearing",
        "preparing",
        "selling",
    ]


def test_people_crud_and_delete_guards(api, client):
    sup = api.supplier()
    car = api.car(supplier_id=sup["id"])
    detail = api.ok(client.get(f"/api/suppliers/{sup['id']}"))
    assert [c["id"] for c in detail["cars"]] == [car["id"]]
    assert client.delete(f"/api/suppliers/{sup['id']}").status_code == 409
    assert client.post("/api/suppliers", json={"name": "X", "kind": "shop"}).status_code == 422

    cust = api.customer("Dino Kovačević")
    lead = api.ok(
        client.post(
            "/api/leads",
            json={
                "customer_id": cust["id"],
                "car_id": car["id"],
                "follow_up_on": "2026-12-19",
                "notes": "Call back",
            },
        ),
        201,
    )
    assert lead["overdue"] and lead["status"] == "new"
    assert client.delete(f"/api/customers/{cust['id']}").status_code == 409
    detail = api.ok(client.get(f"/api/customers/{cust['id']}"))
    assert detail["leads"][0]["id"] == lead["id"]
    assert api.ok(client.get("/api/leads", params={"overdue": True}))["total"] == 1
    api.ok(client.patch(f"/api/leads/{lead['id']}", json={"status": "lost"}))
    assert api.ok(client.get("/api/leads", params={"overdue": True}))["total"] == 0
    assert client.delete(f"/api/leads/{lead['id']}").status_code == 204
    assert client.delete(f"/api/customers/{cust['id']}").status_code == 204


def test_documents_upload_and_limits(api, client, data_dir):
    car = api.car()
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 100
    doc = api.ok(
        client.post(
            f"/api/cars/{car['id']}/documents", files={"file": ("front.png", png, "image/png")}
        ),
        201,
    )
    assert doc["kind"] == "photo"
    stored = list((data_dir / "uploads" / str(car["id"])).iterdir())
    assert len(stored) == 1 and stored[0].name != "front.png"
    r = client.get(doc["url"])
    assert r.status_code == 200 and r.content == png
    r = client.post(
        f"/api/cars/{car['id']}/documents",
        files={"file": ("x.exe", b"MZ", "application/x-msdownload")},
    )
    assert r.status_code == 422
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert not stored[0].exists()
