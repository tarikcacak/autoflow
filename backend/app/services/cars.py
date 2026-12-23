"""Cars: create, read, update, delete, the inventory list and the board."""

from collections.abc import Callable
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import phase_label, stage_label, t
from app.matching import CAR_TEXTS, contains, equals
from app.money import eur, money
from app.services.common import (
    add_event,
    count,
    get_row,
    landed_costs_by_car,
    lock_row,
    money_in,
    page,
    sort_items,
    validate_vin,
)
from app.services.settings import stage_limits
from app.services.users import People, authorship, people_by_id
from app.stages import (
    CAR_ADDED_NOTE,
    PHASES,
    STAGE_KEYS,
    STAGE_PHASE,
    CarFacts,
    allowed_actions,
    check_delete,
    stuck_info,
)
from app.stamp import Stamp

TEXT_FIELDS = ("make", "model", "color", "location", "notes")
REQUIRED_TEXT_FIELDS = {"make": "Enter the make.", "model": "Enter the model."}
MIN_YEAR = 1950
CARDS_SHOW_NO_PEOPLE: People = {}
FUELS = ("petrol", "diesel", "hybrid", "electric", "lpg", "other")
EDITABLE = (
    "vin",
    "make",
    "model",
    "year",
    "mileage_km",
    "fuel",
    "color",
    "location",
    "supplier_id",
    "notes",
)
REQUIRED_AFTER_SOURCING = {
    "vin": "VIN",
    "make": "Make",
    "model": "Model",
    "year": "Year",
    "supplier_id": "Supplier",
}
SORTABLE = {
    "vin",
    "make",
    "model",
    "year",
    "stage_index",
    "days_in_stage",
    "location",
    "landed_cost",
    "asking_price",
    "created_at",
}


def _open_shipments_by_car(conn: Connection, car_ids: list[int] | None = None) -> dict[int, dict]:
    q = (
        select(
            db.shipment_cars.c.car_id,
            db.shipments.c.id,
            db.shipments.c.reference,
            db.shipments.c.stage,
        )
        .join(db.shipments, db.shipments.c.id == db.shipment_cars.c.shipment_id)
        .where(db.shipments.c.stage != "arrived")
    )
    if car_ids is not None:
        q = q.where(db.shipment_cars.c.car_id.in_(car_ids))
    return {
        r.car_id: {"id": r.id, "reference": r.reference, "stage": r.stage} for r in conn.execute(q)
    }


def _supplier_names(conn: Connection) -> dict[int, str]:
    return {r.id: r.name for r in conn.execute(select(db.suppliers.c.id, db.suppliers.c.name))}


def car_out(
    car: dict,
    now: datetime,
    limits: dict,
    landed: int,
    shipment: dict | None,
    people: People,
    supplier_name: str | None = None,
) -> dict:
    s = stuck_info(car["stage"], car["stage_entered_at"], now, limits)
    active = car["status"] == "active"
    facts = CarFacts(
        stage=car["stage"],
        status=car["status"],
        locked_by_shipment=shipment["reference"] if shipment else None,
    )
    return {
        "id": car["id"],
        "vin": car["vin"],
        "make": car["make"],
        "model": car["model"],
        "year": car["year"],
        "mileage_km": car["mileage_km"],
        "fuel": car["fuel"],
        "color": car["color"],
        "location": car["location"],
        "supplier_id": car["supplier_id"],
        "supplier_name": supplier_name,
        "asking_price": money(car["asking_price_cents"], car["asking_price_currency"]),
        "stage": car["stage"],
        "stage_label": stage_label(car["stage"]),
        "stage_index": STAGE_KEYS.index(car["stage"]),
        "phase": STAGE_PHASE[car["stage"]],
        "stage_entered_at": car["stage_entered_at"].isoformat(timespec="seconds"),
        "status": car["status"],
        "dropped_reason": car["dropped_reason"],
        "notes": car["notes"],
        "days_in_stage": s["days"],
        "stage_limit": s["limit"],
        "stuck": s["stuck"] and active,
        "over": s["over"] if active else 0,
        "landed_cost": eur(landed),
        "shipment": shipment,
        "actions": allowed_actions(facts),
        "is_sample": car["is_sample"],
        **authorship(car, people),
    }


def get_car(conn: Connection, car_id: int, now: datetime) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
    limits = stage_limits(conn)
    landed = landed_costs_by_car(conn, [car_id]).get(car_id, 0)
    ship = _open_shipments_by_car(conn, [car_id]).get(car_id)
    supplier = None
    if car["supplier_id"]:
        supplier = conn.execute(
            select(db.suppliers.c.name).where(db.suppliers.c.id == car["supplier_id"])
        ).scalar()
    out = car_out(car, now, limits, landed, ship, people_by_id(conn), supplier)
    # Every shipment the car has been in, newest first, for the Overview link.
    out["shipments"] = [
        {"id": r.id, "reference": r.reference, "stage": r.stage}
        for r in conn.execute(
            select(db.shipments.c.id, db.shipments.c.reference, db.shipments.c.stage)
            .join(db.shipment_cars, db.shipment_cars.c.shipment_id == db.shipments.c.id)
            .where(db.shipment_cars.c.car_id == car_id)
            .order_by(db.shipments.c.id.desc())
        )
    ]
    return out


def _text_value(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def _checked_year(conn: Connection, year: Any, now: datetime) -> tuple[Any, str | None]:
    if year is not None and not (MIN_YEAR <= year <= now.year + 1):
        return year, t("Enter a year from {min} to {max}.", min=MIN_YEAR, max=now.year + 1)
    return year, None


def _checked_mileage(conn: Connection, mileage: Any, now: datetime) -> tuple[Any, str | None]:
    if mileage is not None and mileage < 0:
        return mileage, t("Mileage can't be negative.")
    return mileage, None


def _checked_fuel(conn: Connection, value: Any, now: datetime) -> tuple[Any, str | None]:
    fuel = value or None
    if fuel is not None and fuel not in FUELS:
        return fuel, t("Pick a fuel from the list.")
    return fuel, None


def _checked_supplier(conn: Connection, supplier_id: Any, now: datetime) -> tuple[Any, str | None]:
    if (
        supplier_id is not None
        and not conn.execute(
            select(db.suppliers.c.id).where(db.suppliers.c.id == supplier_id)
        ).first()
    ):
        return supplier_id, t("Pick a supplier from the list.")
    return supplier_id, None


FIELD_CHECKS: dict[str, Callable[[Connection, Any, datetime], tuple[Any, str | None]]] = {
    "year": _checked_year,
    "mileage_km": _checked_mileage,
    "fuel": _checked_fuel,
    "supplier_id": _checked_supplier,
}


def _asking_price_values(value: dict | None) -> dict:
    if value is None:
        return {"asking_price_cents": None, "asking_price_currency": None}
    cents, currency, _ = money_in(value, "asking_price")
    return {"asking_price_cents": cents, "asking_price_currency": currency}


def _collect(values: dict, errors: dict[str, str], build: Callable[[], dict]) -> None:
    try:
        values.update(build())
    except Invalid as e:
        errors.update(e.fields)


def _validate_fields(conn: Connection, data: dict, car_id: int | None, now: datetime) -> dict:
    values: dict = {key: _text_value(data[key]) for key in TEXT_FIELDS if key in data}
    errors: dict[str, str] = {}
    for key, check in FIELD_CHECKS.items():
        if key in data:
            values[key], error = check(conn, data[key], now)
            if error:
                errors[key] = error
    if "asking_price" in data:
        _collect(values, errors, lambda: _asking_price_values(data["asking_price"]))
    if "vin" in data:
        _collect(values, errors, lambda: {"vin": validate_vin(conn, data["vin"], car_id)})
    for key, message in REQUIRED_TEXT_FIELDS.items():
        if key in values and not values[key]:
            errors[key] = t(message)
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def create_car(conn: Connection, data: dict, stamp: Stamp) -> dict:
    if not data.get("make") or not data.get("model"):
        raise Invalid(
            t("Check the highlighted fields."),
            {
                **({"make": t("Enter the make.")} if not data.get("make") else {}),
                **({"model": t("Enter the model.")} if not data.get("model") else {}),
            },
        )
    values = _validate_fields(
        conn, {k: data.get(k) for k in EDITABLE + ("asking_price",) if k in data}, None, stamp.now
    )
    purchase = None
    if data.get("purchase_cost"):
        try:
            purchase = money_in(data["purchase_cost"], "purchase_cost", conn)
        except Invalid as e:
            raise Invalid(t("Check the highlighted fields."), e.fields) from None
    car_id = db.insert_row(
        conn,
        db.cars,
        **values,
        stage="sourcing",
        stage_entered_at=stamp.now,
        status="active",
        **stamp.added(),
    )
    add_event(conn, car_id, None, "sourcing", "move", stamp, CAR_ADDED_NOTE)
    if purchase:
        cents, currency, rate = purchase
        conn.execute(
            db.costs.insert().values(
                car_id=car_id,
                category="purchase",
                description="Purchase price",
                amount_cents=cents,
                currency=currency,
                rate_to_eur=rate,
                incurred_on=stamp.now.date(),
                **stamp.added(),
            )
        )
    return get_car(conn, car_id, stamp.now)


def update_car(conn: Connection, car_id: int, data: dict, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    values = _validate_fields(
        conn,
        {k: v for k, v in data.items() if k in EDITABLE + ("asking_price",)},
        car_id,
        stamp.now,
    )
    if car["stage"] != "sourcing" and car["status"] == "active":
        errors = {
            k: t("{field} is required once a car is past Sourcing.", field=t(label))
            for k, label in REQUIRED_AFTER_SOURCING.items()
            if k in values and not values[k]
        }
        if errors:
            raise Invalid(t("Check the highlighted fields."), errors)
    if values:
        conn.execute(
            db.cars.update().where(db.cars.c.id == car_id).values(**values, **stamp.changed())
        )
    return get_car(conn, car_id, stamp.now)


def delete_car(conn: Connection, car_id: int) -> None:
    car = lock_row(conn, db.cars, car_id, "Car")
    has_records = any(
        count(conn, table, table.c.car_id == car_id)
        for table in (db.costs, db.documents, db.sales, db.shipment_cars)
    )
    check_delete(car["stage"], car["status"], has_records)
    conn.execute(db.leads.update().where(db.leads.c.car_id == car_id).values(car_id=None))
    conn.execute(db.stage_events.delete().where(db.stage_events.c.car_id == car_id))
    conn.execute(db.cars.delete().where(db.cars.c.id == car_id))


def _all_cars_out(
    conn: Connection, now: datetime, limits: dict, people: People, where=()
) -> list[dict]:
    query = select(db.cars).where(*where).order_by(db.cars.c.id)
    rows = [dict(r) for r in conn.execute(query).mappings()]
    ids = [r["id"] for r in rows]
    landed = landed_costs_by_car(conn, ids)
    ships = _open_shipments_by_car(conn, ids)
    names = _supplier_names(conn)
    return [
        car_out(
            r,
            now,
            limits,
            landed.get(r["id"], 0),
            ships.get(r["id"]),
            people,
            names.get(r["supplier_id"]),
        )
        for r in rows
    ]


def list_cars(
    conn: Connection,
    now: datetime,
    q: str | None = None,
    stage: list[str] | None = None,
    make: str | None = None,
    year_from: int | None = None,
    year_to: int | None = None,
    location: str | None = None,
    status: str | None = None,
    stuck: bool | None = None,
    sort: str | None = None,
    order: str = "asc",
    page_no: int = 1,
    page_size: int = 25,
) -> dict:
    where = []
    if q:
        where.append(contains(q, *CAR_TEXTS))
    if status in ("active", "dropped"):
        where.append(db.cars.c.status == status)
    elif status != "all":
        where.append(db.cars.c.status == "active")
    if stage:
        bad = [s for s in stage if s not in STAGE_KEYS]
        if bad:
            raise Invalid(t("Unknown stage."), {"stage": t("Unknown stage {stage}.", stage=bad[0])})
        where.append(db.cars.c.stage.in_(stage))
    if make:
        where.append(equals(make, db.cars.c.make))
    if year_from is not None:
        where.append(db.cars.c.year >= year_from)
    if year_to is not None:
        where.append(db.cars.c.year <= year_to)
    if location:
        where.append(contains(location, db.cars.c.location))
    items = _all_cars_out(conn, now, stage_limits(conn), people_by_id(conn), where)
    if stuck:
        items = [i for i in items if i["stuck"]]
    for i in items:
        i["landed_cost_cents"] = i["landed_cost"]["cents"]
    key = {"landed_cost": "landed_cost_cents", "stage": "stage_index", "days": "days_in_stage"}.get(
        sort or "", sort
    )
    items = sort_items(items, key, order, SORTABLE | {"landed_cost_cents"}, "created_at")
    if not sort:
        items.reverse()  # newest first by default
    return page(items, page_no, page_size)


def filter_options(conn: Connection) -> dict:
    makes = sorted(
        {r[0] for r in conn.execute(select(db.cars.c.make).distinct()) if r[0]}, key=str.lower
    )
    locations = sorted(
        {r[0] for r in conn.execute(select(db.cars.c.location).distinct()) if r[0]}, key=str.lower
    )
    return {"makes": makes, "locations": locations}


def board(conn: Connection, now: datetime) -> dict:
    limits = stage_limits(conn)
    cars = _all_cars_out(conn, now, limits, CARDS_SHOW_NO_PEOPLE, [db.cars.c.status == "active"])
    stages: list[dict[str, Any]] = []
    for key in STAGE_KEYS:
        in_stage = sorted(
            (c for c in cars if c["stage"] == key), key=lambda c: (-c["over"], -c["days_in_stage"])
        )
        stages.append(
            {
                "key": key,
                "label": stage_label(key),
                "phase": STAGE_PHASE[key],
                "limit": limits[key],
                "count": len(in_stage),
                "stuck": sum(1 for c in in_stage if c["stuck"]),
                "cars": [_card(c) for c in in_stage],
            }
        )
    phases = [
        {
            "key": k,
            "label": phase_label(k),
            "count": sum(s["count"] for s in stages if s["phase"] == k),
            "stuck": sum(s["stuck"] for s in stages if s["phase"] == k),
            "stages": [s["key"] for s in stages if s["phase"] == k],
        }
        for k in PHASES
    ]
    return {"phases": phases, "stages": stages}


def _card(c: dict) -> dict:
    return {
        "id": c["id"],
        "make": c["make"],
        "model": c["model"],
        "year": c["year"],
        "vin_tail": c["vin"][-6:] if c["vin"] else None,
        "location": c["location"],
        "stage": c["stage"],
        "days": c["days_in_stage"],
        "limit": c["stage_limit"],
        "stuck": c["stuck"],
        "over": c["over"],
        "shipment": c["shipment"],
        "actions": c["actions"],
    }
