"""Helpers shared by the services: lookups, the car's facts for the rules, stage events and paging."""

import re
from collections.abc import Sequence

from sqlalchemy import Select, and_, func, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid, NotFound
from app.i18n import t
from app.money import MoneyError, known_currency, rate_for, to_eur_cents
from app.stages import CarFacts
from app.stamp import Stamp

VIN_RE = re.compile(r"^[A-HJ-NPR-Z0-9]{17}$")


def _found_row(conn: Connection, query: Select, row_id: int, what: str) -> dict:
    row = conn.execute(query).mappings().first()
    if row is None:
        raise NotFound(t(f"{what} {{id}} was not found.", id=row_id))
    return dict(row)


def get_row(conn: Connection, table, row_id: int, what: str) -> dict:
    return _found_row(conn, select(table).where(table.c.id == row_id), row_id, what)


def lock_row(conn: Connection, table, row_id: int, what: str) -> dict:
    query = select(table).where(table.c.id == row_id).with_for_update()
    return _found_row(conn, query, row_id, what)


def normalize_vin(vin: str | None) -> str | None:
    if vin is None:
        return None
    vin = vin.strip().upper()
    return vin or None


def validate_vin(conn: Connection, vin: str | None, car_id: int | None = None) -> str | None:
    vin = normalize_vin(vin)
    if vin is None:
        return None
    if not VIN_RE.match(vin):
        raise Invalid(
            t("Check the VIN."), {"vin": t("A VIN has 17 letters and digits, without I, O or Q.")}
        )
    q = select(db.cars.c.id).where(db.cars.c.vin == vin, db.cars.c.status != "dropped")
    if car_id is not None:
        q = q.where(db.cars.c.id != car_id)
    if conn.execute(q).first():
        raise Invalid(t("Check the VIN."), {"vin": t("Another car already has this VIN.")})
    return vin


def money_in(
    value: dict | None,
    field: str,
    conn: Connection | None = None,
    allow_zero: bool = False,
) -> tuple[int, str, str]:
    """Validate a money input {cents, currency, rate?}. Returns (cents, currency, rate_to_eur)."""
    if value is None:
        raise Invalid(t("Enter an amount."), {field: t("Enter an amount.")})
    cents = value.get("cents")
    if cents is None:
        raise Invalid(t("Enter an amount."), {field: t("Enter an amount.")})
    if cents < 0 or (cents == 0 and not allow_zero):
        raise Invalid(t("Check the amount."), {field: t("The amount must be more than 0.")})
    try:
        currency = known_currency(value.get("currency"))
        rate = rate_for(currency, value.get("rate"))
    except MoneyError as e:
        raise Invalid(str(e), {field: str(e)}) from None
    if currency == "USD" and conn is not None:
        from app.services.settings import set_value

        set_value(conn, "last_usd_rate", rate)
    return int(cents), currency, rate


def open_shipment(conn: Connection, car_id: int) -> dict | None:
    """The shipment that has not arrived yet that this car belongs to."""
    row = (
        conn.execute(
            select(db.shipments)
            .join(db.shipment_cars, db.shipment_cars.c.shipment_id == db.shipments.c.id)
            .where(db.shipment_cars.c.car_id == car_id, db.shipments.c.stage != "arrived")
        )
        .mappings()
        .first()
    )
    return dict(row) if row else None


def current_shipment(conn: Connection, car_id: int) -> dict | None:
    """The most recent shipment this car belongs to, open or arrived."""
    row = (
        conn.execute(
            select(db.shipments)
            .join(db.shipment_cars, db.shipment_cars.c.shipment_id == db.shipments.c.id)
            .where(db.shipment_cars.c.car_id == car_id)
            .order_by(db.shipments.c.id.desc())
        )
        .mappings()
        .first()
    )
    return dict(row) if row else None


def open_sale(conn: Connection, car_id: int) -> dict | None:
    row = (
        conn.execute(
            select(db.sales).where(db.sales.c.car_id == car_id, db.sales.c.status != "cancelled")
        )
        .mappings()
        .first()
    )
    return dict(row) if row else None


def car_facts(conn: Connection, car: dict) -> CarFacts:
    has_purchase = (
        conn.execute(
            select(db.costs.c.id).where(
                db.costs.c.car_id == car["id"], db.costs.c.category == "purchase"
            )
        ).first()
        is not None
    )
    sale = open_sale(conn, car["id"]) or {}
    ship = open_shipment(conn, car["id"])
    return CarFacts(
        stage=car["stage"],
        status=car["status"],
        vin=car["vin"],
        make=car["make"],
        model=car["model"],
        year=car["year"],
        supplier_id=car["supplier_id"],
        has_purchase_cost=has_purchase,
        sale_customer_id=sale.get("customer_id"),
        sale_deposit_cents=sale.get("deposit_cents"),
        sale_reserved_on=sale.get("reserved_on"),
        sale_price_cents=sale.get("sale_price_cents"),
        sale_vat_cents=sale.get("sale_vat_cents"),
        sale_sold_on=sale.get("sold_on"),
        sale_delivered_on=sale.get("delivered_on"),
        locked_by_shipment=ship["reference"] if ship else None,
    )


def _event_values(
    car_id: int,
    from_stage: str | None,
    to_stage: str | None,
    kind: str,
    stamp: Stamp,
    note: str | None,
    shipment_id: int | None = None,
) -> dict:
    return {
        "car_id": car_id,
        "from_stage": from_stage,
        "to_stage": to_stage,
        "kind": kind,
        "note": note or None,
        "shipment_id": shipment_id,
        "at": stamp.now,
        **stamp.added(),
    }


def set_stages(
    conn: Connection,
    cars: Sequence[dict],
    to_stage: str,
    stamp: Stamp,
    kind: str = "move",
    note: str | None = None,
    shipment_id: int | None = None,
) -> None:
    if not cars:
        return
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id.in_([car["id"] for car in cars]))
        .values(stage=to_stage, stage_entered_at=stamp.now, **stamp.changed())
    )
    events = [
        _event_values(car["id"], car["stage"], to_stage, kind, stamp, note, shipment_id)
        for car in cars
    ]
    conn.execute(db.stage_events.insert().values(events))


def set_stage(
    conn: Connection,
    car: dict,
    to_stage: str,
    stamp: Stamp,
    kind: str = "move",
    note: str | None = None,
) -> None:
    set_stages(conn, [car], to_stage, stamp, kind, note)


def add_event(
    conn: Connection,
    car_id: int,
    from_stage: str | None,
    to_stage: str | None,
    kind: str,
    stamp: Stamp,
    note: str | None = None,
) -> None:
    values = _event_values(car_id, from_stage, to_stage, kind, stamp, note)
    conn.execute(db.stage_events.insert().values(**values))


def landed_costs_by_car(conn: Connection, car_ids: list[int] | None = None) -> dict[int, int]:
    """EUR landed cost per car: every line converted then summed, minus reclaimable VAT."""
    q = select(db.costs)
    if car_ids is not None:
        if not car_ids:
            return {}
        q = q.where(db.costs.c.car_id.in_(car_ids))
    out: dict[int, int] = {}
    for c in conn.execute(q).mappings():
        if c["category"] == "vat" and c["vat_reclaimable"]:
            continue
        out[c["car_id"]] = out.get(c["car_id"], 0) + to_eur_cents(
            c["amount_cents"], c["currency"], c["rate_to_eur"]
        )
    return out


def net_sale_eur_or_none(sale: dict) -> int | None:
    if sale.get("sale_price_cents") is None:
        return None
    return net_sale_eur(sale)


def net_sale_eur(sale: dict) -> int:
    net = sale["sale_price_cents"] - (sale.get("sale_vat_cents") or 0)
    return to_eur_cents(net, sale["sale_price_currency"], sale["sale_price_rate"])


def page(items: list, page_no: int, page_size: int) -> dict:
    page_no = max(1, page_no)
    page_size = max(1, min(page_size, 500))
    start = (page_no - 1) * page_size
    return {"items": items[start : start + page_size], "total": len(items)}


def sort_items(
    items: list[dict], sort: str | None, order: str, allowed: set[str], default: str
) -> list[dict]:
    key = sort if sort in allowed else default
    reverse = order == "desc"
    present = [i for i in items if i.get(key) is not None]
    missing = [i for i in items if i.get(key) is None]

    def k(i):
        v = i[key]
        if isinstance(v, dict) and "cents" in v:
            return v["cents"]
        if isinstance(v, str):
            return v.lower()
        return v

    present.sort(key=k, reverse=reverse)
    return present + missing  # empty values always last


def count(conn: Connection, table, *where) -> int:
    return conn.execute(
        select(func.count()).select_from(table).where(and_(True, *where))
    ).scalar_one()
