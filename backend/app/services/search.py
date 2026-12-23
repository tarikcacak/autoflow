from collections.abc import Callable
from typing import Any

from sqlalchemy import (
    ColumnElement,
    FromClause,
    Integer,
    RowMapping,
    Select,
    Text,
    cast,
    literal,
    null,
    select,
    union_all,
)
from sqlalchemy.engine import Connection

from app import db
from app.i18n import stage_label
from app.matching import (
    CAR_TEXTS,
    CUSTOMER_TEXTS,
    LEAD_TEXTS,
    SHIPMENT_TEXTS,
    SUPPLIER_TEXTS,
    contains,
)

SHORTEST_SEARCH = 2
MATCHES_PER_TYPE = 5
SHOWN_TYPES = {
    "make": Text,
    "model": Text,
    "year": Integer,
    "vin": Text,
    "status": Text,
    "stage": Text,
    "reference": Text,
    "carrier": Text,
    "name": Text,
    "phone": Text,
    "email": Text,
    "customer_id": Integer,
    "car_id": Integer,
}


def _first_matches(
    group: str,
    source: FromClause,
    record_id: ColumnElement[int],
    matches: ColumnElement[bool],
    **shown: ColumnElement[Any],
) -> Select:
    columns = [
        cast(shown.get(name, null()), kind).label(name) for name, kind in SHOWN_TYPES.items()
    ]
    newest = (
        select(literal(group).label("group"), record_id.label("id"), *columns)
        .select_from(source)
        .where(matches)
        .order_by(record_id.desc())
        .limit(MATCHES_PER_TYPE)
        .subquery()
    )
    return select(newest)


def _cars(text: str) -> Select:
    car = db.cars.c
    return _first_matches(
        "cars",
        db.cars,
        car.id,
        contains(text, *CAR_TEXTS),
        make=car.make,
        model=car.model,
        year=car.year,
        vin=car.vin,
        status=car.status,
        stage=car.stage,
    )


def _shipments(text: str) -> Select:
    shipment = db.shipments.c
    return _first_matches(
        "shipments",
        db.shipments,
        shipment.id,
        contains(text, *SHIPMENT_TEXTS),
        reference=shipment.reference,
        carrier=shipment.carrier,
        stage=shipment.stage,
    )


def _customers(text: str) -> Select:
    customer = db.customers.c
    return _first_matches(
        "customers",
        db.customers,
        customer.id,
        contains(text, *CUSTOMER_TEXTS),
        name=customer.name,
        phone=customer.phone,
        email=customer.email,
    )


def _suppliers(text: str) -> Select:
    supplier = db.suppliers.c
    return _first_matches(
        "suppliers",
        db.suppliers,
        supplier.id,
        contains(text, *SUPPLIER_TEXTS),
        name=supplier.name,
        phone=supplier.phone,
        email=supplier.email,
    )


def _leads(text: str) -> Select:
    lead, car = db.leads.c, db.cars.c
    source = db.leads.join(db.customers, db.customers.c.id == lead.customer_id).outerjoin(
        db.cars, car.id == lead.car_id
    )
    return _first_matches(
        "leads",
        source,
        lead.id,
        contains(text, *LEAD_TEXTS),
        name=db.customers.c.name,
        status=lead.status,
        customer_id=lead.customer_id,
        car_id=lead.car_id,
        make=car.make,
        model=car.model,
        year=car.year,
    )


def _picked(row: RowMapping, *names: str) -> dict:
    return {name: row[name] for name in ("id", *names)}


def _car_out(row: RowMapping) -> dict:
    shown = _picked(row, "make", "model", "year", "vin", "status", "stage")
    return {**shown, "stage_label": stage_label(row["stage"])}


def _shipment_out(row: RowMapping) -> dict:
    shown = _picked(row, "reference", "carrier", "stage")
    return {**shown, "stage_label": stage_label(row["stage"])}


def _contact_out(row: RowMapping) -> dict:
    return _picked(row, "name", "phone", "email")


def _lead_car_out(row: RowMapping) -> dict | None:
    if row["car_id"] is None:
        return None
    label = f"{row['make']} {row['model']} {row['year'] or ''}".strip()
    return {"id": row["car_id"], "label": label}


def _lead_out(row: RowMapping) -> dict:
    return {
        "id": row["id"],
        "customer": {"id": row["customer_id"], "name": row["name"]},
        "car": _lead_car_out(row),
        "status": row["status"],
    }


SHOWN_AS: dict[str, Callable[[RowMapping], dict]] = {
    "cars": _car_out,
    "shipments": _shipment_out,
    "customers": _contact_out,
    "suppliers": _contact_out,
    "leads": _lead_out,
}


def search(conn: Connection, text: str) -> dict[str, list[dict]]:
    results: dict[str, list[dict]] = {group: [] for group in SHOWN_AS}
    if len(text.strip()) < SHORTEST_SEARCH:
        return results
    found = union_all(
        _cars(text), _shipments(text), _customers(text), _suppliers(text), _leads(text)
    )
    newest_first = found.order_by(found.selected_columns.id.desc())
    for row in conn.execute(newest_first).mappings():
        results[row["group"]].append(SHOWN_AS[row["group"]](row))
    return results
