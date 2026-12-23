"""Shipments: a truck or container of cars that move between the three shipping stages together."""

from sqlalchemy import func, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import stage_label, t
from app.matching import SHIPMENT_TEXTS, contains, equals
from app.services.common import get_row, lock_row, open_shipment, page, set_stages, sort_items
from app.services.users import People, authorship, people_by_id
from app.stages import SHIPMENT_NOTE, SHIPMENT_STAGES, RuleError, check_shipment_move
from app.stamp import Stamp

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


def shipment_out(s: dict, car_count: int, people: People) -> dict:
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
        **authorship(s, people),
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
        where.append(contains(q, *SHIPMENT_TEXTS))
    if stage:
        where.append(db.shipments.c.stage == stage)
    counts = _car_counts(conn)
    people = people_by_id(conn)
    query = select(db.shipments).where(*where).order_by(db.shipments.c.id)
    items = [
        shipment_out(dict(r), counts.get(r["id"], 0), people)
        for r in conn.execute(query).mappings()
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
    out = shipment_out(s, len(cars), people_by_id(conn))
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
            q = select(db.shipments.c.id).where(equals(ref, db.shipments.c.reference))
            if shipment_id:
                q = q.where(db.shipments.c.id != shipment_id)
            if conn.execute(q).first():
                errors["reference"] = t("Another shipment already has this reference.")
    if ("mode" in values or shipment_id is None) and values.get("mode") not in MODES:
        errors["mode"] = t("Pick truck or container.")
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def create_shipment(conn: Connection, data: dict, stamp: Stamp) -> dict:
    values = _validate(conn, data, None)
    stage = data.get("stage") or "awaiting_pickup"
    if stage not in ("awaiting_pickup", "in_transit"):
        raise Invalid(
            t("Check the stage."), {"stage": t("A new shipment is Awaiting pickup or In transit.")}
        )
    sid = db.insert_row(conn, db.shipments, **values, stage=stage, **stamp.added())
    return get_shipment(conn, sid)


def update_shipment(conn: Connection, shipment_id: int, data: dict, stamp: Stamp) -> dict:
    get_row(conn, db.shipments, shipment_id, "Shipment")
    values = _validate(conn, data, shipment_id)
    if values:
        conn.execute(
            db.shipments.update()
            .where(db.shipments.c.id == shipment_id)
            .values(**values, **stamp.changed())
        )
    return get_shipment(conn, shipment_id)


def _mark_changed(conn: Connection, shipment_id: int, stamp: Stamp) -> None:
    conn.execute(
        db.shipments.update().where(db.shipments.c.id == shipment_id).values(**stamp.changed())
    )


def delete_shipment(conn: Connection, shipment_id: int) -> None:
    s = lock_row(conn, db.shipments, shipment_id, "Shipment")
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


def add_car(conn: Connection, shipment_id: int, car_id: int, stamp: Stamp) -> dict:
    s = lock_row(conn, db.shipments, shipment_id, "Shipment")
    car = lock_row(conn, db.cars, car_id, "Car")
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
            shipment_id=shipment_id, car_id=car_id, created_at=stamp.now, updated_at=stamp.now
        )
    )
    _mark_changed(conn, shipment_id, stamp)
    return get_shipment(conn, shipment_id)


def remove_car(conn: Connection, shipment_id: int, car_id: int, stamp: Stamp) -> dict:
    lock_row(conn, db.shipments, shipment_id, "Shipment")
    res = conn.execute(
        db.shipment_cars.delete().where(
            db.shipment_cars.c.shipment_id == shipment_id, db.shipment_cars.c.car_id == car_id
        )
    )
    if res.rowcount == 0:
        raise Invalid(
            t("That car is not in this shipment."), {"car_id": t("Not in this shipment.")}
        )
    _mark_changed(conn, shipment_id, stamp)
    return get_shipment(conn, shipment_id)


def _lock_cars(conn: Connection, shipment_id: int) -> list[dict]:
    rows = conn.execute(
        select(db.cars)
        .join(db.shipment_cars, db.shipment_cars.c.car_id == db.cars.c.id)
        .where(db.shipment_cars.c.shipment_id == shipment_id)
        .order_by(db.cars.c.id)
        .with_for_update(of=db.cars)
    ).mappings()
    return [dict(r) for r in rows]


def move_shipment(
    conn: Connection, shipment_id: int, to_stage: str, note: str | None, stamp: Stamp
) -> dict:
    """Move the shipment one step and every car in it with it, in one transaction."""
    s = lock_row(conn, db.shipments, shipment_id, "Shipment")
    cars = _lock_cars(conn, shipment_id)
    direction = check_shipment_move(
        s["stage"], to_stage, [c["stage"] for c in cars], s["reference"]
    )
    text = SHIPMENT_NOTE.format(reference=s["reference"])
    if note and note.strip():
        text += f". {note.strip()}"
    set_stages(conn, cars, to_stage, stamp, "move", text, shipment_id)
    values: dict = {"stage": to_stage, **stamp.changed()}
    if to_stage == "in_transit" and direction == "forward" and not s["departed_on"]:
        values["departed_on"] = stamp.now.date()
    if to_stage == "arrived":
        values["arrived_on"] = stamp.now.date()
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
