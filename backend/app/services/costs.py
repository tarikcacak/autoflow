"""Cost lines and a car's financials (landed cost, net sale, profit, margin)."""

from datetime import date

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import t
from app.money import eur, margin_percent, money, to_eur_cents
from app.services.common import get_row, lock_row, money_in, net_sale_eur, open_sale
from app.services.users import People, authorship, people_by_id
from app.stages import STAGE_KEYS, RuleError
from app.stamp import Stamp

CATEGORIES = ("purchase", "transport", "customs_duty", "vat", "repair", "other")


def cost_out(c: dict, people: People) -> dict:
    counts = not (c["category"] == "vat" and c["vat_reclaimable"])
    return {
        "id": c["id"],
        "car_id": c["car_id"],
        "category": c["category"],
        "description": c["description"],
        "amount": money(c["amount_cents"], c["currency"]),
        "rate_to_eur": c["rate_to_eur"],
        "eur": eur(to_eur_cents(c["amount_cents"], c["currency"], c["rate_to_eur"])),
        "vat_reclaimable": c["vat_reclaimable"],
        "incurred_on": c["incurred_on"].isoformat() if c["incurred_on"] else None,
        "counts_in_landed_cost": counts,
        **authorship(c, people),
    }


def _saved_cost(conn: Connection, cost_id: int) -> dict:
    return cost_out(get_row(conn, db.costs, cost_id, "Cost"), people_by_id(conn))


def list_costs(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    rows = conn.execute(
        select(db.costs)
        .where(db.costs.c.car_id == car_id)
        .order_by(db.costs.c.incurred_on.nulls_first(), db.costs.c.id)
    ).mappings()
    people = people_by_id(conn)
    return [cost_out(dict(r), people) for r in rows]


def _validate(conn: Connection, data: dict, existing: dict | None) -> dict:
    values: dict = {}
    errors: dict[str, str] = {}
    category = data.get("category", existing["category"] if existing else None)
    if category not in CATEGORIES:
        errors["category"] = t("Pick a category.")
    if "description" in data:
        values["description"] = (data["description"] or "").strip() or None
    if "amount" in data or existing is None:
        try:
            cents, currency, rate = money_in(data.get("amount"), "amount", conn)
            values.update(amount_cents=cents, currency=currency, rate_to_eur=rate)
        except Invalid as e:
            errors.update(e.fields)
    vat_flag = data.get("vat_reclaimable", existing["vat_reclaimable"] if existing else None)
    if category == "vat":
        if vat_flag is None:
            errors["vat_reclaimable"] = t("Say whether this VAT can be reclaimed.")
        values["vat_reclaimable"] = vat_flag
    else:
        values["vat_reclaimable"] = None
    if "incurred_on" in data:
        values["incurred_on"] = data["incurred_on"]
    values["category"] = category
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def _guard_purchase(conn: Connection, cost: dict, removing: bool) -> None:
    """A car past Purchased must keep at least one purchase cost."""
    if cost["category"] != "purchase" or not removing:
        return
    car = lock_row(conn, db.cars, cost["car_id"], "Car")
    if STAGE_KEYS.index(car["stage"]) < STAGE_KEYS.index("paid"):
        return
    others = conn.execute(
        select(db.costs.c.id).where(
            db.costs.c.car_id == cost["car_id"],
            db.costs.c.category == "purchase",
            db.costs.c.id != cost["id"],
        )
    ).first()
    if not others:
        raise RuleError(
            t("This car is past Purchased, so it needs a purchase cost. Add another one first."),
            "purchase_required",
        )


def add_cost(conn: Connection, car_id: int, data: dict, stamp: Stamp) -> dict:
    get_row(conn, db.cars, car_id, "Car")
    values = _validate(conn, data, None)
    if values.get("incurred_on") is None:
        values["incurred_on"] = stamp.now.date()
    return _saved_cost(
        conn, db.insert_row(conn, db.costs, car_id=car_id, **values, **stamp.added())
    )


def update_cost(conn: Connection, cost_id: int, data: dict, stamp: Stamp) -> dict:
    cost = get_row(conn, db.costs, cost_id, "Cost")
    values = _validate(conn, data, cost)
    if values["category"] != "purchase":
        _guard_purchase(conn, cost, removing=True)
    if data:
        conn.execute(
            db.costs.update().where(db.costs.c.id == cost_id).values(**values, **stamp.changed())
        )
    return _saved_cost(conn, cost_id)


def delete_cost(conn: Connection, cost_id: int) -> None:
    cost = get_row(conn, db.costs, cost_id, "Cost")
    _guard_purchase(conn, cost, removing=True)
    conn.execute(db.costs.delete().where(db.costs.c.id == cost_id))


def financials(conn: Connection, car_id: int) -> dict:
    car = get_row(conn, db.cars, car_id, "Car")
    by_category = {c: 0 for c in CATEGORIES}
    reclaimable_vat = 0
    landed = 0
    for c in conn.execute(select(db.costs).where(db.costs.c.car_id == car_id)).mappings():
        e = to_eur_cents(c["amount_cents"], c["currency"], c["rate_to_eur"])
        if c["category"] == "vat" and c["vat_reclaimable"]:
            reclaimable_vat += e
            continue
        by_category[c["category"]] += e
        landed += e
    out = {
        "landed_cost": eur(landed),
        "by_category": {k: eur(v) for k, v in by_category.items()},
        "reclaimable_vat": eur(reclaimable_vat),
        "sale_price": None,
        "sale_vat": None,
        "net_sale": None,
        "profit": None,
        "margin": None,
    }
    sale = open_sale(conn, car_id)
    if sale and car["stage"] in ("sold", "delivered") and sale["sale_price_cents"] is not None:
        net = net_sale_eur(sale)
        profit = net - landed
        out.update(
            sale_price=money(sale["sale_price_cents"], sale["sale_price_currency"]),
            sale_vat=money(sale["sale_vat_cents"], sale["sale_price_currency"]),
            net_sale=eur(net),
            profit=eur(profit),
            margin=margin_percent(profit, net),
        )
    return out


def parse_date(value, field: str) -> date | None:
    if value in (None, ""):
        return None
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise Invalid(t("Check the date."), {field: t("Enter a date like 2026-12-21.")}) from None
