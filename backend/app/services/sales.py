"""Reservations, sales and deliveries. Each one also moves the car, in the same transaction."""

from collections.abc import Mapping
from datetime import date

from sqlalchemy import Select, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import t
from app.money import eur, money
from app.services.cars import get_car
from app.services.common import (
    car_facts,
    get_row,
    lock_row,
    money_in,
    net_sale_eur_or_none,
    open_sale,
    set_stage,
)
from app.services.users import People, authorship, people_by_id
from app.stages import RuleError, check_move
from app.stamp import Stamp


def _sale_query() -> Select:
    return select(db.sales, db.customers.c.name.label("customer_name")).outerjoin(
        db.customers, db.customers.c.id == db.sales.c.customer_id
    )


def sale_out(s: Mapping, people: People) -> dict:
    customer = {"id": s["customer_id"], "name": s["customer_name"]} if s["customer_id"] else None
    d = lambda v: v.isoformat() if v else None
    net = net_sale_eur_or_none(dict(s))
    return {
        "id": s["id"],
        "car_id": s["car_id"],
        "customer": customer,
        "status": s["status"],
        "deposit": money(s["deposit_cents"], s["deposit_currency"]),
        "deposit_rate": s["deposit_rate"],
        "reserved_on": d(s["reserved_on"]),
        "sale_price": money(s["sale_price_cents"], s["sale_price_currency"]),
        "sale_price_rate": s["sale_price_rate"],
        "sale_vat": money(s["sale_vat_cents"], s["sale_price_currency"]),
        "net_sale": eur(net) if net is not None else None,
        "sold_on": d(s["sold_on"]),
        "delivered_on": d(s["delivered_on"]),
        "cancelled_on": d(s["cancelled_on"]),
        "deposit_outcome": s["deposit_outcome"],
        "notes": s["notes"],
        **authorship(s, people),
    }


def list_sales(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    rows = conn.execute(
        _sale_query().where(db.sales.c.car_id == car_id).order_by(db.sales.c.id.desc())
    ).mappings()
    people = people_by_id(conn)
    return [sale_out(r, people) for r in rows]


def _customer(conn: Connection, customer_id) -> int:
    if (
        not customer_id
        or not conn.execute(
            select(db.customers.c.id).where(db.customers.c.id == customer_id)
        ).first()
    ):
        raise Invalid(t("Pick a customer."), {"customer_id": t("Pick a customer from the list.")})
    return customer_id


def _need_date(value: date | None, field: str, message: str) -> date:
    if not value:
        raise Invalid(t(message), {field: t(message)})
    return value


def reserve(conn: Connection, car_id: int, data: dict, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    if car["stage"] != "listed" or car["status"] != "active":
        raise RuleError(t("Only a car that is listed for sale can be reserved."), "not_listed")
    customer_id = _customer(conn, data.get("customer_id"))
    cents, currency, rate = money_in(data.get("deposit"), "deposit", conn, allow_zero=True)
    reserved_on = _need_date(data.get("reserved_on"), "reserved_on", "Enter the reservation date.")
    conn.execute(
        db.sales.insert().values(
            car_id=car_id,
            customer_id=customer_id,
            status="reserved",
            deposit_cents=cents,
            deposit_currency=currency,
            deposit_rate=rate,
            reserved_on=reserved_on,
            notes=(data.get("notes") or None),
            **stamp.added(),
        )
    )
    check_move(car_facts(conn, car), "reserved")
    set_stage(conn, car, "reserved", stamp, "move", data.get("note"))
    return get_car(conn, car_id, stamp.now)


def sell(conn: Connection, car_id: int, data: dict, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    sale = open_sale(conn, car_id)
    if car["stage"] != "reserved" or not sale:
        raise RuleError(t("Only a reserved car can be sold. Reserve it first."), "not_reserved")
    cents, currency, rate = money_in(data.get("sale_price"), "sale_price", conn)
    vat = data.get("sale_vat_cents")
    if vat is None or vat < 0:
        raise Invalid(
            t("Enter the VAT on the sale."),
            {"sale_vat_cents": t("Enter the VAT amount (0 if none).")},
        )
    if vat >= cents:
        raise Invalid(
            t("Check the VAT."), {"sale_vat_cents": t("The VAT must be less than the sale price.")}
        )
    sold_on = _need_date(data.get("sold_on"), "sold_on", "Enter the sale date.")
    if sale["reserved_on"] and sold_on < sale["reserved_on"]:
        raise Invalid(
            t("Check the sale date."),
            {"sold_on": t("The sale date can't be before the reservation date.")},
        )
    values = {
        "status": "sold",
        "sale_price_cents": cents,
        "sale_price_currency": currency,
        "sale_price_rate": rate,
        "sale_vat_cents": vat,
        "sold_on": sold_on,
        **stamp.changed(),
    }
    if data.get("customer_id"):
        values["customer_id"] = _customer(conn, data["customer_id"])
    if data.get("notes") is not None:
        values["notes"] = data["notes"] or None
    conn.execute(db.sales.update().where(db.sales.c.id == sale["id"]).values(**values))
    check_move(car_facts(conn, car), "sold")
    set_stage(conn, car, "sold", stamp, "move", data.get("note"))
    return get_car(conn, car_id, stamp.now)


def deliver(conn: Connection, car_id: int, data: dict, stamp: Stamp) -> dict:
    car = lock_row(conn, db.cars, car_id, "Car")
    sale = open_sale(conn, car_id)
    if car["stage"] != "sold" or not sale:
        raise RuleError(t("Only a sold car can be delivered."), "not_sold")
    delivered_on = _need_date(data.get("delivered_on"), "delivered_on", "Enter the delivery date.")
    if sale["sold_on"] and delivered_on < sale["sold_on"]:
        raise Invalid(
            t("Check the delivery date."),
            {"delivered_on": t("The delivery date can't be before the sale date.")},
        )
    conn.execute(
        db.sales.update()
        .where(db.sales.c.id == sale["id"])
        .values(delivered_on=delivered_on, **stamp.changed())
    )
    check_move(car_facts(conn, car), "delivered")
    set_stage(conn, car, "delivered", stamp, "move", data.get("note"))
    return get_car(conn, car_id, stamp.now)


def _check_sale(s: dict) -> None:
    """The rules an edited sale must still meet, the same ones reserving, selling and delivering check."""
    errors: dict[str, str] = {}
    price, vat = s.get("sale_price_cents"), s.get("sale_vat_cents")
    if price is not None and vat is not None and vat >= price:
        errors["sale_vat_cents"] = t("The VAT must be less than the sale price.")
    reserved, sold, delivered = s.get("reserved_on"), s.get("sold_on"), s.get("delivered_on")
    if reserved and sold and sold < reserved:
        errors["sold_on"] = t("The sale date can't be before the reservation date.")
    if sold and delivered and delivered < sold:
        errors["delivered_on"] = t("The delivery date can't be before the sale date.")
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)


def update_sale(conn: Connection, sale_id: int, data: dict, stamp: Stamp) -> dict:
    sale = lock_row(conn, db.sales, sale_id, "Sale")
    values: dict = {}
    if "notes" in data:
        values["notes"] = data["notes"] or None
    if "customer_id" in data:
        values["customer_id"] = _customer(conn, data["customer_id"])
    if "deposit" in data:
        c, cur, r = money_in(data["deposit"], "deposit", conn, allow_zero=True)
        values.update(deposit_cents=c, deposit_currency=cur, deposit_rate=r)
    if "reserved_on" in data:
        values["reserved_on"] = _need_date(
            data["reserved_on"], "reserved_on", "Enter the reservation date."
        )
    if sale["status"] == "sold" or sale["sale_price_cents"] is not None:
        if "sale_price" in data:
            c, cur, r = money_in(data["sale_price"], "sale_price", conn)
            values.update(sale_price_cents=c, sale_price_currency=cur, sale_price_rate=r)
        if "sale_vat_cents" in data:
            vat = data["sale_vat_cents"]
            if vat is None or vat < 0:
                raise Invalid(
                    t("Enter the VAT on the sale."),
                    {"sale_vat_cents": t("Enter the VAT amount (0 if none).")},
                )
            values["sale_vat_cents"] = vat
        if "sold_on" in data:
            values["sold_on"] = _need_date(data["sold_on"], "sold_on", "Enter the sale date.")
    if "delivered_on" in data and sale["delivered_on"] is not None:
        values["delivered_on"] = _need_date(
            data["delivered_on"], "delivered_on", "Enter the delivery date."
        )
    _check_sale(sale | values)
    if values:
        conn.execute(
            db.sales.update().where(db.sales.c.id == sale_id).values(**values, **stamp.changed())
        )
    saved = conn.execute(_sale_query().where(db.sales.c.id == sale_id)).mappings().one()
    return sale_out(saved, people_by_id(conn))
