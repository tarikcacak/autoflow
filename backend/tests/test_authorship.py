from collections.abc import Callable, Generator
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import date, timedelta

import pytest
from sqlalchemy import event
from sqlalchemy.dialects import postgresql

from app import db
from tests.conftest import ANA, MARKO, NOW, Api

LATER = NOW + timedelta(days=1)
FORGED_AUTHORS = {"created_by": 999, "updated_by": 999}
PHOTO = {"file": ("front.png", b"\x89PNG\r\n\x1a\n", "image/png")}
CAR_COUNT = 3


@dataclass
class Body:
    pass


@dataclass
class CarBody(Body):
    make: str = "Volkswagen"
    model: str = "Golf"
    year: int = 2019


@dataclass
class ShipmentBody(Body):
    reference: str = "TR-0142"
    mode: str = "truck"


@dataclass
class CostBody(Body):
    category: str = "transport"
    amount: dict = field(default_factory=lambda: {"cents": 65000, "currency": "EUR"})


@dataclass
class ReservationBody(Body):
    customer_id: int
    deposit: dict = field(default_factory=lambda: {"cents": 50000, "currency": "EUR"})
    reserved_on: str = "2026-12-15"


@dataclass
class ContactBody(Body):
    name: str = "Amra Hodžić"


@dataclass
class SupplierBody(ContactBody):
    kind: str = "dealer"


@dataclass
class LeadBody(Body):
    customer_id: int
    car_id: int | None = None
    follow_up_on: str = "2026-12-20"


@dataclass
class SampleCarRow:
    make: str = "Audi"
    model: str = "A4"
    is_sample: bool = True


@dataclass
class CostRow:
    car_id: int
    incurred_on: date | None
    category: str = "repair"
    amount_cents: int = 1000
    currency: str = "EUR"
    rate_to_eur: str = "1"


def _post(api: Api, path: str, body: Body, sent: dict) -> dict:
    return api.ok(api.c.post(f"/api/{path}", json={**asdict(body), **sent}), 201)


def _get(api: Api, path: str):
    return api.ok(api.c.get(f"/api/{path}"))


def _add_car(api: Api, sent: dict) -> dict:
    return _post(api, "cars", CarBody(), sent)


def _add_shipment(api: Api, sent: dict) -> dict:
    return _post(api, "shipments", ShipmentBody(), sent)


def _add_event(api: Api, sent: dict) -> dict:
    car = api.car()
    api.move(car["id"], "purchased", **sent)
    return _timeline(api, car["id"])[0]


def _add_cost(api: Api, sent: dict) -> dict:
    return _post(api, f"cars/{api.car()['id']}/costs", CostBody(), sent)


def _add_sale(api: Api, sent: dict) -> dict:
    car = api.car()
    api.advance(car["id"], "listed")
    body = asdict(ReservationBody(api.customer()["id"])) | sent
    api.ok(api.c.post(f"/api/cars/{car['id']}/reserve", json=body))
    return _get(api, f"cars/{car['id']}/sales")[0]


def _add_document(api: Api, sent: dict) -> dict:
    path = f"/api/cars/{api.car()['id']}/documents"
    return api.ok(api.c.post(path, files=PHOTO, data=sent), 201)


def _add_customer(api: Api, sent: dict) -> dict:
    return _post(api, "customers", ContactBody(), sent)


def _add_supplier(api: Api, sent: dict) -> dict:
    return _post(api, "suppliers", SupplierBody(), sent)


def _add_lead(api: Api, sent: dict) -> dict:
    return _post(api, "leads", LeadBody(api.customer()["id"]), sent)


@dataclass
class Kind:
    name: str
    add: Callable[[Api, dict], dict]


@dataclass
class EditableKind(Kind):
    change: dict

    def edit(self, api: Api, record: dict, sent: dict) -> dict:
        return api.ok(api.c.patch(f"/api/{self.name}/{record['id']}", json=sent))


EDITABLE_KINDS = [
    EditableKind("cars", _add_car, {"color": "Blue"}),
    EditableKind("shipments", _add_shipment, {"carrier": "Balkan Trans"}),
    EditableKind("costs", _add_cost, {"description": "Truck"}),
    EditableKind("sales", _add_sale, {"notes": "Pays by transfer"}),
    EditableKind("customers", _add_customer, {"city": "Sarajevo"}),
    EditableKind("suppliers", _add_supplier, {"country": "Germany"}),
    EditableKind("leads", _add_lead, {"status": "contacted"}),
]
ALL_KINDS = [*EDITABLE_KINDS, Kind("timeline", _add_event), Kind("documents", _add_document)]


def _kind_name(kind: Kind) -> str:
    return kind.name


@pytest.fixture
def ana(api) -> Api:
    return api


@pytest.fixture
def marko_api(marko) -> Api:
    return Api(marko)


def _authors(record: dict) -> tuple[str | None, str | None]:
    added, changed = record["created_by"], record["updated_by"]
    return added and added["name"], changed and changed["name"]


def _times(record: dict) -> tuple[str, str]:
    return record["created_at"], record["updated_at"]


def _car(api: Api, car_id: int) -> dict:
    return _get(api, f"cars/{car_id}")


def _timeline(api: Api, car_id: int) -> list[dict]:
    return _get(api, f"cars/{car_id}/timeline")


def _loaded_shipment(api: Api, cars: int = 1) -> tuple[dict, list[int]]:
    shipment = _add_shipment(api, {})
    car_ids = [api.advance(api.car()["id"], "awaiting_pickup")["id"] for _ in range(cars)]
    for car_id in car_ids:
        shipment = api.ok(api.c.post(f"/api/shipments/{shipment['id']}/cars/{car_id}"))
    return shipment, car_ids


def _move_shipment(api: Api, shipment_id: int, to_stage: str) -> dict:
    return api.ok(
        api.c.post(f"/api/shipments/{shipment_id}/move", json={"to_stage": to_stage}),
    )


@pytest.mark.parametrize("kind", ALL_KINDS, ids=_kind_name)
def test_adding_a_record_sets_both_people(ana, kind):
    record = kind.add(ana, {})
    assert _authors(record) == (ANA.name, ANA.name)
    assert _times(record) == (NOW.isoformat(), NOW.isoformat())


@pytest.mark.parametrize("kind", EDITABLE_KINDS, ids=_kind_name)
def test_an_edit_by_someone_else_changes_only_who_changed_it_last(ana, marko_api, clock, kind):
    record = kind.add(ana, {})
    clock.now = LATER
    edited = kind.edit(marko_api, record, kind.change)
    assert _authors(edited) == (ANA.name, MARKO.name)
    assert _times(edited) == (NOW.isoformat(), LATER.isoformat())


@pytest.mark.parametrize("kind", ALL_KINDS, ids=_kind_name)
def test_people_sent_when_adding_have_no_effect(ana, kind):
    assert _authors(kind.add(ana, FORGED_AUTHORS)) == (ANA.name, ANA.name)


@pytest.mark.parametrize("kind", EDITABLE_KINDS, ids=_kind_name)
def test_people_sent_in_an_edit_have_no_effect(ana, marko_api, kind):
    record = kind.add(ana, {})
    assert _authors(kind.edit(marko_api, record, FORGED_AUTHORS)) == (ANA.name, ANA.name)
    edited = kind.edit(marko_api, record, kind.change | FORGED_AUTHORS)
    assert _authors(edited) == (ANA.name, MARKO.name)


def test_moving_a_car_marks_the_car_and_its_new_event(ana, marko_api):
    car_id = ana.car()["id"]
    assert _authors(marko_api.move(car_id, "purchased")) == (ANA.name, MARKO.name)
    moved, added = _timeline(ana, car_id)
    assert _authors(moved) == (MARKO.name, MARKO.name)
    assert _authors(added) == (ANA.name, ANA.name)


def test_dropping_and_restoring_mark_the_car(ana, marko_api):
    car_id = ana.car()["id"]
    dropped = marko_api.ok(marko_api.c.post(f"/api/cars/{car_id}/drop", json={"reason": "Rust"}))
    assert _authors(dropped) == (ANA.name, MARKO.name)
    restored = ana.ok(ana.c.post(f"/api/cars/{car_id}/restore"))
    assert _authors(restored) == (ANA.name, ANA.name)
    assert [_authors(event)[0] for event in _timeline(ana, car_id)] == [
        ANA.name,
        MARKO.name,
        ANA.name,
    ]


@pytest.mark.parametrize("stage", ["sold", "delivered"])
def test_moving_through_the_sale_marks_the_sale(ana, marko_api, stage):
    car_id = ana.car()["id"]
    ana.advance(car_id, "reserved")
    marko_api.advance(car_id, stage)
    assert _authors(_get(ana, f"cars/{car_id}/sales")[0]) == (ANA.name, MARKO.name)


@pytest.mark.parametrize(("stage", "back_to"), [("sold", "reserved"), ("delivered", "sold")])
def test_moving_a_sale_back_marks_the_sale(ana, marko_api, stage, back_to):
    car_id = ana.car()["id"]
    ana.advance(car_id, stage)
    marko_api.move(car_id, back_to)
    assert _authors(_get(ana, f"cars/{car_id}/sales")[0]) == (ANA.name, MARKO.name)


def test_cancelling_a_sale_marks_the_sale_and_the_car(ana, marko_api):
    car_id = ana.car()["id"]
    ana.advance(car_id, "sold")
    path = f"/api/cars/{car_id}/cancel-sale"
    car = marko_api.ok(marko_api.c.post(path, json={"deposit_outcome": "kept"}))
    assert _authors(car) == (ANA.name, MARKO.name)
    assert _authors(_get(ana, f"cars/{car_id}/sales")[0]) == (ANA.name, MARKO.name)


def test_moving_a_shipment_marks_it_and_every_car_in_it(ana, marko_api, clock):
    shipment, car_ids = _loaded_shipment(ana, CAR_COUNT)
    clock.now = LATER
    moved = _move_shipment(marko_api, shipment["id"], "in_transit")
    changed = [moved, *(_car(ana, car_id) for car_id in car_ids)]
    assert {_authors(record) for record in changed} == {(ANA.name, MARKO.name)}
    assert {_times(record) for record in changed} == {(NOW.isoformat(), LATER.isoformat())}
    events = [_timeline(ana, car_id)[0] for car_id in car_ids]
    assert {_authors(event) for event in events} == {(MARKO.name, MARKO.name)}


def test_an_empty_shipment_can_still_move(ana):
    shipment = _add_shipment(ana, {})
    assert _move_shipment(ana, shipment["id"], "in_transit")["stage"] == "in_transit"


def test_adding_or_removing_a_car_marks_the_shipment_and_not_the_car(ana, marko_api):
    shipment = _add_shipment(ana, {})
    car_id = ana.advance(ana.car()["id"], "awaiting_pickup")["id"]
    place = f"/api/shipments/{shipment['id']}/cars/{car_id}"
    assert _authors(marko_api.ok(marko_api.c.post(place))) == (ANA.name, MARKO.name)
    assert _authors(_car(ana, car_id)) == (ANA.name, ANA.name)
    kind = EDITABLE_KINDS[1]
    kind.edit(ana, shipment, kind.change)
    assert _authors(marko_api.ok(marko_api.c.delete(place))) == (ANA.name, MARKO.name)
    assert _authors(_car(ana, car_id)) == (ANA.name, ANA.name)


def test_work_on_a_cars_records_does_not_mark_the_car(ana, marko_api):
    car_id = ana.car()["id"]
    cost = _post(marko_api, f"cars/{car_id}/costs", CostBody(), {})
    marko_api.ok(marko_api.c.patch(f"/api/costs/{cost['id']}", json={"description": "Truck"}))
    marko_api.ok(marko_api.c.delete(f"/api/costs/{cost['id']}"), 204)
    _post(marko_api, "leads", LeadBody(marko_api.customer()["id"], car_id), {})
    assert _authors(_car(ana, car_id)) == (ANA.name, ANA.name)


def test_deleting_a_shipment_leaves_its_events_as_they_were(ana, marko_api, clock):
    shipment, (car_id,) = _loaded_shipment(ana)
    _move_shipment(ana, shipment["id"], "in_transit")
    before = _timeline(ana, car_id)[0]
    clock.now = LATER
    marko_api.ok(marko_api.c.delete(f"/api/shipments/{shipment['id']}/cars/{car_id}"))
    marko_api.ok(marko_api.c.delete(f"/api/shipments/{shipment['id']}"), 204)
    after = _timeline(ana, car_id)[0]
    assert before["shipment"] and after["shipment"] is None
    assert (_authors(after), _times(after)) == (_authors(before), _times(before))


def test_deleting_a_car_leaves_its_lead_as_it_was(ana, marko_api, clock):
    car_id = ana.car(purchase_cents=None)["id"]
    lead = _post(ana, "leads", LeadBody(ana.customer()["id"], car_id), {})
    clock.now = LATER
    marko_api.ok(marko_api.c.delete(f"/api/cars/{car_id}"), 204)
    after = _get(ana, f"leads/{lead['id']}")
    assert after["car"] is None
    assert (_authors(after), _times(after)) == (_authors(lead), _times(lead))


def test_a_sample_record_has_no_people_until_someone_changes_it(ana, engine):
    with engine.begin() as conn:
        car_id = db.insert_row(conn, db.cars, **asdict(SampleCarRow()))
    assert _authors(_car(ana, car_id)) == (None, None)
    edited = ana.ok(ana.c.patch(f"/api/cars/{car_id}", json={"color": "Blue"}))
    assert _authors(edited) == (None, ANA.name)


@pytest.mark.parametrize(
    "path", ["cars", "shipments", "customers", "suppliers", "leads"], ids=lambda path: path
)
def test_lists_carry_the_people(ana, path):
    _, (car_id,) = _loaded_shipment(ana)
    _post(ana, "leads", LeadBody(ana.customer()["id"], car_id), {})
    items = _get(ana, path)["items"]
    assert items and {_authors(item) for item in items} == {(ANA.name, ANA.name)}


def test_records_inside_a_customer_and_the_dashboard_carry_the_people(ana, marko_api):
    sale = _add_sale(ana, {})
    customer_id = sale["customer"]["id"]
    _post(marko_api, "leads", LeadBody(customer_id, sale["car_id"]), {})
    customer = _get(ana, f"customers/{customer_id}")
    assert _authors(customer["leads"][0]) == (MARKO.name, MARKO.name)
    assert _authors(customer["purchases"][0]) == (ANA.name, ANA.name)
    assert _authors(_get(ana, "dashboard")["follow_ups"][0]) == (MARKO.name, MARKO.name)


@contextmanager
def postgres_statements(engine) -> Generator[list[str]]:
    statements: list[str] = []

    def remember(_conn, statement, _multiparams, _params, _options):
        statements.append(str(statement.compile(dialect=postgresql.dialect())))

    event.listen(engine, "before_execute", remember)
    try:
        yield statements
    finally:
        event.remove(engine, "before_execute", remember)


def _add_work(api: Api, car_id: int, customer_id: int) -> None:
    _post(api, f"cars/{car_id}/costs", CostBody(), {})
    _post(api, "leads", LeadBody(customer_id, car_id), {})
    api.customer()
    api.supplier()
    api.car()
    path = f"/api/cars/{car_id}"
    api.ok(api.c.post(f"{path}/cancel-sale", json={"deposit_outcome": "kept"}))
    reservation = asdict(ReservationBody(customer_id))
    api.ok(api.c.post(f"{path}/reserve", json=reservation))


def _count_queries(api: Api, engine, paths: list[str]) -> dict[str, int]:
    counts = {}
    for path in paths:
        with postgres_statements(engine) as statements:
            _get(api, path)
        counts[path] = len(statements)
    return counts


def test_more_records_take_no_more_queries(ana, engine):
    sale = _add_sale(ana, {})
    car_id, customer_id = sale["car_id"], sale["customer"]["id"]
    _add_work(ana, car_id, customer_id)
    paths = [
        "cars",
        "cars/board",
        "dashboard",
        "customers",
        "suppliers",
        "leads",
        f"customers/{customer_id}",
        *(f"cars/{car_id}/{part}" for part in ("costs", "sales", "timeline")),
    ]
    before = _count_queries(ana, engine, paths)
    _add_work(ana, car_id, customer_id)
    assert _count_queries(ana, engine, paths) == before


def test_moving_a_bigger_shipment_takes_no_more_queries(ana, engine):
    counts = []
    for number, cars in enumerate((1, CAR_COUNT)):
        shipment, _ = _loaded_shipment(ana, cars)
        renamed = {"reference": f"CN-{number}"}
        ana.ok(ana.c.patch(f"/api/shipments/{shipment['id']}", json=renamed))
        with postgres_statements(engine) as statements:
            _move_shipment(ana, shipment["id"], "in_transit")
        counts.append(len(statements))
    assert counts[0] == counts[1]


@dataclass
class Move:
    from_stage: str
    action: str
    body: dict


MOVES = [
    Move("sourcing", "move", {"to_stage": "purchased"}),
    Move("sourcing", "drop", {"reason": "Rust"}),
    Move("listed", "reserve", {}),
    Move("reserved", "cancel-sale", {"deposit_outcome": "kept"}),
    Move("reserved", "sell", {}),
    Move("sold", "deliver", {"delivered_on": "2026-12-20"}),
]


def _first_read_of(table: str, statements: list[str]) -> str:
    return next(s for s in statements if s.startswith("SELECT") and f"FROM {table}" in s)


@pytest.mark.parametrize("move", MOVES, ids=lambda move: move.action)
def test_a_move_locks_the_car_before_reading_it(ana, engine, move):
    car_id = ana.car()["id"]
    ana.advance(car_id, move.from_stage)
    with postgres_statements(engine) as statements:
        ana.c.post(f"/api/cars/{car_id}/{move.action}", json=move.body)
    assert _first_read_of("cars", statements).endswith("FOR UPDATE")


def test_restoring_locks_the_car_before_reading_it(ana, engine):
    car_id = ana.car()["id"]
    ana.ok(ana.c.post(f"/api/cars/{car_id}/drop", json={"reason": "Rust"}))
    with postgres_statements(engine) as statements:
        ana.ok(ana.c.post(f"/api/cars/{car_id}/restore"))
    assert _first_read_of("cars", statements).endswith("FOR UPDATE")


def test_moving_a_shipment_locks_it_and_then_its_cars(ana, engine):
    shipment, _ = _loaded_shipment(ana)
    with postgres_statements(engine) as statements:
        _move_shipment(ana, shipment["id"], "in_transit")
    locks = [s for s in statements if "FOR UPDATE" in s]
    assert _first_read_of("shipments", statements) == locks[0]
    assert _first_read_of("cars", statements) == locks[1]
    assert locks[1].endswith("FOR UPDATE OF cars")


def test_costs_without_a_date_come_first_on_both_databases(ana, engine):
    car_id = ana.car(purchase_cents=None)["id"]
    dates = [date(2026, 12, 2), None, date(2026, 12, 1)]
    with engine.begin() as conn:
        for incurred_on in dates:
            db.insert_row(conn, db.costs, **asdict(CostRow(car_id, incurred_on)))
    with postgres_statements(engine) as statements:
        costs = _get(ana, f"cars/{car_id}/costs")
    assert [cost["incurred_on"] for cost in costs] == [None, "2026-12-01", "2026-12-02"]
    assert "incurred_on NULLS FIRST" in _first_read_of("costs", statements)
