"""Suppliers, customers and leads."""

from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, Select, select

from app import db
from app.errors import Invalid
from app.i18n import stage_label, t
from app.matching import CUSTOMER_TEXTS, LEAD_TEXTS, SUPPLIER_TEXTS, contains
from app.money import eur, money
from app.services.common import get_row, net_sale_eur_or_none, page, sort_items
from app.services.users import People, authorship, people_by_id
from app.stages import RuleError
from app.stamp import Stamp

SUPPLIER_KINDS = ("auction", "dealer", "private")
SUPPLIER_FIELDS = ("name", "kind", "country", "contact_name", "phone", "email", "notes")
CUSTOMER_FIELDS = ("name", "phone", "email", "city", "notes")
LEAD_STATUSES = ("new", "contacted", "viewing", "negotiating", "won", "lost")
LEAD_FIELDS = ("customer_id", "car_id", "status", "follow_up_on", "notes")
DEFAULT_LEAD_SORT = "follow_up_on"
LEAD_SORTABLE = {DEFAULT_LEAD_SORT, "status", "id"}


def _clean(data: dict, fields) -> dict:
    out = {}
    for k in fields:
        if k in data:
            v = data[k]
            out[k] = (v.strip() or None) if isinstance(v, str) else v
    return out


def _row_out(r: dict, fields, people: People) -> dict:
    out = {"id": r["id"], "is_sample": r["is_sample"], **authorship(r, people)}
    for k in fields:
        v = r[k]
        out[k] = v.isoformat() if hasattr(v, "isoformat") else v
    return out


def _search_list(
    conn,
    table,
    fields,
    searched: Sequence[ColumnElement[str]],
    q,
    sort,
    order,
    page_no,
    page_size,
    extra_where: Sequence[ColumnElement[bool]] = (),
):
    where = list(extra_where)
    if q:
        where.append(contains(q, *searched))
    people = people_by_id(conn)
    query = select(table).where(*where).order_by(table.c.id)
    items = [_row_out(dict(r), fields, people) for r in conn.execute(query).mappings()]
    items = sort_items(items, sort or "name", order, set(fields) | {"id"}, "name")
    return page(items, page_no, page_size)


# Suppliers


def _supplier_values(data: dict, creating: bool) -> dict:
    values = _clean(data, SUPPLIER_FIELDS)
    errors = {}
    if (creating or "name" in values) and not values.get("name"):
        errors["name"] = t("Enter a name.")
    if (creating or "kind" in values) and values.get("kind") not in SUPPLIER_KINDS:
        errors["kind"] = t("Pick auction, dealer or private.")
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def list_suppliers(conn, q=None, sort=None, order="asc", page_no=1, page_size=25):
    out = _search_list(
        conn, db.suppliers, SUPPLIER_FIELDS, SUPPLIER_TEXTS, q, sort, order, page_no, page_size
    )
    counts = {}
    for (sid,) in conn.execute(select(db.cars.c.supplier_id)):
        counts[sid] = counts.get(sid, 0) + 1
    for i in out["items"]:
        i["car_count"] = counts.get(i["id"], 0)
    return out


def get_supplier(conn, supplier_id):
    supplier = get_row(conn, db.suppliers, supplier_id, "Supplier")
    s = _row_out(supplier, SUPPLIER_FIELDS, people_by_id(conn))
    s["cars"] = [
        {**dict(r), "stage_label": stage_label(r["stage"])}
        for r in conn.execute(
            select(
                db.cars.c.id,
                db.cars.c.vin,
                db.cars.c.make,
                db.cars.c.model,
                db.cars.c.year,
                db.cars.c.stage,
                db.cars.c.status,
            )
            .where(db.cars.c.supplier_id == supplier_id)
            .order_by(db.cars.c.id.desc())
        ).mappings()
    ]
    return s


def create_supplier(conn, data, stamp: Stamp):
    sid = db.insert_row(conn, db.suppliers, **_supplier_values(data, True), **stamp.added())
    return get_supplier(conn, sid)


def update_supplier(conn, supplier_id, data, stamp: Stamp):
    get_row(conn, db.suppliers, supplier_id, "Supplier")
    values = _supplier_values(data, False)
    if values:
        conn.execute(
            db.suppliers.update()
            .where(db.suppliers.c.id == supplier_id)
            .values(**values, **stamp.changed())
        )
    return get_supplier(conn, supplier_id)


def delete_supplier(conn, supplier_id):
    s = get_row(conn, db.suppliers, supplier_id, "Supplier")
    if conn.execute(select(db.cars.c.id).where(db.cars.c.supplier_id == supplier_id)).first():
        raise RuleError(
            t("{name} has cars. A supplier with cars can't be deleted.", name=s["name"]), "in_use"
        )
    conn.execute(db.suppliers.delete().where(db.suppliers.c.id == supplier_id))


# Customers


def _customer_values(data: dict, creating: bool) -> dict:
    values = _clean(data, CUSTOMER_FIELDS)
    if (creating or "name" in values) and not values.get("name"):
        raise Invalid(t("Check the highlighted fields."), {"name": t("Enter a name.")})
    return values


def list_customers(conn, q=None, sort=None, order="asc", page_no=1, page_size=25):
    return _search_list(
        conn, db.customers, CUSTOMER_FIELDS, CUSTOMER_TEXTS, q, sort, order, page_no, page_size
    )


def get_customer(conn, customer_id, now: datetime):
    customer = get_row(conn, db.customers, customer_id, "Customer")
    people = people_by_id(conn)
    c = _row_out(customer, CUSTOMER_FIELDS, people)
    c["leads"] = _sorted_leads(
        _leads_out(conn, _lead_query().where(db.leads.c.customer_id == customer_id), now, people)
    )
    purchases = []
    for r in conn.execute(
        select(
            db.sales,
            db.cars.c.make,
            db.cars.c.model,
            db.cars.c.year,
            db.cars.c.vin,
            db.cars.c.stage,
        )
        .join(db.cars, db.cars.c.id == db.sales.c.car_id)
        .where(db.sales.c.customer_id == customer_id)
        .order_by(db.sales.c.id.desc())
    ).mappings():
        net = net_sale_eur_or_none(dict(r))
        purchases.append(
            {
                "sale_id": r["id"],
                "car_id": r["car_id"],
                "car": f"{r['make']} {r['model']} {r['year'] or ''}".strip(),
                "vin": r["vin"],
                "status": r["status"],
                "stage": r["stage"],
                "stage_label": stage_label(r["stage"]),
                "reserved_on": r["reserved_on"].isoformat() if r["reserved_on"] else None,
                "sold_on": r["sold_on"].isoformat() if r["sold_on"] else None,
                "sale_price": money(r["sale_price_cents"], r["sale_price_currency"]),
                "net_sale": eur(net) if net is not None else None,
                **authorship(r, people),
            }
        )
    c["purchases"] = purchases
    return c


def create_customer(conn, data, stamp: Stamp):
    cid = db.insert_row(conn, db.customers, **_customer_values(data, True), **stamp.added())
    return get_customer(conn, cid, stamp.now)


def update_customer(conn, customer_id, data, stamp: Stamp):
    get_row(conn, db.customers, customer_id, "Customer")
    values = _customer_values(data, False)
    if values:
        conn.execute(
            db.customers.update()
            .where(db.customers.c.id == customer_id)
            .values(**values, **stamp.changed())
        )
    return get_customer(conn, customer_id, stamp.now)


def delete_customer(conn, customer_id):
    c = get_row(conn, db.customers, customer_id, "Customer")
    used = (
        conn.execute(select(db.leads.c.id).where(db.leads.c.customer_id == customer_id)).first()
        or conn.execute(select(db.sales.c.id).where(db.sales.c.customer_id == customer_id)).first()
    )
    if used:
        raise RuleError(
            t(
                "{name} has leads or purchases. A customer with records can't be deleted.",
                name=c["name"],
            ),
            "in_use",
        )
    conn.execute(db.customers.delete().where(db.customers.c.id == customer_id))


# Leads


def lead_out(r: dict, now: datetime, people: People) -> dict:
    fu = r["follow_up_on"]
    open_ = r["status"] not in ("won", "lost")
    return {
        "id": r["id"],
        "customer": {"id": r["customer_id"], "name": r["customer_name"]},
        "car": {"id": r["car_id"], "label": f"{r['make']} {r['model']} {r['year'] or ''}".strip()}
        if r["car_id"]
        else None,
        "status": r["status"],
        "follow_up_on": fu.isoformat() if fu else None,
        "due": bool(open_ and fu and fu <= now.date()),
        "overdue": bool(open_ and fu and fu < now.date()),
        "notes": r["notes"],
        "is_sample": r["is_sample"],
        **authorship(r, people),
    }


def _lead_query():
    return (
        select(
            db.leads,
            db.customers.c.name.label("customer_name"),
            db.cars.c.make,
            db.cars.c.model,
            db.cars.c.year,
        )
        .join(db.customers, db.customers.c.id == db.leads.c.customer_id)
        .outerjoin(db.cars, db.cars.c.id == db.leads.c.car_id)
    )


def _leads_out(conn, query: Select, now: datetime, people: People) -> list[dict]:
    rows = conn.execute(query.order_by(db.leads.c.id)).mappings()
    return [lead_out(dict(r), now, people) for r in rows]


def _sorted_leads(items: list[dict], sort: str | None = None, order: str = "asc") -> list[dict]:
    return sort_items(items, sort, order, LEAD_SORTABLE, DEFAULT_LEAD_SORT)


def list_leads(
    conn,
    now: datetime,
    status=None,
    overdue=None,
    due=None,
    customer_id=None,
    car_id=None,
    q=None,
    sort=None,
    order="asc",
    page_no=1,
    page_size=25,
):
    query = _lead_query()
    if status:
        query = query.where(db.leads.c.status == status)
    if customer_id:
        query = query.where(db.leads.c.customer_id == customer_id)
    if car_id:
        query = query.where(db.leads.c.car_id == car_id)
    if q:
        query = query.where(contains(q, *LEAD_TEXTS))
    items = _leads_out(conn, query, now, people_by_id(conn))
    if overdue:
        items = [i for i in items if i["overdue"]]
    if due:
        items = [i for i in items if i["due"]]
    return page(_sorted_leads(items, sort, order), page_no, page_size)


def get_lead(conn, lead_id, now):
    r = conn.execute(_lead_query().where(db.leads.c.id == lead_id)).mappings().first()
    if not r:
        get_row(conn, db.leads, lead_id, "Lead")
    return lead_out(dict(r), now, people_by_id(conn))


def _lead_values(conn, data: dict, creating: bool) -> dict:
    values = _clean(data, LEAD_FIELDS)
    errors = {}
    if creating or "customer_id" in values:
        cid = values.get("customer_id")
        if (
            not cid
            or not conn.execute(select(db.customers.c.id).where(db.customers.c.id == cid)).first()
        ):
            errors["customer_id"] = t("Pick a customer.")
    if (
        values.get("car_id")
        and not conn.execute(select(db.cars.c.id).where(db.cars.c.id == values["car_id"])).first()
    ):
        errors["car_id"] = t("Pick a car from the list.")
    if creating:
        values.setdefault("status", "new")
    if "status" in values and values["status"] not in LEAD_STATUSES:
        errors["status"] = t("Pick a status.")
    if errors:
        raise Invalid(t("Check the highlighted fields."), errors)
    return values


def create_lead(conn, data, stamp: Stamp):
    lid = db.insert_row(conn, db.leads, **_lead_values(conn, data, True), **stamp.added())
    return get_lead(conn, lid, stamp.now)


def update_lead(conn, lead_id, data, stamp: Stamp):
    get_row(conn, db.leads, lead_id, "Lead")
    values = _lead_values(conn, data, False)
    if values:
        conn.execute(
            db.leads.update().where(db.leads.c.id == lead_id).values(**values, **stamp.changed())
        )
    return get_lead(conn, lead_id, stamp.now)


def delete_lead(conn, lead_id):
    get_row(conn, db.leads, lead_id, "Lead")
    conn.execute(db.leads.delete().where(db.leads.c.id == lead_id))
