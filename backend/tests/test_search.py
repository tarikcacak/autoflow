from dataclasses import asdict, dataclass

import pytest
from sqlalchemy import event, select
from sqlalchemy.dialects import postgresql

from app import db
from app.matching import ANY_LANGUAGE_COLLATION, contains, equals
from app.schemas import LONG_TEXT_LENGTH
from app.services.search import MATCHES_PER_TYPE
from tests.conftest import NOW

GROUPS = ["cars", "shipments", "customers", "suppliers", "leads"]
NOTHING = {group: [] for group in GROUPS}
MANY = MATCHES_PER_TYPE + 2
VIN = "WBA8E9C50GK646201"


@dataclass(frozen=True)
class CarRow:
    make: str = "Citroën"
    model: str = "Berlingo"
    year: int | None = 2019
    vin: str | None = None
    status: str = "active"
    stage: str = "sourcing"
    stage_entered_at: object = NOW


@dataclass(frozen=True)
class ShipmentRow:
    reference: str = "TR-0142"
    mode: str = "truck"
    carrier: str | None = None
    tracking_number: str | None = None
    stage: str = "awaiting_pickup"


@dataclass(frozen=True)
class CustomerRow:
    name: str = "Željko Šarić"
    phone: str | None = None
    email: str | None = None


@dataclass(frozen=True)
class SupplierRow(CustomerRow):
    name: str = "Köln Öffner GmbH"
    kind: str = "dealer"


@dataclass(frozen=True)
class LeadRow:
    customer_id: int
    car_id: int | None = None
    status: str = "new"
    notes: str | None = None


TABLES = {
    CarRow: db.cars,
    ShipmentRow: db.shipments,
    CustomerRow: db.customers,
    SupplierRow: db.suppliers,
    LeadRow: db.leads,
}


@pytest.fixture
def add(engine):
    def _add(row) -> int:
        with engine.begin() as conn:
            return db.insert_row(conn, TABLES[type(row)], **asdict(row))

    return _add


@pytest.fixture
def search(client):
    def _search(text: str) -> dict:
        response = client.get("/api/search", params={"q": text})
        assert response.status_code == 200, response.text
        return response.json()

    return _search


def ids(items: list[dict]) -> list[int]:
    return [item["id"] for item in items]


@pytest.mark.parametrize(
    ("group", "row", "text"),
    [
        ("cars", CarRow(vin=VIN), "c50gk"),
        ("cars", CarRow(make="Škoda"), "šKO"),
        ("cars", CarRow(model="Señorita"), "SEÑOR"),
        ("cars", CarRow(make="Škoda", model="Octavia"), "ŠKODA oct"),
        ("shipments", ShipmentRow(), "tr-01"),
        ("shipments", ShipmentRow(carrier="Österreich Trans"), "öSTER"),
        ("shipments", ShipmentRow(tracking_number="Msku7781"), "mSKU"),
        ("customers", CustomerRow(), "ŠARIĆ"),
        ("customers", CustomerRow(phone="+387 61 555"), "61 55"),
        ("customers", CustomerRow(email="Zeljko@Mail.example"), "zeljko@mail"),
        ("suppliers", SupplierRow(), "ÖFFNER"),
        ("suppliers", SupplierRow(phone="+49 221 77"), "221 7"),
        ("suppliers", SupplierRow(email="Office@Koeln.example"), "OFFICE@"),
    ],
)
def test_finds_a_record_on_each_of_its_fields_in_any_case(add, search, group, row, text):
    record_id = add(row)
    found = search(text)
    assert ids(found[group]) == [record_id]
    assert {**found, group: []} == NOTHING


@pytest.mark.parametrize("text", ["šarić", "MUÑOZ"])
def test_finds_a_lead_on_its_customer_and_its_notes(add, search, text):
    lead_id = add(LeadRow(customer_id=add(CustomerRow()), notes="Friend of Muñoz"))
    assert ids(search(text)["leads"]) == [lead_id]


def test_shows_what_each_type_needs(add, search):
    word = "Muster"
    car_id = add(CarRow(make=word, vin=VIN))
    shipment_id = add(ShipmentRow(carrier=word))
    customer_id = add(CustomerRow(name=word, phone="061"))
    supplier_id = add(SupplierRow(name=word, email="a@b.example"))
    with_car = add(LeadRow(customer_id=customer_id, car_id=car_id))
    without_car = add(LeadRow(customer_id=customer_id, status="won"))
    customer = {"id": customer_id, "name": word}
    found = search(word)
    assert list(found) == GROUPS
    assert found == {
        "cars": [
            {
                "id": car_id,
                "make": word,
                "model": "Berlingo",
                "year": 2019,
                "vin": VIN,
                "status": "active",
                "stage": "sourcing",
                "stage_label": "Sourcing",
            }
        ],
        "shipments": [
            {
                "id": shipment_id,
                "reference": "TR-0142",
                "carrier": word,
                "stage": "awaiting_pickup",
                "stage_label": "Awaiting pickup",
            }
        ],
        "customers": [{**customer, "phone": "061", "email": None}],
        "suppliers": [{"id": supplier_id, "name": word, "phone": None, "email": "a@b.example"}],
        "leads": [
            {"id": without_car, "customer": customer, "car": None, "status": "won"},
            {
                "id": with_car,
                "customer": customer,
                "car": {"id": car_id, "label": f"{word} Berlingo 2019"},
                "status": "new",
            },
        ],
    }


def test_dropped_cars_are_found(add, search):
    add(CarRow(status="dropped"))
    assert [car["status"] for car in search("berlingo")["cars"]] == ["dropped"]


def test_gives_the_newest_five_of_each_type(add, search):
    added: dict[str, list[int]] = {group: [] for group in GROUPS}
    for number in range(MANY):
        customer_id = add(CustomerRow(name="Muster"))
        added["cars"].append(add(CarRow(make="Muster")))
        added["shipments"].append(add(ShipmentRow(reference=f"Muster-{number}")))
        added["customers"].append(customer_id)
        added["suppliers"].append(add(SupplierRow(name="Muster")))
        added["leads"].append(add(LeadRow(customer_id=customer_id)))
    found = search("muster")
    assert {group: ids(found[group]) for group in GROUPS} == {
        group: added[group][::-1][:MATCHES_PER_TYPE] for group in GROUPS
    }


@pytest.mark.parametrize("text", ["0%", "a_b", "c/d", "e\\f", "' o"])
def test_special_characters_are_plain_text(add, search, text):
    customer_id = add(CustomerRow(name=f"x{text}x"))
    for lookalike in ("x0 percentx", "xaXbx", "xc//dx", "xefx", "x ox"):
        add(CustomerRow(name=lookalike))
    assert ids(search(text)["customers"]) == [customer_id]


@pytest.mark.parametrize("text", ["", "m", " m ", "zz"])
def test_too_short_or_unknown_gives_five_empty_lists(add, search, text):
    add(CustomerRow(name="Muster"))
    assert search(text) == NOTHING


def test_spaces_around_the_text_are_ignored(add, search):
    customer_id = add(CustomerRow(name="Ana Muster"))
    assert ids(search(" muster ")["customers"]) == [customer_id]


def test_the_text_may_be_left_out_but_not_be_too_long(client):
    assert client.get("/api/search").json() == NOTHING
    too_long = client.get("/api/search", params={"q": "a" * (LONG_TEXT_LENGTH + 1)})
    assert too_long.status_code == 422
    assert "q" in too_long.json()["error"]["fields"]


def test_a_search_is_one_query(engine, client):
    queries = []
    event.listen(engine, "before_cursor_execute", lambda *call: queries.append(call[2]))
    client.get("/api/search", params={"q": "golf"})
    assert len(queries) == 1


@pytest.mark.parametrize(
    ("text", "same"),
    [("šKODA", True), (" škoda ", True), ("škod", False), ("%", False), ("škod_", False)],
)
def test_equals_is_the_whole_text_in_any_case(engine, add, text, same):
    add(CarRow(make="Škoda"))
    with engine.connect() as conn:
        found = conn.execute(select(db.cars.c.id).where(equals(text, db.cars.c.make))).first()
    assert (found is not None) == same


def test_postgres_ignores_case_whatever_the_database_locale():
    rule = contains("Š", db.cars.c.make).compile(dialect=postgresql.dialect())
    assert f'lower((cars.make) COLLATE "{ANY_LANGUAGE_COLLATION}")' in str(rule)


@pytest.mark.parametrize(
    ("address", "row", "text"),
    [
        ("/api/cars", CarRow(make="Škoda"), "ŠKODA BER"),
        ("/api/shipments", ShipmentRow(carrier="Österreich 50%"), "ÖSTERREICH 50%"),
        ("/api/customers", CustomerRow(), "ŠARIĆ"),
        ("/api/suppliers", SupplierRow(), "öFFNER"),
    ],
)
def test_the_lists_follow_the_same_rule(add, client, address, row, text):
    record_id = add(row)
    assert ids(client.get(address, params={"q": text}).json()["items"]) == [record_id]
    assert client.get(address, params={"q": "_%"}).json()["items"] == []


def test_the_leads_list_follows_the_same_rule(add, client):
    lead_id = add(LeadRow(customer_id=add(CustomerRow()), notes="100% sure"))
    for text in ("ŠARIĆ", "100% SURE"):
        assert ids(client.get("/api/leads", params={"q": text}).json()["items"]) == [lead_id]
    assert client.get("/api/leads", params={"q": "1_0"}).json()["items"] == []
