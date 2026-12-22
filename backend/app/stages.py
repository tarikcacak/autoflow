"""Stages, phases, move rules and the stuck check (spec §2.1–2.4).

These rules live only here and in the services that call them. Pure functions, no database.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime

STAGES: list[tuple[str, str, str]] = [
    ("sourcing", "Sourcing", "buying"),
    ("purchased", "Purchased", "buying"),
    ("paid", "Paid", "buying"),
    ("awaiting_pickup", "Awaiting pickup", "shipping"),
    ("in_transit", "In transit", "shipping"),
    ("arrived", "Arrived", "shipping"),
    ("customs", "Customs clearance", "clearing"),
    ("inspection", "Inspection / homologation", "clearing"),
    ("reconditioning", "Reconditioning", "preparing"),
    ("listed", "Listed for sale", "selling"),
    ("reserved", "Reserved", "selling"),
    ("sold", "Sold", "selling"),
    ("delivered", "Delivered", "selling"),
]
STAGE_KEYS = [s[0] for s in STAGES]
STAGE_LABEL = {k: label for k, label, _ in STAGES}
STAGE_PHASE = {k: phase for k, _, phase in STAGES}
PHASES = [
    ("buying", "Buying"),
    ("shipping", "Shipping"),
    ("clearing", "Clearing"),
    ("preparing", "Preparing"),
    ("selling", "Selling"),
]
SHIPMENT_STAGES = ["awaiting_pickup", "in_transit", "arrived"]

DEFAULT_STAGE_LIMITS: dict[str, int | None] = {
    "sourcing": None,
    "purchased": 7,
    "paid": 7,
    "awaiting_pickup": 14,
    "in_transit": 45,
    "arrived": 7,
    "customs": 14,
    "inspection": 21,
    "reconditioning": 21,
    "listed": 60,
    "reserved": 14,
    "sold": 14,
    "delivered": None,
}

# "Money tied up" covers these stages.
TIED_UP_STAGES = STAGE_KEYS[STAGE_KEYS.index("purchased") : STAGE_KEYS.index("reserved") + 1]
# Stages a car can only enter through a form (reserve, sell, deliver).
FORM_STAGES = {"reserved", "sold", "delivered"}


class RuleError(Exception):
    """A domain rule was broken. The API answers 409."""

    def __init__(self, message: str, code: str = "rule"):
        super().__init__(message)
        self.message = message
        self.code = code


def index(stage: str) -> int:
    if stage not in STAGE_KEYS:
        raise RuleError(f"Unknown stage {stage}.", "unknown_stage")
    return STAGE_KEYS.index(stage)


def next_stage(stage: str) -> str | None:
    i = index(stage)
    return STAGE_KEYS[i + 1] if i + 1 < len(STAGE_KEYS) else None


def prev_stage(stage: str) -> str | None:
    i = index(stage)
    return STAGE_KEYS[i - 1] if i > 0 else None


@dataclass
class CarFacts:
    """What the rules need to know about a car to decide a move."""

    stage: str
    status: str = "active"
    vin: str | None = None
    make: str | None = None
    model: str | None = None
    year: int | None = None
    supplier_id: int | None = None
    has_purchase_cost: bool = False
    # The car's open (not cancelled) sale, if any.
    sale_customer_id: int | None = None
    sale_deposit_cents: int | None = None
    sale_reserved_on: date | None = None
    sale_price_cents: int | None = None
    sale_vat_cents: int | None = None
    sale_sold_on: date | None = None
    sale_delivered_on: date | None = None
    # The open shipment (not arrived) the car belongs to, if any.
    locked_by_shipment: str | None = None


def shipment_lock_message(reference: str) -> str:
    return (
        f"This car is in shipment {reference}. Move the shipment, or remove the car from it first."
    )


def _purchased_problem(f: CarFacts) -> str | None:
    missing = [
        name
        for name, value in (
            ("VIN", f.vin),
            ("make", f.make),
            ("model", f.model),
            ("year", f.year),
            ("supplier", f.supplier_id),
        )
        if not value
    ]
    if missing:
        return f"Add the {', '.join(missing)} before moving to Purchased."
    return None


def _paid_problem(f: CarFacts) -> str | None:
    if not f.has_purchase_cost:
        return "Add a purchase cost before moving to Paid."
    return None


def _reserved_problem(f: CarFacts) -> str | None:
    if not (f.sale_customer_id and f.sale_deposit_cents is not None and f.sale_reserved_on):
        return "Fill in the reservation (customer, deposit and date) to move to Reserved."
    return None


def _sold_problem(f: CarFacts) -> str | None:
    if f.sale_price_cents is None or f.sale_vat_cents is None or not f.sale_sold_on:
        return "Fill in the sale (price, VAT and date) to move to Sold."
    return None


def _delivered_problem(f: CarFacts) -> str | None:
    if not f.sale_delivered_on:
        return "Set the delivery date to move to Delivered."
    return None


ENTRY_CHECKS: dict[str, Callable[[CarFacts], str | None]] = {
    "purchased": _purchased_problem,
    "paid": _paid_problem,
    "reserved": _reserved_problem,
    "sold": _sold_problem,
    "delivered": _delivered_problem,
}


def entry_problem(to_stage: str, f: CarFacts) -> str | None:
    """Why a car can't enter `to_stage` yet, or None when it can."""
    check = ENTRY_CHECKS.get(to_stage)
    return check(f) if check else None


def check_move(f: CarFacts, to_stage: str) -> str:
    """Check an ordinary one-step move. Returns "forward" or "back", or raises RuleError."""
    index(to_stage)
    if f.status == "dropped":
        raise RuleError("This car is dropped. Restore it to Sourcing first.", "dropped")
    if f.locked_by_shipment:
        raise RuleError(shipment_lock_message(f.locked_by_shipment), "shipment_lock")
    if to_stage == f.stage:
        raise RuleError(f"The car is already in {STAGE_LABEL[to_stage]}.", "same_stage")
    if to_stage == next_stage(f.stage):
        problem = entry_problem(to_stage, f)
        if problem:
            raise RuleError(problem, "requirements")
        return "forward"
    if to_stage == prev_stage(f.stage):
        return "back"
    raise RuleError(
        f"A car moves one stage at a time. From {STAGE_LABEL[f.stage]} it can go to "
        + " or ".join(STAGE_LABEL[s] for s in (next_stage(f.stage), prev_stage(f.stage)) if s)
        + ".",
        "skip",
    )


def check_cancel(f: CarFacts) -> None:
    if f.status == "dropped" or f.stage not in ("reserved", "sold"):
        raise RuleError(
            "Only a reserved or sold car can have its deal cancelled.", "not_cancellable"
        )
    if f.locked_by_shipment:
        raise RuleError(shipment_lock_message(f.locked_by_shipment), "shipment_lock")


def check_drop(f: CarFacts) -> None:
    if f.status == "dropped":
        raise RuleError("This car is already dropped.", "dropped")
    if f.stage != "sourcing":
        raise RuleError("Only a car in Sourcing can be dropped.", "not_droppable")


def check_restore(f: CarFacts) -> None:
    if f.status != "dropped":
        raise RuleError("Only a dropped car can be restored.", "not_dropped")


def check_delete(stage: str, status: str, has_records: bool) -> None:
    if stage != "sourcing":
        raise RuleError(
            "Only a car in Sourcing can be deleted. Other cars are kept for their history.",
            "not_deletable",
        )
    if has_records:
        raise RuleError(
            "This car has costs, documents or a sale. It is kept for its history.", "not_deletable"
        )


def allowed_actions(f: CarFacts) -> dict:
    """What the UI may offer for a car. The API checks again when the action is used."""
    locked = bool(f.locked_by_shipment)
    active = f.status == "active"
    nxt = next_stage(f.stage) if active and not locked else None
    prv = prev_stage(f.stage) if active and not locked else None
    return {
        "next": nxt,
        "back": prv,
        "next_needs_form": nxt in FORM_STAGES if nxt else False,
        "back_is_cancel": f.stage == "reserved",
        "cancel": active and not locked and f.stage in ("reserved", "sold"),
        "drop": active and f.stage == "sourcing",
        "restore": f.status == "dropped",
        "locked_by": f.locked_by_shipment,
    }


def check_shipment_move(current: str, to_stage: str, car_stages: list[str], reference: str) -> str:
    """A shipment moves one step among its three stages. Returns "forward" or "back"."""
    if to_stage not in SHIPMENT_STAGES:
        raise RuleError("A shipment can be Awaiting pickup, In transit or Arrived.", "bad_stage")
    ci, ti = SHIPMENT_STAGES.index(current), SHIPMENT_STAGES.index(to_stage)
    if ti == ci:
        raise RuleError(f"Shipment {reference} is already {STAGE_LABEL[to_stage]}.", "same_stage")
    if abs(ti - ci) != 1:
        raise RuleError("A shipment moves one stage at a time.", "skip")
    if current == "arrived" and any(index(s) > index("arrived") for s in car_stages):
        raise RuleError(
            f"Shipment {reference} can't move back: a car has already moved on past Arrived.",
            "shipment_moved_on",
        )
    if any(s != current for s in car_stages):
        raise RuleError(
            f"Every car in shipment {reference} must be in {STAGE_LABEL[current]} to move it.",
            "shipment_mixed",
        )
    return "forward" if ti > ci else "back"


def days_in_stage(entered_at: datetime, now: datetime) -> int:
    return max(0, (now - entered_at).days)


def stuck_info(stage: str, entered_at: datetime, now: datetime, limits: dict) -> dict:
    """Days in stage, the stage's limit, whether it's stuck and how many days over."""
    days = days_in_stage(entered_at, now)
    limit = limits.get(stage)
    stuck = limit is not None and days > limit
    return {"days": days, "limit": limit, "stuck": stuck, "over": days - limit if stuck else 0}
