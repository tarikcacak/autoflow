"""Shipments: a truck or container of cars that move between the three shipping stages together."""

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import stage_label, t
from app.services.common import get_row, open_shipment, page, set_stage, sort_items
from app.stages import (
    SHIPMENT_NOTE,
    SHIPMENT_NOTE_SEPARATOR,
    SHIPMENT_STAGES,
    AppNote,
    RuleError,
    check_shipment_move,
)

MODES = ("truck", "container")
FIELDS = (
    "reference",
    "mode",
    "carrier",
    "tracking_number",
    "origin",
    "destination",
    "departed_on",
    "expected_arrival_on",
    "arrived_on",
    "notes",
)


def _d(v):
    return v.isoformat() if v else None


def shipment_out(s: dict, car_count: int) -> dict:
    return {
        "id": s["id"],
        "reference": s["reference"],
        "mode": s["mode"],
        "carrier": s["carrier"],
        "tracking_number": s["tracking_number"],
        "origin": s["origin"],
        "destination": s["destination"],
        "departed_on": _d(s["departed_on"]),
        "expected_arrival_on": _d(s["expected_arrival_on"]),
        "arrived_on": _d(s["arrived_on"]),
        "stage": s["stage"],
        "stage_label": stage_label(s["stage"]),
        "open": s["stage"] != "arrived",
        "notes": s["notes"],
        "car_count": car_count,
    }


def _car_counts(conn: Connection) -> dict[int, int]:
    q = select(db.shipment_cars.c.shipment_id, func.count()).group_by(
        db.shipment_cars.c.shipment_id
    )
    return {sid: n for sid, n in conn.execute(q)}


def list_shipments(
    conn: Connection,
    q: str | None = None,
    stage: str | None = None,
    sort: str | None = None,
    order: str = "desc",
    page_no: int = 1,
    page_size: int = 25,
) -> dict:
    where = []
    if q:
        like = f"%{q}%"
        where.append(
            db.shipments.c.reference.ilike(like)
            | db.shipments.c.carrier.ilike(like)
            | db.shipments.c.tracking_number.ilike(like)
        )
    if stage:
        where.append(db.shipments.c.stage == stage)
    counts = _car_counts(conn)
    items = [
        shipment_out(dict(r), counts.get(r["id"], 0))
        for r in conn.execute(select(db.shipments).where(*where)).mappings()
    ]
    items = sort_items(
        items,
        sort or "id",
        order,
        {
            "id",
            "reference",
            "mode",
            "carrier",
            "stage",
            "departed_on",
            "expected_arrival_on",
            "car_count",
        },
        "id",
    )
    return page(items, page_no, page_size)


def get_shipment(conn: Connection, shipment_id: int) -> dict:
    s = get_row(conn, db.shipments, shipment_id, "Shipment")
    cars = [
        dict(r)
        for r in conn.execute(
            select(
                db.cars.c.id,
                db.cars.c.vin,
                db.cars.c.make,
                db.cars.c.model,
                db.cars.c.year,
                db.cars.c.stage,
                db.cars.c.location,
            )
            .join(db.shipment_cars, db.shipment_cars.c.car_id == db.cars.c.id)
            .where(db.shipment_cars.c.shipment_id == shipment_id)
            .order_by(db.cars.c.make, db.cars.c.model)
        ).mappings()
    ]
    for c in cars:
        c["stage_label"] = stage_label(c["stage"])
    out = shipment_out(s, len(cars))
    out["cars"] = cars
    return out


def _validate(conn: Connection, data: dict, shipment_id: int | None) -> dict:
    values = {k: data[k] for k in FIELDS if k in data}
    for k, v in list(values.items()):
        if isinstance(v, str):
            values[k] = v.strip() or None
    errors = {}
    if "reference" in values or shipment_id is None:
        ref = values.get("reference")
        if not ref:
            errors["reference"] = t("Enter a reference, for example TR-0142.")
        else:
            q = select(db.shipments.c.id).where(func.lower(db.shipments.c.reference) == ref.lower())
            if shipment_id:
                q = q.where(db.shipments.c.id != shipment_id)
            if conn.execute(q).first():
                errors["reference"] = t("Another shipment already has this reference.")
    if ("mode" in values or shipment_id is None) and values.get("mode") not in MODES:
        errors["mode"] = t("Pick truck or container.")
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def create_shipment(conn: Connection, data: dict, now: datetime) -> dict:
    values = _validate(conn, data, None)
    stage = data.get("stage") or "awaiting_pickup"
    if stage not in ("awaiting_pickup", "in_transit"):
        raise Invalid(
            t("Check the stage."), {"stage": t("A new shipment is Awaiting pickup or In transit.")}
        )
    sid = db.insert_row(conn, db.shipments, **values, stage=stage, created_at=now, updated_at=now)
    return get_shipment(conn, sid)


def update_shipment(conn: Connection, shipment_id: int, data: dict, now: datetime) -> dict:
    get_row(conn, db.shipments, shipment_id, "Shipment")
    values = _validate(conn, data, shipment_id)
    if values:
        conn.execute(
            db.shipments.update()
            .where(db.shipments.c.id == shipment_id)
            .values(**values, updated_at=now)
        )
    return get_shipment(conn, shipment_id)


def delete_shipment(conn: Connection, shipment_id: int) -> None:
    s = get_row(conn, db.shipments, shipment_id, "Shipment")
    if conn.execute(
        select(db.shipment_cars.c.id).where(db.shipment_cars.c.shipment_id == shipment_id)
    ).first():
        raise RuleError(
            t("Shipment {reference} still has cars. Remove them first.", reference=s["reference"]),
            "has_cars",
        )
    conn.execute(
        db.stage_events.update()
        .where(db.stage_events.c.shipment_id == shipment_id)
        .values(shipment_id=None)
    )
    conn.execute(db.shipments.delete().where(db.shipments.c.id == shipment_id))


def add_car(conn: Connection, shipment_id: int, car_id: int, now: datetime) -> dict:
    s = get_row(conn, db.shipments, shipment_id, "Shipment")
    car = get_row(conn, db.cars, car_id, "Car")
    if s["stage"] == "arrived":
        raise RuleError(
            t(
                "Shipment {reference} has arrived. Cars can't be added to it now.",
                reference=s["reference"],
            ),
            "shipment_arrived",
        )
    if car["status"] != "active":
        raise RuleError(t("A dropped car can't be added to a shipment."), "dropped")
    if car["stage"] != s["stage"]:
        raise RuleError(
            t(
                "The car is in {car_stage} but shipment {reference} is {shipment_stage}. "
                "Only cars in the same stage can be added.",
                car_stage=stage_label(car["stage"]),
                reference=s["reference"],
                shipment_stage=stage_label(s["stage"]),
            ),
            "stage_mismatch",
        )
    other = open_shipment(conn, car_id)
    if other:
        if other["id"] == shipment_id:
            raise RuleError(
                t("The car is already in shipment {reference}.", reference=s["reference"]),
                "already_in",
            )
        raise RuleError(
            t(
                "The car is already in shipment {reference}. Remove it from there first.",
                reference=other["reference"],
            ),
            "in_other",
        )
    conn.execute(
        db.shipment_cars.delete().where(
            db.shipment_cars.c.shipment_id == shipment_id, db.shipment_cars.c.car_id == car_id
        )
    )
    conn.execute(
        db.shipment_cars.insert().values(
            shipment_id=shipment_id, car_id=car_id, created_at=now, updated_at=now
        )
    )
    return get_shipment(conn, shipment_id)


def remove_car(conn: Connection, shipment_id: int, car_id: int) -> dict:
    get_row(conn, db.shipments, shipment_id, "Shipment")
    res = conn.execute(
        db.shipment_cars.delete().where(
            db.shipment_cars.c.shipment_id == shipment_id, db.shipment_cars.c.car_id == car_id
        )
    )
    if res.rowcount == 0:
        raise Invalid(
            t("That car is not in this shipment."), {"car_id": t("Not in this shipment.")}
        )
    return get_shipment(conn, shipment_id)


def move_shipment(
    conn: Connection, shipment_id: int, to_stage: str, note: str | None, now: datetime
) -> dict:
    """Move the shipment one step and every car in it with it, in one transaction."""
    s = get_row(conn, db.shipments, shipment_id, "Shipment")
    cars = [
        dict(r)
        for r in conn.execute(
            select(db.cars)
            .join(db.shipment_cars, db.shipment_cars.c.car_id == db.cars.c.id)
            .where(db.shipment_cars.c.shipment_id == shipment_id)
        ).mappings()
    ]
    direction = check_shipment_move(
        s["stage"], to_stage, [c["stage"] for c in cars], s["reference"]
    )
    app_note = AppNote(SHIPMENT_NOTE, {"reference": s["reference"]})
    text = app_note.with_typed(note, SHIPMENT_NOTE_SEPARATOR)
    for car in cars:
        set_stage(conn, car, to_stage, now, "move", text, shipment_id, app_note)
    values: dict = {"stage": to_stage, "updated_at": now}
    if to_stage == "in_transit" and direction == "forward" and not s["departed_on"]:
        values["departed_on"] = now.date()
    if to_stage == "arrived":
        values["arrived_on"] = now.date()
    if s["stage"] == "arrived":
        values["arrived_on"] = None
    if to_stage == "awaiting_pickup":
        values["departed_on"] = None
    conn.execute(db.shipments.update().where(db.shipments.c.id == shipment_id).values(**values))
    return get_shipment(conn, shipment_id)


def candidate_cars(conn: Connection, shipment_id: int) -> list[dict]:
    """Cars that could join this shipment: same stage, active, not in another open shipment."""
    s = get_row(conn, db.shipments, shipment_id, "Shipment")
    if s["stage"] not in SHIPMENT_STAGES or s["stage"] == "arrived":
        return []
    in_open = (
        select(db.shipment_cars.c.car_id)
        .join(db.shipments, db.shipments.c.id == db.shipment_cars.c.shipment_id)
        .where(db.shipments.c.stage != "arrived")
    )
    rows = conn.execute(
        select(
            db.cars.c.id,
            db.cars.c.vin,
            db.cars.c.make,
            db.cars.c.model,
            db.cars.c.year,
            db.cars.c.location,
        )
        .where(
            db.cars.c.stage == s["stage"],
            db.cars.c.status == "active",
            db.cars.c.id.not_in(in_open),
        )
        .order_by(db.cars.c.make, db.cars.c.model)
    ).mappings()
    return [dict(r) for r in rows]
