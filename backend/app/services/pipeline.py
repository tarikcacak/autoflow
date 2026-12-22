"""Moving cars: one step forward or back, cancel a deal, drop and restore, and the timeline."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import stage_label, t
from app.services.cars import get_car
from app.services.common import add_event, car_facts, get_row, open_sale, set_stage, validate_vin
from app.stages import (
    CANCEL_NOTE_SEPARATOR,
    CANCEL_NOTES,
    CAR_ADDED_NOTE,
    RESTORED_NOTE,
    SHIPMENT_NOTE,
    SHIPMENT_NOTE_SEPARATOR,
    AppNote,
    check_cancel,
    check_drop,
    check_move,
    check_restore,
)

DEPOSIT_OUTCOMES = ("kept", "refunded")


def move_car(
    conn: Connection,
    car_id: int,
    to_stage: str,
    note: str | None,
    now: datetime,
    deposit_outcome: str | None = None,
) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
    if car["stage"] == "reserved" and to_stage == "listed" and car["status"] == "active":
        # Moving a reserved car back to Listed is the same as cancelling the reservation.
        return cancel_sale(conn, car_id, deposit_outcome, note, now)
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
                    updated_at=now,
                )
            )
        elif car["stage"] == "delivered" and sale:
            conn.execute(
                db.sales.update()
                .where(db.sales.c.id == sale["id"])
                .values(delivered_on=None, updated_at=now)
            )
    set_stage(conn, car, to_stage, now, "move", note)
    return get_car(conn, car_id, now)


def cancel_sale(
    conn: Connection, car_id: int, deposit_outcome: str | None, note: str | None, now: datetime
) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
    check_cancel(car_facts(conn, car))
    if deposit_outcome not in DEPOSIT_OUTCOMES:
        raise Invalid(
            t("Say whether the deposit was kept or refunded."),
            {"deposit_outcome": t("Pick kept or refunded.")},
        )
    sale = open_sale(conn, car_id)
    app_note = AppNote(CANCEL_NOTES[(car["stage"], deposit_outcome)])
    if sale:
        conn.execute(
            db.sales.update()
            .where(db.sales.c.id == sale["id"])
            .values(
                status="cancelled",
                cancelled_on=now.date(),
                deposit_outcome=deposit_outcome,
                updated_at=now,
            )
        )
    text = app_note.with_typed(note, CANCEL_NOTE_SEPARATOR)
    set_stage(conn, car, "listed", now, "cancel", text, app_note=app_note)
    return get_car(conn, car_id, now)


def drop_car(conn: Connection, car_id: int, reason: str | None, now: datetime) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
    check_drop(car_facts(conn, car))
    if not reason or not reason.strip():
        raise Invalid(t("Give a reason for dropping the car."), {"reason": t("Enter a reason.")})
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id == car_id)
        .values(status="dropped", dropped_reason=reason.strip(), updated_at=now)
    )
    add_event(conn, car_id, "sourcing", None, "drop", now, reason.strip())
    return get_car(conn, car_id, now)


def restore_car(conn: Connection, car_id: int, now: datetime) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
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
            stage_entered_at=now,
            updated_at=now,
        )
    )
    add_event(
        conn,
        car_id,
        None,
        "sourcing",
        "restore",
        now,
        RESTORED_NOTE,
        app_note=AppNote(RESTORED_NOTE),
    )
    return get_car(conn, car_id, now)


APP_NOTES = (CAR_ADDED_NOTE, RESTORED_NOTE, *CANCEL_NOTES.values())
OPENING_NOTES = (CAR_ADDED_NOTE, RESTORED_NOTE)


def _stored_app_note(event: dict) -> AppNote | None:
    if not event["app_note"]:
        return None
    return AppNote(event["app_note"], event["app_note_args"] or {})


def _earlier_shipment_note(note: str, reference: str | None) -> AppNote | None:
    if reference is None:
        return None
    app_note = AppNote(SHIPMENT_NOTE, {"reference": reference})
    english = app_note.english()
    if note == english or note.startswith(english + SHIPMENT_NOTE_SEPARATOR):
        return app_note
    return None


def _earlier_app_note(event: dict, reference: str | None) -> AppNote | None:
    note = event["note"]
    if event["kind"] == "cancel":
        return next((AppNote(c) for c in CANCEL_NOTES.values() if note.startswith(c)), None)
    if event["from_stage"] is None and note in OPENING_NOTES:
        return AppNote(note)
    return _earlier_shipment_note(note, reference)


def _shown_note(event: dict, reference: str | None) -> str | None:
    note = event["note"]
    if note is None:
        return None
    app_note = _stored_app_note(event) or _earlier_app_note(event, reference)
    if app_note is None or not note.startswith(app_note.english()):
        return note
    return t(app_note.template, **app_note.args) + note[len(app_note.english()) :]


def timeline(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    refs = {
        r.id: r.reference for r in conn.execute(select(db.shipments.c.id, db.shipments.c.reference))
    }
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
            "note": _shown_note(dict(r), refs.get(r["shipment_id"])),
            "shipment": {"id": r["shipment_id"], "reference": refs.get(r["shipment_id"])}
            if r["shipment_id"]
            else None,
        }
        for r in rows
    ]
