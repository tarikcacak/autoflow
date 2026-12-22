from dataclasses import replace
from datetime import date, datetime, timedelta

import pytest

from app.stages import (
    DEFAULT_STAGE_LIMITS,
    CarFacts,
    RuleError,
    allowed_actions,
    check_cancel,
    check_delete,
    check_drop,
    check_move,
    check_restore,
    check_shipment_move,
    stuck_info,
)

NOW = datetime(2026, 12, 21, 9, 0)


READY_FACTS = CarFacts(
    stage="sourcing",
    vin="WVWZZZ1KZAW123456",
    make="VW",
    model="Golf",
    year=2019,
    supplier_id=1,
    has_purchase_cost=True,
    sale_customer_id=1,
    sale_deposit_cents=50000,
    sale_reserved_on=date(2026, 12, 1),
    sale_price_cents=1500000,
    sale_vat_cents=0,
    sale_sold_on=date(2026, 12, 10),
    sale_delivered_on=date(2026, 12, 15),
)


def ready(stage: str, **overrides) -> CarFacts:
    return replace(READY_FACTS, stage=stage, **overrides)


@pytest.mark.parametrize(
    "frm,to",
    [
        ("sourcing", "purchased"),
        ("paid", "awaiting_pickup"),
        ("listed", "reserved"),
        ("sold", "delivered"),
    ],
)
def test_forward_one_step(frm, to):
    assert check_move(ready(frm), to) == "forward"


@pytest.mark.parametrize(
    "frm,to",
    [
        ("purchased", "sourcing"),
        ("customs", "arrived"),
        ("delivered", "sold"),
        ("sold", "reserved"),
    ],
)
def test_back_one_step(frm, to):
    assert check_move(ready(frm), to) == "back"


@pytest.mark.parametrize(
    "frm,to",
    [("sourcing", "paid"), ("arrived", "inspection"), ("listed", "sold"), ("delivered", "listed")],
)
def test_skipping_is_rejected(frm, to):
    with pytest.raises(RuleError) as e:
        check_move(ready(frm), to)
    assert e.value.code == "skip"


def test_same_and_unknown_stage_rejected():
    with pytest.raises(RuleError):
        check_move(ready("paid"), "paid")
    with pytest.raises(RuleError):
        check_move(ready("paid"), "flying")


@pytest.mark.parametrize("field", ["vin", "make", "model", "year", "supplier_id"])
def test_purchased_needs_vin_make_model_year_supplier(field):
    with pytest.raises(RuleError) as e:
        check_move(ready("sourcing", **{field: None}), "purchased")
    assert e.value.code == "requirements"
    assert "Purchased" in e.value.message


def test_paid_needs_purchase_cost():
    with pytest.raises(RuleError, match="purchase cost"):
        check_move(ready("purchased", has_purchase_cost=False), "paid")


def test_reserved_needs_reservation():
    with pytest.raises(RuleError, match="reservation"):
        check_move(ready("listed", sale_customer_id=None), "reserved")
    with pytest.raises(RuleError):
        check_move(ready("listed", sale_reserved_on=None), "reserved")


def test_sold_needs_sale():
    for field in ("sale_price_cents", "sale_vat_cents", "sale_sold_on"):
        with pytest.raises(RuleError, match="sale"):
            check_move(ready("reserved", **{field: None}), "sold")


def test_delivered_needs_delivery_date():
    with pytest.raises(RuleError, match="delivery date"):
        check_move(ready("sold", sale_delivered_on=None), "delivered")


def test_moving_back_has_no_entry_requirements():
    assert check_move(ready("paid", has_purchase_cost=False), "purchased") == "back"


def test_shipment_lock_blocks_moves_and_names_the_shipment():
    f = ready("in_transit", locked_by_shipment="TR-0142")
    with pytest.raises(RuleError) as e:
        check_move(f, "arrived")
    assert e.value.code == "shipment_lock"
    assert "TR-0142" in e.value.message
    actions = allowed_actions(f)
    assert actions["next"] is None and actions["back"] is None and actions["locked_by"] == "TR-0142"


def test_cancel_only_from_reserved_or_sold():
    check_cancel(ready("reserved"))
    check_cancel(ready("sold"))
    for stage in ("listed", "delivered", "sourcing"):
        with pytest.raises(RuleError):
            check_cancel(ready(stage))


def test_drop_and_restore_only_from_sourcing():
    check_drop(ready("sourcing"))
    with pytest.raises(RuleError):
        check_drop(ready("purchased"))
    with pytest.raises(RuleError):
        check_drop(ready("sourcing", status="dropped"))
    check_restore(ready("sourcing", status="dropped"))
    with pytest.raises(RuleError):
        check_restore(ready("sourcing"))
    with pytest.raises(RuleError, match="dropped"):
        check_move(ready("sourcing", status="dropped"), "purchased")


def test_delete_only_empty_sourcing_car():
    check_delete("sourcing", "active", has_records=False)
    with pytest.raises(RuleError):
        check_delete("sourcing", "active", has_records=True)
    with pytest.raises(RuleError):
        check_delete("purchased", "active", has_records=False)


def test_allowed_actions():
    a = allowed_actions(ready("listed"))
    assert a["next"] == "reserved" and a["next_needs_form"] and a["back"] == "reconditioning"
    assert not a["cancel"] and not a["drop"]
    a = allowed_actions(ready("reserved"))
    assert a["cancel"] and a["back_is_cancel"]
    assert allowed_actions(ready("sourcing"))["back"] is None
    assert allowed_actions(ready("sourcing"))["drop"]
    assert allowed_actions(ready("delivered"))["next"] is None


def test_shipment_moves():
    assert (
        check_shipment_move("awaiting_pickup", "in_transit", ["awaiting_pickup"] * 2, "TR-1")
        == "forward"
    )
    assert check_shipment_move("in_transit", "awaiting_pickup", ["in_transit"], "TR-1") == "back"
    with pytest.raises(RuleError):
        check_shipment_move("awaiting_pickup", "arrived", ["awaiting_pickup"], "TR-1")
    with pytest.raises(RuleError) as e:
        check_shipment_move("arrived", "in_transit", ["arrived", "customs"], "TR-1")
    assert e.value.code == "shipment_moved_on"
    assert check_shipment_move("arrived", "in_transit", ["arrived", "arrived"], "TR-1") == "back"


def test_stuck_uses_per_stage_limits_and_frozen_clock():
    limits = DEFAULT_STAGE_LIMITS
    s = stuck_info("customs", NOW - timedelta(days=17, hours=2), NOW, limits)
    assert s == {"days": 17, "limit": 14, "stuck": True, "over": 3}
    s = stuck_info("customs", NOW - timedelta(days=14, hours=23), NOW, limits)
    assert s["days"] == 14 and not s["stuck"]


def test_empty_limit_is_never_stuck():
    s = stuck_info("sourcing", NOW - timedelta(days=900), NOW, DEFAULT_STAGE_LIMITS)
    assert s["limit"] is None and not s["stuck"]
    s = stuck_info(
        "listed", NOW - timedelta(days=900), NOW, {**DEFAULT_STAGE_LIMITS, "listed": None}
    )
    assert not s["stuck"]
