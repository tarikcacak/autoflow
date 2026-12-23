"""Moving cars: one step forward or back, cancel a deal, drop and restore, and the timeline."""

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import stage_label, t
from app.services.cars import get_car
from app.services.common import (
    add_event,
    car_facts,
    get_row,
    lock_row,
    open_sale,
    set_stage,
    validate_vin,
)
from app.services.users import authorship, people_by_id
from app.stages import (
    CAR_ADDED_NOTE,
    RESTORED_NOTE,
    SHIPMENT_NOTE,
    check_cancel,
    check_drop,
    check_move,
    check_restore,
)
from app.stamp import Stamp

DEPOSIT_OUTCOMES = ("kept", "refunded")


def move_car(
    conn: Connection,
    car_id: int,
    to_stage: str,
    note: str | None,
    stamp: Stamp,
    deposit_outcome: str | None = None,
) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    if car["stage"] == "reserved" and to_stage == "listed" and car["status"] == "active":
        # Moving a reserved car back to Listed is the same as cancelling the reservation.
        return cancel_sale(conn, car_id, deposit_outcome, note, stamp)
    facts = car_facts(conn, car)
    direction = check_move(facts, to_stage)
    if direction == "back":
        sale = open_sale(conn, car_id)
        if car["stage"] == "sold" and sale:
            conn.execute(
                db.sales.update()
                .where(db.sales.c.id == sale["id"])
                .values(
                    status="reserved",
                    sale_price_cents=None,
                    sale_price_currency=None,
                    sale_price_rate=None,
                    sale_vat_cents=None,
                    sold_on=None,
                    **stamp.changed(),
                )
            )
        elif car["stage"] == "delivered" and sale:
            conn.execute(
                db.sales.update()
                .where(db.sales.c.id == sale["id"])
                .values(delivered_on=None, **stamp.changed())
            )
    set_stage(conn, car, to_stage, stamp, "move", note)
    return get_car(conn, car_id, stamp.now)


def cancel_sale(
    conn: Connection, car_id: int, deposit_outcome: str | None, note: str | None, stamp: Stamp
) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    check_cancel(car_facts(conn, car))
    if deposit_outcome not in DEPOSIT_OUTCOMES:
        raise Invalid(
            t("Say whether the deposit was kept or refunded."),
            {"deposit_outcome": t("Pick kept or refunded.")},
        )
    sale = open_sale(conn, car_id)
    what = "Reservation" if car["stage"] == "reserved" else "Sale"
    if sale:
        conn.execute(
            db.sales.update()
            .where(db.sales.c.id == sale["id"])
            .values(
                status="cancelled",
                cancelled_on=stamp.now.date(),
                deposit_outcome=deposit_outcome,
                **stamp.changed(),
            )
        )
    text = f"{what} cancelled, deposit {deposit_outcome}."
    if note and note.strip():
        text += f" {note.strip()}"
    set_stage(conn, car, "listed", stamp, "cancel", text)
    return get_car(conn, car_id, stamp.now)


def drop_car(conn: Connection, car_id: int, reason: str | None, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    check_drop(car_facts(conn, car))
    if not reason or not reason.strip():
        raise Invalid(t("Give a reason for dropping the car."), {"reason": t("Enter a reason.")})
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id == car_id)
        .values(status="dropped", dropped_reason=reason.strip(), **stamp.changed())
    )
    add_event(conn, car_id, "sourcing", None, "drop", stamp, reason.strip())
    return get_car(conn, car_id, stamp.now)


def restore_car(conn: Connection, car_id: int, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    check_restore(car_facts(conn, car))
    if car["vin"]:
        try:
            validate_vin(conn, car["vin"], car_id)
        except Invalid:
            raise Invalid(
                t("Another car now has this VIN. Change one of them before restoring."),
                {"vin": t("Another car already has this VIN.")},
            ) from None
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id == car_id)
        .values(
            status="active",
            dropped_reason=None,
            stage="sourcing",
            stage_entered_at=stamp.now,
            **stamp.changed(),
        )
    )
    add_event(conn, car_id, None, "sourcing", "restore", stamp, RESTORED_NOTE)
    return get_car(conn, car_id, stamp.now)


APP_NOTES = (CAR_ADDED_NOTE, RESTORED_NOTE)
NOTE_SEPARATOR = ". "


def _shown_note(note: str | None, reference: str | None) -> str | None:
    if note in APP_NOTES:
        return t(note)
    if note is None or reference is None:
        return note
    english = SHIPMENT_NOTE.format(reference=reference)
    if note != english and not note.startswith(english + NOTE_SEPARATOR):
        return note
    return t(SHIPMENT_NOTE, reference=reference) + note[len(english) :]


def timeline(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    refs = {
        r.id: r.reference for r in conn.execute(select(db.shipments.c.id, db.shipments.c.reference))
    }
    people = people_by_id(conn)
    rows = conn.execute(
        select(db.stage_events)
        .where(db.stage_events.c.car_id == car_id)
        .order_by(db.stage_events.c.at.desc(), db.stage_events.c.id.desc())
    ).mappings()
    return [
        {
            "id": r["id"],
            "at": r["at"].isoformat(timespec="seconds"),
            "kind": r["kind"],
            "from_stage": r["from_stage"],
            "from_label": stage_label(r["from_stage"]) if r["from_stage"] else None,
            "to_stage": r["to_stage"],
            "to_label": stage_label(r["to_stage"]) if r["to_stage"] else None,
            "note": _shown_note(r["note"], refs.get(r["shipment_id"])),
            "shipment": {"id": r["shipment_id"], "reference": refs.get(r["shipment_id"])}
            if r["shipment_id"]
            else None,
            **authorship(r, people),
        }
        for r in rows
    ]
