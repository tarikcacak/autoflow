import json
from dataclasses import dataclass, field
from datetime import timedelta

import pytest

from app.i18n import LANGUAGES, stage_label, using_language
from app.services.copilot_lookups import LOOKUPS, run_lookup, tools
from app.stages import STAGE_KEYS
from app.storage import LocalFileStore
from tests.conftest import NOW
from tests.seeding import seed_app

EVERYTHING = 500
FIRST_PAGE = 20
NOBODY = {"total": 0, "page": 1}
PHONE = "+387 61 222 333"
EMAIL = "secret@contact.example"
NOTE = "Prefers calls after six"
CITY = "Goražde"
CONTACT_NAME = "Zlatan Contact"


@dataclass(frozen=True)
class PersonBuilder:
    name: str = "Š. Đurić"
    extra: dict = field(default_factory=dict)

    def build(self) -> dict:
        return {"name": self.name, "phone": PHONE, "email": EMAIL, "notes": NOTE, **self.extra}


@pytest.fixture
def seeded(engine, tmp_path):
    return seed_app(engine, LocalFileStore(tmp_path / "files"))


@pytest.fixture
def look(engine):
    def look_up(lookup: str, /, **arguments) -> dict:
        with engine.connect() as conn:
            return run_lookup(conn, NOW, lookup, json.dumps(arguments))

    return look_up


def shown_amount(value: dict | None) -> str | None:
    if value is None:
        return None
    sign = "-" if value["cents"] < 0 else ""
    units, cents = divmod(abs(value["cents"]), 100)
    return f"{sign}{units}.{cents:02d} {value['currency']}"


def every_car(client) -> list[dict]:
    params = {"status": "all", "page_size": EVERYTHING}
    return client.get("/api/cars", params=params).json()["items"]


def test_cars_match_what_the_inventory_shows(seeded, look):
    on_screen = every_car(seeded.client)
    found = look("find_cars", status="all")
    assert found["total"] == len(on_screen)
    assert len(found["cars"]) == FIRST_PAGE
    for car, shown in zip(found["cars"], on_screen, strict=False):
        assert car["car_id"] == shown["id"]
        assert car["stage"] == shown["stage_label"]
        assert car["days_in_stage"] == shown["days_in_stage"]
        assert (car["stuck"], car["days_over_limit"]) == (shown["stuck"], shown["over"])
        assert car["landed_cost"] == shown_amount(shown["landed_cost"])
        assert car["asking_price"] == shown_amount(shown["asking_price"])
        assert car["supplier"] == shown["supplier_name"]


def test_one_car_matches_its_page(seeded, look):
    for stage in ("delivered", "reserved", "in_transit"):
        [shown, *_] = [car for car in every_car(seeded.client) if car["stage"] == stage]
        address = f"/api/cars/{shown['id']}"
        totals = seeded.client.get(f"{address}/financials").json()
        costs = seeded.client.get(f"{address}/costs").json()
        sales = seeded.client.get(f"{address}/sales").json()
        events = seeded.client.get(f"{address}/timeline").json()
        car = look("get_car", car_id=shown["id"])
        for name in ("landed_cost", "net_sale", "profit", "sale_price", "sale_vat"):
            assert car["money"][name] == shown_amount(totals[name])
        assert car["money"]["margin_percent"] == totals["margin"]
        assert [c["amount"] for c in car["costs"]] == [shown_amount(c["amount"]) for c in costs]
        assert [e["to_stage"] for e in car["stage_history"]] == [e["to_label"] for e in events]
        assert [(s["customer"], s["deposit"]) for s in car["reservations_and_sales"]] == [
            (s["customer"]["name"], shown_amount(s["deposit"])) for s in sales
        ]


def test_the_dashboard_totals_match_the_dashboard(seeded, look):
    shown = seeded.client.get("/api/dashboard").json()
    found = look("get_dashboard")
    assert found["money_tied_up"] == shown_amount(shown["money_tied_up"])
    assert found["profit_this_month"] == shown_amount(shown["profit_this_month"])
    for name in ("total_cars", "stuck_total", "sold_this_month", "average_margin"):
        assert found[name] == shown[name]
    assert [(s["label"], s["count"], s["stuck"]) for s in found["stages"]] == [
        (s["label"], s["count"], s["stuck"]) for s in shown["stages"]
    ]
    assert [c["car_id"] for c in found["most_overdue_stuck_cars"]] == [
        c["id"] for c in shown["stuck"]
    ]
    assert [lead["customer"] for lead in found["follow_ups_due"]] == [
        lead["customer"]["name"] for lead in shown["follow_ups"]
    ]


@pytest.mark.parametrize("language", LANGUAGES)
def test_stage_names_follow_the_language(api, look, language):
    car = api.car()
    api.move(car["id"], "purchased")
    with using_language(language):
        purchased = stage_label("purchased")
        [found] = look("find_cars", text=car["vin"])["cars"]
        one = look("get_car", car_id=car["id"])
        [stage] = [s for s in look("get_dashboard")["stages"] if s["count"]]
    assert found["stage"] == one["stage"] == stage["label"] == purchased
    assert one["stage_history"][0]["to_stage"] == purchased


def test_cars_can_be_narrowed_down(api, look):
    old = api.car(year=2010, location="Mostar")
    new = api.car(year=2020, model="Passat")
    api.move(new["id"], "purchased")

    def ids(**arguments) -> list[int]:
        return [car["car_id"] for car in look("find_cars", **arguments)["cars"]]

    assert ids(text="volkswagen passat") == [new["id"]]
    assert ids(text=old["vin"][-6:]) == [old["id"]]
    assert ids(stages=["purchased", "paid"]) == [new["id"]]
    assert ids(year_to=2015) == ids(location="mostar") == [old["id"]]
    assert ids(sort_by="year") == [old["id"], new["id"]]
    assert ids(stuck=True) == ids(page=2) == ids(status="dropped") == []


def test_cars_without_a_sort_are_newest_first_whatever_the_order(api, look, clock):
    added = []
    for _ in range(3):
        added.append(api.car()["id"])
        clock.now += timedelta(days=1)
    for arguments in ({}, {"order": "asc"}, {"order": "desc"}):
        found = look("find_cars", **arguments)["cars"]
        assert [car["car_id"] for car in found] == added[::-1]


def test_cars_can_be_sorted_both_ways(api, look):
    old, new = api.car(year=2010)["id"], api.car(year=2020)["id"]
    for order, expected in (("asc", [old, new]), ("desc", [new, old])):
        found = look("find_cars", sort_by="year", order=order)["cars"]
        assert [car["car_id"] for car in found] == expected


def test_a_shipment_comes_with_its_cars(seeded, look):
    shown = seeded.client.get("/api/shipments").json()["items"]
    found = look("find_shipments")
    assert [s["reference"] for s in found["shipments"]] == [s["reference"] for s in shown]
    for shipment, on_screen in zip(found["shipments"], shown, strict=True):
        detail = seeded.client.get(f"/api/shipments/{on_screen['id']}").json()
        assert shipment["stage"] == on_screen["stage_label"]
        assert {c["vin"] for c in shipment["cars"]} == {c["vin"] for c in detail["cars"]}
    reference = shown[0]["reference"]
    assert look("find_shipments", text=reference.lower())["total"] == 1


def test_customers_come_with_what_they_bought(api, look):
    car = api.car()
    api.advance(car["id"], "sold")
    [amra] = look("find_customers", name="amra hodž")["customers"]
    [deal] = amra["reservations_and_purchases"]
    assert (deal["car_id"], deal["deal_status"]) == (car["id"], "sold")
    assert (deal["sale_price"], deal["net_sale"]) == ("14040.00 EUR", "12000.00 EUR")
    assert deal["sold_on"] == "2026-12-18"


def test_suppliers_come_with_their_cars(api, look):
    supplier = api.supplier(name="Brenner", kind="auction")
    car = api.car(supplier_id=supplier["id"])
    [found] = look("find_suppliers", name="brenn", kind="auction")["suppliers"]
    assert (found["name"], found["kind"], found["car_count"]) == ("Brenner", "auction", 1)
    assert found["newest_cars"][0]["car_id"] == car["id"]
    assert look("find_suppliers", country="Norway")["total"] == 0


def test_leads_are_found_by_customer_and_by_car(api, look):
    car, customer = api.car(), api.customer()
    body = {"customer_id": customer["id"], "car_id": car["id"], "follow_up_on": "2026-12-01"}
    api.ok(api.c.post("/api/leads", json={**body, "notes": NOTE}), 201)
    for arguments in ({"customer_id": customer["id"]}, {"car_id": car["id"]}, {"overdue": True}):
        [lead] = look("find_leads", **arguments)["leads"]
        assert (lead["customer"], lead["car_id"]) == (customer["name"], car["id"])
        assert lead["overdue"] is True
    assert look("find_leads", status="won")["total"] == 0


@pytest.mark.parametrize("typed", [PHONE, "222 333", EMAIL, "contact.example", NOTE, CITY])
def test_a_contact_detail_or_a_note_finds_nobody(api, look, typed):
    customer = PersonBuilder(extra={"city": CITY}).build()
    supplier = PersonBuilder(extra={"kind": "dealer", "contact_name": CONTACT_NAME}).build()
    api.ok(api.c.post("/api/customers", json=customer), 201)
    api.ok(api.c.post("/api/suppliers", json=supplier), 201)
    assert look("find_customers", name="š. đ")["total"] == 1
    assert look("find_customers", name=typed) == {**NOBODY, "customers": []}
    assert look("find_suppliers", name=typed) == {**NOBODY, "suppliers": []}
    assert look("find_suppliers", name=CONTACT_NAME) == {**NOBODY, "suppliers": []}
    assert look("find_cars", text=typed, status="all") == {**NOBODY, "cars": []}
    assert look("find_shipments", text=typed) == {**NOBODY, "shipments": []}


def test_a_note_on_a_lead_is_no_way_to_find_it():
    assert not {"text", "q", "notes"} & LOOKUPS["find_leads"].arguments.model_fields.keys()


@pytest.mark.parametrize(
    "name, arguments, problem",
    [
        ("delete_car", "{}", "no lookup named delete_car"),
        ("get_car", "{}", "car_id"),
        ("get_car", '{"car_id": 999}', "999"),
        ("get_car", '{"car_id": 99999999999}', "car_id"),
        ("get_car", "not json", "Invalid JSON"),
        ("find_cars", '{"stages": ["flying"]}', "stages"),
        ("find_customers", '{"phone": "061"}', "phone"),
        ("find_leads", '{"status": "asleep"}', "status"),
        ("find_cars", '{"text": "Golf\\u0000"}', "Control characters"),
        ("find_customers", '{"name": "Amra\\u0000"}', "Control characters"),
        ("find_suppliers", '{"country": "Germany\\u0000"}', "Control characters"),
    ],
)
def test_a_lookup_that_cannot_run_says_why(engine, name, arguments, problem):
    with engine.connect() as conn:
        assert problem in run_lookup(conn, NOW, name, arguments)["error"]


def test_every_lookup_is_offered_with_its_arguments():
    offered = {tool["function"]["name"]: tool["function"]["parameters"] for tool in tools()}
    assert offered.keys() == LOOKUPS.keys()
    stages = offered["find_cars"]["properties"]["stages"]
    assert all(stage in json.dumps(stages) for stage in STAGE_KEYS)


def test_a_supplier_with_many_cars_shows_only_the_newest(api, look, monkeypatch):
    monkeypatch.setattr("app.services.copilot_lookups.NEWEST_CARS", 1)
    supplier = api.supplier()
    api.car(supplier_id=supplier["id"])
    newest = api.car(supplier_id=supplier["id"])
    [found] = look("find_suppliers")["suppliers"]
    assert found["car_count"] == 2
    assert [car["car_id"] for car in found["newest_cars"]] == [newest["id"]]
