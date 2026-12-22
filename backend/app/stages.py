"""Stages, phases, move rules and the stuck check (spec §2.1–2.4).

These rules live only here and in the services that call them. Pure functions, no database.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime

from app.i18n import stage_label, t

STAGES: list[tuple[str, str]] = [
    ("sourcing", "buying"),
    ("purchased", "buying"),
    ("paid", "buying"),
    ("awaiting_pickup", "shipping"),
    ("in_transit", "shipping"),
    ("arrived", "shipping"),
    ("customs", "clearing"),
    ("inspection", "clearing"),
    ("reconditioning", "preparing"),
    ("listed", "selling"),
    ("reserved", "selling"),
    ("sold", "selling"),
    ("delivered", "selling"),
]
STAGE_KEYS = [s[0] for s in STAGES]
STAGE_PHASE = dict(STAGES)
PHASES = ["buying", "shipping", "clearing", "preparing", "selling"]
SHIPMENT_NOTE = "Moved with shipment {reference}"
CAR_ADDED_NOTE = "Car added"
RESTORED_NOTE = "Restored to Sourcing"
CANCEL_NOTES: dict[tuple[str, str], str] = {
    ("reserved", "kept"): "Reservation cancelled, deposit kept.",
    ("reserved", "refunded"): "Reservation cancelled, deposit refunded.",
    ("sold", "kept"): "Sale cancelled, deposit kept.",
    ("sold", "refunded"): "Sale cancelled, deposit refunded.",
}
SHIPMENT_NOTE_SEPARATOR = ". "
CANCEL_NOTE_SEPARATOR = " "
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


@dataclass
class AppNote:
    """A note the app writes on a stage event, kept as its English template and arguments."""

    template: str
    args: dict[str, str] = field(default_factory=dict)

    def english(self) -> str:
        return self.template.format(**self.args)

    def with_typed(self, typed: str | None, separator: str) -> str:
        text = self.english()
        if typed and typed.strip():
            text += f"{separator}{typed.strip()}"
        return text


class RuleError(Exception):
    """A domain rule was broken. The API answers 409."""

    def __init__(self, message: str, code: str = "rule"):
        super().__init__(message)
        self.message = message
        self.code = code


def index(stage: str) -> int:
    if stage not in STAGE_KEYS:
        raise RuleError(t("Unknown stage {stage}.", stage=stage), "unknown_stage")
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
    return t(
        "This car is in shipment {reference}. Move the shipment, or remove the car from it first.",
        reference=reference,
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
        fields = ", ".join(t(name) for name in missing)
        return t("Add the {fields} before moving to Purchased.", fields=fields)
    return None


def _paid_problem(f: CarFacts) -> str | None:
    if not f.has_purchase_cost:
        return t("Add a purchase cost before moving to Paid.")
    return None


def _reserved_problem(f: CarFacts) -> str | None:
    if not (f.sale_customer_id and f.sale_deposit_cents is not None and f.sale_reserved_on):
        return t("Fill in the reservation (customer, deposit and date) to move to Reserved.")
    return None


def _sold_problem(f: CarFacts) -> str | None:
    if f.sale_price_cents is None or f.sale_vat_cents is None or not f.sale_sold_on:
        return t("Fill in the sale (price, VAT and date) to move to Sold.")
    return None


def _delivered_problem(f: CarFacts) -> str | None:
    if not f.sale_delivered_on:
        return t("Set the delivery date to move to Delivered.")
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
        raise RuleError(t("This car is dropped. Restore it to Sourcing first."), "dropped")
    if f.locked_by_shipment:
        raise RuleError(shipment_lock_message(f.locked_by_shipment), "shipment_lock")
    if to_stage == f.stage:
        raise RuleError(
            t("The car is already in {stage}.", stage=stage_label(to_stage)), "same_stage"
        )
    if to_stage == next_stage(f.stage):
        problem = entry_problem(to_stage, f)
        if problem:
            raise RuleError(problem, "requirements")
        return "forward"
    if to_stage == prev_stage(f.stage):
        return "back"
    raise RuleError(_skip_message(f.stage), "skip")


def _skip_message(stage: str) -> str:
    nxt, back = next_stage(stage), prev_stage(stage)
    current = stage_label(stage)
    if nxt and back:
        return t(
            "A car moves one stage at a time. From {current} it can go to {next} or {back}.",
            current=current,
            next=stage_label(nxt),
            back=stage_label(back),
        )
    return t(
        "A car moves one stage at a time. From {current} it can go to {target}.",
        current=current,
        target=stage_label(nxt or back or stage),
    )


def check_cancel(f: CarFacts) -> None:
    if f.status == "dropped" or f.stage not in ("reserved", "sold"):
        raise RuleError(
            t("Only a reserved or sold car can have its deal cancelled."), "not_cancellable"
        )
    if f.locked_by_shipment:
        raise RuleError(shipment_lock_message(f.locked_by_shipment), "shipment_lock")


def check_drop(f: CarFacts) -> None:
    if f.status == "dropped":
        raise RuleError(t("This car is already dropped."), "dropped")
    if f.stage != "sourcing":
        raise RuleError(t("Only a car in Sourcing can be dropped."), "not_droppable")


def check_restore(f: CarFacts) -> None:
    if f.status != "dropped":
        raise RuleError(t("Only a dropped car can be restored."), "not_dropped")


def check_delete(stage: str, status: str, has_records: bool) -> None:
    if stage != "sourcing":
        raise RuleError(
            t("Only a car in Sourcing can be deleted. Other cars are kept for their history."),
            "not_deletable",
        )
    if has_records:
        raise RuleError(
            t("This car has costs, documents or a sale. It is kept for its history."),
            "not_deletable",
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
        raise RuleError(t("A shipment can be Awaiting pickup, In transit or Arrived."), "bad_stage")
    ci, ti = SHIPMENT_STAGES.index(current), SHIPMENT_STAGES.index(to_stage)
    if ti == ci:
        raise RuleError(
            t(
                "Shipment {reference} is already {stage}.",
                reference=reference,
                stage=stage_label(to_stage),
            ),
            "same_stage",
        )
    if abs(ti - ci) != 1:
        raise RuleError(t("A shipment moves one stage at a time."), "skip")
    if current == "arrived" and any(index(s) > index("arrived") for s in car_stages):
        raise RuleError(
            t(
                "Shipment {reference} can't move back: a car has already moved on past Arrived.",
                reference=reference,
            ),
            "shipment_moved_on",
        )
    if any(s != current for s in car_stages):
        raise RuleError(
            t(
                "Every car in shipment {reference} must be in {stage} to move it.",
                reference=reference,
                stage=stage_label(current),
            ),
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
