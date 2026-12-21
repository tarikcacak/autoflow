"""Settings: stuck limits per stage, the last USD rate and the last backup time."""

from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.money import BAM_PER_EUR, BAM_RATE
from app.stages import DEFAULT_STAGE_LIMITS, STAGE_KEYS, STAGE_LABEL


def get_value(conn: Connection, key: str, default=None):
    row = conn.execute(select(db.settings.c.value).where(db.settings.c.key == key)).first()
    return default if row is None else row[0]


def set_value(conn: Connection, key: str, value) -> None:
    now = datetime.now()
    exists = conn.execute(select(db.settings.c.id).where(db.settings.c.key == key)).first()
    if exists:
        conn.execute(db.settings.update().where(db.settings.c.key == key).values(value=value, updated_at=now))
    else:
        conn.execute(db.settings.insert().values(key=key, value=value, created_at=now, updated_at=now))


def stage_limits(conn: Connection) -> dict[str, int | None]:
    stored = get_value(conn, "stage_limits") or {}
    return {k: stored.get(k, DEFAULT_STAGE_LIMITS[k]) for k in STAGE_KEYS}


def has_sample_data(conn: Connection) -> bool:
    return any(
        conn.execute(select(t.c.id).where(t.c.is_sample.is_(True)).limit(1)).first() for t in db.DATA_TABLES
    )


def get_settings(conn: Connection) -> dict:
    return {
        "stage_limits": stage_limits(conn),
        "last_usd_rate": get_value(conn, "last_usd_rate"),
        "last_backup_at": get_value(conn, "last_backup_at"),
        "bam_per_eur": str(BAM_PER_EUR),
        "bam_rate": BAM_RATE,
        "has_sample_data": has_sample_data(conn),
    }


def update_settings(conn: Connection, data: dict) -> dict:
    if "stage_limits" in data and data["stage_limits"] is not None:
        limits = stage_limits(conn)
        errors = {}
        for key, value in data["stage_limits"].items():
            if key not in STAGE_KEYS:
                errors[f"stage_limits.{key}"] = "Unknown stage."
                continue
            if value is not None and (not isinstance(value, int) or isinstance(value, bool) or value < 1 or value > 3650):
                errors[f"stage_limits.{key}"] = f"{STAGE_LABEL[key]}: enter whole days from 1 to 3650, or leave it empty."
                continue
            limits[key] = value
        if errors:
            raise Invalid("Check the stuck limits.", errors)
        set_value(conn, "stage_limits", limits)
    return get_settings(conn)


def remove_sample_data(conn: Connection) -> dict:
    """Delete rows flagged as sample. Records that belong to a sample car go with it.

    Sample suppliers, customers or shipments that real records still use are kept.
    Returns the uploaded file names that should be removed from disk.
    """
    sample_car_ids = [r[0] for r in conn.execute(select(db.cars.c.id).where(db.cars.c.is_sample.is_(True)))]
    stored = [
        (r.car_id, r.stored_name)
        for r in conn.execute(
            select(db.documents.c.car_id, db.documents.c.stored_name).where(
                or_(db.documents.c.is_sample.is_(True), db.documents.c.car_id.in_(sample_car_ids))
            )
        )
    ]
    removed = {}
    for t in (db.stage_events, db.costs, db.documents, db.shipment_cars, db.sales):
        res = conn.execute(t.delete().where(or_(t.c.is_sample.is_(True), t.c.car_id.in_(sample_car_ids))))
        removed[t.name] = res.rowcount
    conn.execute(db.leads.update().where(db.leads.c.car_id.in_(sample_car_ids)).values(car_id=None))
    removed["leads"] = conn.execute(db.leads.delete().where(db.leads.c.is_sample.is_(True))).rowcount
    removed["cars"] = conn.execute(db.cars.delete().where(db.cars.c.id.in_(sample_car_ids))).rowcount

    used_shipments = select(db.shipment_cars.c.shipment_id)
    removed["shipments"] = conn.execute(
        db.shipments.delete().where(db.shipments.c.is_sample.is_(True), db.shipments.c.id.not_in(used_shipments))
    ).rowcount
    conn.execute(
        db.stage_events.update()
        .where(db.stage_events.c.shipment_id.not_in(select(db.shipments.c.id)))
        .values(shipment_id=None)
    )
    used_customers = select(db.leads.c.customer_id).union(
        select(db.sales.c.customer_id).where(db.sales.c.customer_id.isnot(None))
    )
    removed["customers"] = conn.execute(
        db.customers.delete().where(db.customers.c.is_sample.is_(True), db.customers.c.id.not_in(used_customers))
    ).rowcount
    used_suppliers = select(db.cars.c.supplier_id).where(db.cars.c.supplier_id.isnot(None))
    removed["suppliers"] = conn.execute(
        db.suppliers.delete().where(db.suppliers.c.is_sample.is_(True), db.suppliers.c.id.not_in(used_suppliers))
    ).rowcount
    return {"removed": removed, "files": stored}
