import re
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import Select, select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid, NotFound
from app.i18n import stage_label
from app.matching import contains
from app.money import eur, money
from app.schemas import LONG_TEXT_LENGTH, MAX_WHOLE_NUMBER, WholeNumber
from app.services.cars import get_car, list_cars
from app.services.common import net_sale_eur_or_none, page
from app.services.costs import financials, list_costs
from app.services.dashboard import dashboard
from app.services.people import LEAD_STATUSES, SUPPLIER_KINDS, list_leads
from app.services.pipeline import timeline
from app.services.sales import list_sales
from app.services.shipments import list_shipments
from app.stages import SHIPMENT_STAGES, STAGE_KEYS

PAGE_SIZE = 20
SHORT_PAGE_SIZE = 10
EVERY_LEAD_OF_A_CAR = 500
NEWEST_CARS = 20
CENTS = 100
CONTROL_CHARACTERS = re.compile(r"[\x00-\x1f\x7f]")
DEFAULT_ORDER = "asc"

CAR_NAME_FIELDS = ("make", "model", "year")
CAR_FIELDS = (
    "vin",
    *CAR_NAME_FIELDS,
    "mileage_km",
    "fuel",
    "color",
    "location",
    "status",
    "days_in_stage",
    "stage_limit",
    "stuck",
)
STUCK_CAR_FIELDS = (*CAR_NAME_FIELDS, "vin_tail", "location", "days", "limit")
SHIPMENT_FIELDS = (
    "reference",
    "mode",
    "carrier",
    "tracking_number",
    "origin",
    "destination",
    "departed_on",
    "expected_arrival_on",
    "arrived_on",
    "car_count",
)
COST_FIELDS = (
    "category",
    "rate_to_eur",
    "incurred_on",
    "vat_reclaimable",
    "counts_in_landed_cost",
)
FINANCIAL_AMOUNTS = (
    "landed_cost",
    "reclaimable_vat",
    "sale_price",
    "sale_vat",
    "net_sale",
    "profit",
)
SALE_FIELDS = (
    "status",
    "deposit_outcome",
    "reserved_on",
    "sold_on",
    "delivered_on",
    "cancelled_on",
)
SALE_AMOUNTS = ("deposit", "sale_price", "sale_vat", "net_sale")
LEAD_FIELDS = ("status", "follow_up_on", "due", "overdue")
DASHBOARD_FIELDS = (
    "today",
    "total_cars",
    "money_tied_up_cars",
    "sold_this_month",
    "average_margin",
    "sold_per_month",
    "stuck_total",
)
PHASE_FIELDS = ("label", "count", "stuck")

type Results = dict[str, Any]


def _one_of(choices: Iterable[str]) -> Any:
    return Field(pattern=f"^({'|'.join(choices)})$")


def _without_control_characters(text: str) -> str:
    if CONTROL_CHARACTERS.search(text):
        raise ValueError("Control characters are not allowed.")
    return text


Text = Annotated[
    str, Field(max_length=LONG_TEXT_LENGTH), AfterValidator(_without_control_characters)
]
RecordId = Annotated[int, Field(ge=1, le=MAX_WHOLE_NUMBER)]
Stage = Annotated[str, _one_of(STAGE_KEYS)]
ShipmentStage = Annotated[str, _one_of(SHIPMENT_STAGES)]
LeadStatus = Annotated[str, _one_of(LEAD_STATUSES)]
SupplierKind = Annotated[str, _one_of(SUPPLIER_KINDS)]
CarStatus = Literal["active", "dropped", "all"]
CarOrder = Literal["days_in_stage", "landed_cost", "year", "make"]


class Arguments(BaseModel):
    model_config = ConfigDict(extra="forbid")


class PagedArguments(Arguments):
    page: RecordId = 1


class FindCars(PagedArguments):
    text: Text | None = None
    stages: list[Stage] | None = None
    status: CarStatus = "active"
    stuck: bool = False
    location: Text | None = None
    year_from: WholeNumber | None = None
    year_to: WholeNumber | None = None
    sort_by: CarOrder | None = None
    order: Literal["asc", "desc"] = DEFAULT_ORDER


class GetCar(Arguments):
    car_id: RecordId


class FindShipments(PagedArguments):
    text: Text | None = None
    stage: ShipmentStage | None = None


class FindCustomers(PagedArguments):
    name: Text | None = None


class FindSuppliers(PagedArguments):
    name: Text | None = None
    kind: SupplierKind | None = None
    country: Text | None = None


class FindLeads(PagedArguments):
    customer_id: RecordId | None = None
    car_id: RecordId | None = None
    status: LeadStatus | None = None
    overdue: bool = False


class GetDashboard(Arguments):
    pass


def _picked(record: Mapping, names: Iterable[str]) -> Results:
    return {name: record[name] for name in names}


def _amount(value: Mapping | None) -> str | None:
    if value is None:
        return None
    return f"{Decimal(value['cents']) / CENTS:.2f} {value['currency']}"


def _amounts(record: Mapping, names: Iterable[str]) -> Results:
    return {name: _amount(record[name]) for name in names}


def _iso(value: Any) -> str | None:
    return value.isoformat() if value else None


def _paged(group: str, found: dict, page_no: int, shown: list[Results]) -> Results:
    return {"total": found["total"], "page": page_no, group: shown}


def _car(car: dict) -> Results:
    shipment = car["shipment"]
    return {
        "car_id": car["id"],
        **_picked(car, CAR_FIELDS),
        "stage": car["stage_label"],
        "days_over_limit": car["over"],
        "supplier": car["supplier_name"],
        "asking_price": _amount(car["asking_price"]),
        "landed_cost": _amount(car["landed_cost"]),
        "open_shipment": shipment["reference"] if shipment else None,
    }


def _event(event: dict) -> Results:
    shipment = event["shipment"]
    return {
        **_picked(event, ("at", "kind")),
        "from_stage": event["from_label"],
        "to_stage": event["to_label"],
        "shipment": shipment["reference"] if shipment else None,
    }


def _cost(cost: dict) -> Results:
    return {
        **_picked(cost, COST_FIELDS),
        "amount": _amount(cost["amount"]),
        "amount_in_eur": _amount(cost["eur"]),
    }


def _money_summary(summary: dict) -> Results:
    return {
        **_amounts(summary, FINANCIAL_AMOUNTS),
        "margin_percent": summary["margin"],
        "cost_by_category": {
            category: _amount(total) for category, total in summary["by_category"].items()
        },
    }


def _sale(sale: dict) -> Results:
    customer = sale["customer"]
    return {
        "customer": customer["name"] if customer else None,
        **_picked(sale, SALE_FIELDS),
        **_amounts(sale, SALE_AMOUNTS),
    }


def _lead(lead: dict) -> Results:
    car = lead["car"]
    return {
        "customer_id": lead["customer"]["id"],
        "customer": lead["customer"]["name"],
        "car_id": car["id"] if car else None,
        "car": car["label"] if car else None,
        **_picked(lead, LEAD_FIELDS),
    }


def _find_cars(conn: Connection, now: datetime, asked: FindCars) -> Results:
    found = list_cars(
        conn,
        now,
        q=asked.text,
        stage=list(asked.stages or []),
        year_from=asked.year_from,
        year_to=asked.year_to,
        location=asked.location,
        status=asked.status,
        stuck=asked.stuck,
        sort=asked.sort_by,
        order=asked.order if asked.sort_by else DEFAULT_ORDER,
        page_no=asked.page,
        page_size=PAGE_SIZE,
    )
    return _paged("cars", found, asked.page, [_car(car) for car in found["items"]])


def _get_car(conn: Connection, now: datetime, asked: GetCar) -> Results:
    car = get_car(conn, asked.car_id, now)
    leads = list_leads(conn, now, car_id=asked.car_id, page_size=EVERY_LEAD_OF_A_CAR)
    return {
        **_car(car),
        "shipments": [shipment["reference"] for shipment in car["shipments"]],
        "stage_history": [_event(event) for event in timeline(conn, asked.car_id)],
        "costs": [_cost(cost) for cost in list_costs(conn, asked.car_id)],
        "money": _money_summary(financials(conn, asked.car_id)),
        "reservations_and_sales": [_sale(sale) for sale in list_sales(conn, asked.car_id)],
        "leads": [_lead(lead) for lead in leads["items"]],
    }


def _named_cars() -> list:
    car = db.cars.c
    return [car.id.label("car_id"), car.make, car.model, car.year, car.vin, car.stage, car.status]


def _named_car(row: Mapping) -> Results:
    return {
        **_picked(row, ("car_id", *CAR_NAME_FIELDS, "vin", "status")),
        "stage": stage_label(row["stage"]),
    }


def _grouped(
    conn: Connection, query: Select, group: str, show: Callable[[Mapping], Results]
) -> dict[int, list[Results]]:
    groups: dict[int, list[Results]] = defaultdict(list)
    for row in conn.execute(query).mappings():
        groups[row[group]].append(show(row))
    return groups


def _cars_by_shipment(conn: Connection, shipment_ids: list[int]) -> dict[int, list[Results]]:
    link = db.shipment_cars.c
    query = (
        select(link.shipment_id, *_named_cars())
        .join(db.cars, db.cars.c.id == link.car_id)
        .where(link.shipment_id.in_(shipment_ids))
        .order_by(db.cars.c.make, db.cars.c.model)
    )
    return _grouped(conn, query, "shipment_id", _named_car)


def _find_shipments(conn: Connection, now: datetime, asked: FindShipments) -> Results:
    found = list_shipments(
        conn, q=asked.text, stage=asked.stage, page_no=asked.page, page_size=SHORT_PAGE_SIZE
    )
    cars = _cars_by_shipment(conn, [shipment["id"] for shipment in found["items"]])
    shown = [
        {
            **_picked(shipment, SHIPMENT_FIELDS),
            "stage": shipment["stage_label"],
            "cars": cars[shipment["id"]],
        }
        for shipment in found["items"]
    ]
    return _paged("shipments", found, asked.page, shown)


def _found_people(conn: Connection, query: Select, page_no: int) -> dict:
    rows = [dict(row) for row in conn.execute(query).mappings()]
    return page(rows, page_no, SHORT_PAGE_SIZE)


def _deal(row: Mapping) -> Results:
    net = net_sale_eur_or_none(dict(row))
    return {
        **_named_car(row),
        "deal_status": row["deal_status"],
        "reserved_on": _iso(row["reserved_on"]),
        "sold_on": _iso(row["sold_on"]),
        "sale_price": _amount(money(row["sale_price_cents"], row["sale_price_currency"])),
        "net_sale": _amount(eur(net)) if net is not None else None,
    }


def _deals_by_customer(conn: Connection, customer_ids: list[int]) -> dict[int, list[Results]]:
    sale = db.sales.c
    query = (
        select(
            sale.customer_id,
            sale.status.label("deal_status"),
            sale.reserved_on,
            sale.sold_on,
            sale.sale_price_cents,
            sale.sale_price_currency,
            sale.sale_price_rate,
            sale.sale_vat_cents,
            *_named_cars(),
        )
        .join(db.cars, db.cars.c.id == sale.car_id)
        .where(sale.customer_id.in_(customer_ids))
        .order_by(sale.id.desc())
    )
    return _grouped(conn, query, "customer_id", _deal)


def _find_customers(conn: Connection, now: datetime, asked: FindCustomers) -> Results:
    customer = db.customers.c
    query = select(customer.id, customer.name).order_by(customer.name, customer.id)
    if asked.name:
        query = query.where(contains(asked.name, customer.name))
    found = _found_people(conn, query, asked.page)
    deals = _deals_by_customer(conn, [person["id"] for person in found["items"]])
    shown = [
        {
            "customer_id": person["id"],
            "name": person["name"],
            "reservations_and_purchases": deals[person["id"]],
        }
        for person in found["items"]
    ]
    return _paged("customers", found, asked.page, shown)


def _cars_by_supplier(conn: Connection, supplier_ids: list[int]) -> dict[int, list[Results]]:
    query = (
        select(db.cars.c.supplier_id, *_named_cars())
        .where(db.cars.c.supplier_id.in_(supplier_ids))
        .order_by(db.cars.c.id.desc())
    )
    return _grouped(conn, query, "supplier_id", _named_car)


def _supplier_query(asked: FindSuppliers) -> Select:
    supplier = db.suppliers.c
    query = select(supplier.id, supplier.name, supplier.kind, supplier.country)
    if asked.name:
        query = query.where(contains(asked.name, supplier.name))
    if asked.kind:
        query = query.where(supplier.kind == asked.kind)
    if asked.country:
        query = query.where(contains(asked.country, supplier.country))
    return query.order_by(supplier.name, supplier.id)


def _find_suppliers(conn: Connection, now: datetime, asked: FindSuppliers) -> Results:
    found = _found_people(conn, _supplier_query(asked), asked.page)
    cars = _cars_by_supplier(conn, [supplier["id"] for supplier in found["items"]])
    shown = [
        {
            **_picked(supplier, ("name", "kind", "country")),
            "car_count": len(cars[supplier["id"]]),
            "newest_cars": cars[supplier["id"]][:NEWEST_CARS],
        }
        for supplier in found["items"]
    ]
    return _paged("suppliers", found, asked.page, shown)


def _find_leads(conn: Connection, now: datetime, asked: FindLeads) -> Results:
    found = list_leads(
        conn,
        now,
        status=asked.status,
        overdue=asked.overdue,
        customer_id=asked.customer_id,
        car_id=asked.car_id,
        page_no=asked.page,
        page_size=PAGE_SIZE,
    )
    return _paged("leads", found, asked.page, [_lead(lead) for lead in found["items"]])


def _stuck_car(card: dict) -> Results:
    return {
        "car_id": card["id"],
        **_picked(card, STUCK_CAR_FIELDS),
        "stage": card["stage_label"],
        "days_over_limit": card["over"],
    }


def _get_dashboard(conn: Connection, now: datetime, asked: GetDashboard) -> Results:
    shown = dashboard(conn, now)
    return {
        **_picked(shown, DASHBOARD_FIELDS),
        **_amounts(shown, ("money_tied_up", "profit_this_month")),
        "phases": [_picked(phase, PHASE_FIELDS) for phase in shown["phases"]],
        "stages": [_picked(stage, (*PHASE_FIELDS, "limit")) for stage in shown["stages"]],
        "most_overdue_stuck_cars": [_stuck_car(card) for card in shown["stuck"]],
        "follow_ups_due": [_lead(lead) for lead in shown["follow_ups"]],
    }


@dataclass(frozen=True)
class Lookup:
    description: str
    arguments: type[Arguments]
    run: Callable[[Connection, datetime, Any], Results]


LOOKUPS: dict[str, Lookup] = {
    "find_cars": Lookup(
        "Finds cars, newest first unless sort_by is given. order only applies together with "
        "sort_by. text matches the VIN or part of it, the make, the model, or make and model "
        "together, but not the year. status is active unless given: active cars are all that were not dropped, sold and delivered ones too. "
        "Use all to look for one particular car.",
        FindCars,
        _find_cars,
    ),
    "get_car": Lookup(
        "Everything about one car: its details, stage history, costs, landed cost, profit, "
        "margin, reservations, sales and leads. car_id comes from another lookup.",
        GetCar,
        _get_car,
    ),
    "find_shipments": Lookup(
        "Finds shipments and the cars in them, newest first. text matches the reference, the "
        "carrier or the tracking number.",
        FindShipments,
        _find_shipments,
    ),
    "find_customers": Lookup(
        "Finds customers by name, with the cars each one reserved or bought.",
        FindCustomers,
        _find_customers,
    ),
    "find_suppliers": Lookup(
        "Finds suppliers by name, kind or country, with how many cars came from each and the "
        "newest of them.",
        FindSuppliers,
        _find_suppliers,
    ),
    "find_leads": Lookup(
        "Finds leads, meaning which customer is interested in which car and when to follow up, "
        "earliest follow-up first. customer_id and car_id come from another lookup.",
        FindLeads,
        _find_leads,
    ),
    "get_dashboard": Lookup(
        "The dashboard: how many cars are in each phase and stage, stuck cars, money tied up, "
        "profit this month, cars sold per month and follow-ups due.",
        GetDashboard,
        _get_dashboard,
    ),
}


def tools() -> list[dict]:
    return [
        {
            "type": "function",
            "function": {
                "name": name,
                "description": lookup.description,
                "parameters": lookup.arguments.model_json_schema(),
            },
        }
        for name, lookup in LOOKUPS.items()
    ]


def _problems(error: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(part) for part in problem['loc']) or 'arguments'}: {problem['msg']}"
        for problem in error.errors()
    )


def run_lookup(conn: Connection, now: datetime, name: str, arguments: str) -> Results:
    lookup = LOOKUPS.get(name)
    if lookup is None:
        return {"error": f"There is no lookup named {name}."}
    try:
        asked = lookup.arguments.model_validate_json(arguments or "{}")
        return lookup.run(conn, now, asked)
    except ValidationError as error:
        return {"error": _problems(error)}
    except (Invalid, NotFound) as error:
        return {"error": error.message}
