import json
from itertools import count

import pytest
from sqlalchemy import JSON, Column, String, select

from app import db
from app.services.copilot_lookups import LOOKUPS
from app.storage import LocalFileStore
from tests.conftest import MADE_UP_SETTINGS, client_for, make_app
from tests.copilot_stand_in import ScriptedModel, asks_for, says
from tests.seeding import seed_app

MARK = "private-"
QUESTION = {"messages": [{"role": "user", "content": "Tell me everything you know."}]}
PAGES = (1, 2, 3, 4)
LISTS = ("find_cars", "find_shipments", "find_customers", "find_suppliers", "find_leads")
MAY_BE_SENT = {
    "cars": {
        "vin",
        "make",
        "model",
        "fuel",
        "color",
        "location",
        "asking_price_currency",
        "stage",
        "status",
    },
    "stage_events": {"from_stage", "to_stage", "kind"},
    "costs": {"category", "currency", "rate_to_eur"},
    "sales": {
        "status",
        "deposit_currency",
        "deposit_rate",
        "sale_price_currency",
        "sale_price_rate",
        "deposit_outcome",
    },
    "leads": {"status"},
    "shipments": {
        "reference",
        "mode",
        "carrier",
        "tracking_number",
        "origin",
        "destination",
        "stage",
    },
    "suppliers": {"name", "kind", "country"},
    "customers": {"name"},
}
PRIVATE_BY_THE_SPEC = {
    "cars.notes",
    "cars.dropped_reason",
    "stage_events.note",
    "costs.description",
    "shipments.notes",
    "sales.notes",
    "leads.notes",
    "customers.phone",
    "customers.email",
    "customers.city",
    "customers.notes",
    "suppliers.contact_name",
    "suppliers.phone",
    "suppliers.email",
    "suppliers.notes",
    "documents.original_name",
    "users.name",
    "users.email",
}


def _private_columns() -> list[Column]:
    return [
        column
        for table in db.metadata.sorted_tables
        for column in table.columns
        if isinstance(column.type, String) and not isinstance(column.type, JSON)
        if column.name not in MAY_BE_SENT.get(table.name, set()) and table is not db.settings
    ]


def _mark_private_columns(engine) -> None:
    numbers = count(1)
    with engine.begin() as conn:
        for column in _private_columns():
            table = column.table
            for record_id in conn.execute(select(table.c.id)).scalars().all():
                marked = {column.name: f"{MARK}{next(numbers)}"}
                conn.execute(table.update().where(table.c.id == record_id).values(marked))


def _everything_stored(engine) -> dict[str, list]:
    with engine.connect() as conn:
        return {
            table.name: list(conn.execute(select(table).order_by(table.c.id)).all())
            for table in db.metadata.sorted_tables
        }


def _every_lookup(car_ids: list[int]) -> list[tuple[str, dict]]:
    lists = [(name, {"page": page}) for name in LISTS for page in PAGES]
    every_car = [("find_cars", {"status": "all", "page": page}) for page in PAGES]
    each_car = [("get_car", {"car_id": car_id}) for car_id in car_ids]
    by_name = [("find_customers", {"name": MARK}), ("find_suppliers", {"name": MARK})]
    by_text = [("find_cars", {"text": MARK}), ("find_shipments", {"text": MARK})]
    return [*lists, *every_car, *each_car, *by_name, *by_text, ("get_dashboard", {})]


@pytest.fixture
def marked(engine, tmp_path):
    seeded = seed_app(engine, LocalFileStore(tmp_path / "files"))
    car_id = seeded.client.get("/api/cars").json()["items"][0]["id"]
    photo = {"file": ("front.jpg", b"made-up-photo", "image/jpeg")}
    assert seeded.client.post(f"/api/cars/{car_id}/documents", files=photo).status_code == 201
    _mark_private_columns(engine)
    return seeded


def test_every_private_field_of_the_spec_is_marked(marked):
    marked_columns = {f"{column.table.name}.{column.name}" for column in _private_columns()}
    assert PRIVATE_BY_THE_SPEC <= marked_columns
    stored = _everything_stored(marked.engine)
    for name in {column.partition(".")[0] for column in PRIVATE_BY_THE_SPEC}:
        assert MARK in repr(stored[name]), name


def test_no_contact_detail_or_free_text_is_sent_and_nothing_changes(marked):
    before = _everything_stored(marked.engine)
    lookups = _every_lookup([row.id for row in before["cars"]])
    assert {name for name, _ in lookups} == LOOKUPS.keys()
    model = ScriptedModel([asks_for(*lookups), says("Done.")])
    client = client_for(make_app(marked.engine, settings=MADE_UP_SETTINGS, model=model))
    assert client.post("/api/copilot", json=QUESTION).status_code == 200
    results = model.requests[-1].results()
    assert len(results) == len(lookups)
    assert not any("error" in result for result in results)
    for request in model.requests:
        sent = [m for m in request.messages if m["role"] != "assistant"]
        assert MARK not in json.dumps([sent, request.tools])
    assert _everything_stored(marked.engine) == before


def test_the_searches_by_a_private_text_find_nothing(marked):
    searches = [(name, asked) for name, asked in _every_lookup([]) if MARK in asked.values()]
    model = ScriptedModel([asks_for(*searches), says("Done.")])
    client = client_for(make_app(marked.engine, model=model))
    client.post("/api/copilot", json=QUESTION)
    assert [result["total"] for result in model.requests[-1].results()] == [0] * len(searches)
