"""Settings: stuck limits per stage, the last USD rate and the last backup time."""

from sqlalchemy import or_, select
from sqlalchemy.engine import Connection

from app import db
from app.clock import company_now
from app.errors import Invalid
from app.i18n import stage_label, t
from app.money import BAM_PER_EUR, BAM_RATE
from app.stages import DEFAULT_STAGE_LIMITS, STAGE_KEYS
from app.storage import stored_path


def get_value(conn: Connection, key: str, default=None):
    row = conn.execute(select(db.settings.c.value).where(db.settings.c.key == key)).first()
    return default if row is None else row[0]


def set_value(conn: Connection, key: str, value) -> None:
    now = company_now()
    exists = conn.execute(select(db.settings.c.id).where(db.settings.c.key == key)).first()
    if exists:
        conn.execute(
            db.settings.update().where(db.settings.c.key == key).values(value=value, updated_at=now)
        )
    else:
        conn.execute(
            db.settings.insert().values(key=key, value=value, created_at=now, updated_at=now)
        )


def stage_limits(conn: Connection) -> dict[str, int | None]:
    stored = get_value(conn, "stage_limits") or {}
    return {k: stored.get(k, DEFAULT_STAGE_LIMITS[k]) for k in STAGE_KEYS}


def has_sample_data(conn: Connection) -> bool:
    return any(
        conn.execute(select(table.c.id).where(table.c.is_sample.is_(True)).limit(1)).first()
        for table in db.DATA_TABLES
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
                errors[f"stage_limits.{key}"] = t("Unknown stage.")
                continue
            if value is not None and (
                not isinstance(value, int) or isinstance(value, bool) or value < 1 or value > 3650
            ):
                errors[f"stage_limits.{key}"] = t(
                    "{stage}: enter whole days from 1 to 3650, or leave it empty.",
                    stage=stage_label(key),
                )
                continue
            limits[key] = value
        if errors:
            raise Invalid(t("Check the stuck limits."), errors)
        set_value(conn, "stage_limits", limits)
    return get_settings(conn)


# Records a person adds to a sample car. Moving a sample car around the board is trying the app out,
# so stage events don't count, but adding a cost, a document, a sale or a lead, or putting it in a shipment, is real work.
REAL_WORK_TABLES = ("costs", "documents", "sales", "leads", "shipment_cars")


def _adopt_worked_on_cars(conn: Connection, sample_car_ids: list[int]) -> list[int]:
    """Turn sample cars that hold real records into real cars, with their whole history. Returns their ids."""
    if not sample_car_ids:
        return []
    kept: set[int] = set()
    for name in REAL_WORK_TABLES:
        table = db.metadata.tables[name]
        kept |= {
            r[0]
            for r in conn.execute(
                select(table.c.car_id)
                .where(table.c.car_id.in_(sample_car_ids), table.c.is_sample.is_(False))
                .distinct()
            )
        }
    if kept:
        ids = sorted(kept)
        for table in (db.stage_events, db.costs, db.documents, db.shipment_cars, db.sales):
            conn.execute(table.update().where(table.c.car_id.in_(ids)).values(is_sample=False))
        conn.execute(db.cars.update().where(db.cars.c.id.in_(ids)).values(is_sample=False))
    return sorted(kept)


def remove_sample_data(conn: Connection) -> dict:
    """Delete rows flagged as sample, and the records that belong to a sample car.

    A sample car with real work on it (a cost, a document, a sale or a lead, or a place in a shipment) is kept
    as a real car, with its history.
    Sample suppliers, customers or shipments that real records still use are kept.
    Who added and last changed what is kept stays as it was.
    Returns the paths of the uploaded files to remove from the file store once the change is saved.
    """
    sample_car_ids = [
        r[0] for r in conn.execute(select(db.cars.c.id).where(db.cars.c.is_sample.is_(True)))
    ]
    kept_cars = _adopt_worked_on_cars(conn, sample_car_ids)
    sample_car_ids = [i for i in sample_car_ids if i not in kept_cars]
    stored = [
        stored_path(r.car_id, r.stored_name)
        for r in conn.execute(
            select(db.documents.c.car_id, db.documents.c.stored_name).where(
                or_(db.documents.c.is_sample.is_(True), db.documents.c.car_id.in_(sample_car_ids))
            )
        )
    ]
    removed = {}
    for table in (db.stage_events, db.costs, db.documents, db.shipment_cars, db.sales):
        res = conn.execute(
            table.delete().where(
                or_(table.c.is_sample.is_(True), table.c.car_id.in_(sample_car_ids))
            )
        )
        removed[table.name] = res.rowcount
    conn.execute(db.leads.update().where(db.leads.c.car_id.in_(sample_car_ids)).values(car_id=None))
    removed["leads"] = conn.execute(
        db.leads.delete().where(db.leads.c.is_sample.is_(True))
    ).rowcount
    removed["cars"] = conn.execute(
        db.cars.delete().where(db.cars.c.id.in_(sample_car_ids))
    ).rowcount

    used_shipments = select(db.shipment_cars.c.shipment_id)
    removed["shipments"] = conn.execute(
        db.shipments.delete().where(
            db.shipments.c.is_sample.is_(True), db.shipments.c.id.not_in(used_shipments)
        )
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
        db.customers.delete().where(
            db.customers.c.is_sample.is_(True), db.customers.c.id.not_in(used_customers)
        )
    ).rowcount
    used_suppliers = select(db.cars.c.supplier_id).where(db.cars.c.supplier_id.isnot(None))
    removed["suppliers"] = conn.execute(
        db.suppliers.delete().where(
            db.suppliers.c.is_sample.is_(True), db.suppliers.c.id.not_in(used_suppliers)
        )
    ).rowcount
    # What is left was kept on purpose: real records use it. From now on it is real data.
    for table in db.DATA_TABLES:
        conn.execute(table.update().where(table.c.is_sample.is_(True)).values(is_sample=False))
    removed["cars_kept"] = len(kept_cars)
    return {"removed": removed, "files": stored}
