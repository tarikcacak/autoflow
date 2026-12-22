"""Landed cost, profit and margin through the API, checked against hand-worked numbers."""


def add_cost(api, car_id, category, cents, currency, rate=None, **kw):
    return api.ok(
        api.c.post(
            f"/api/cars/{car_id}/costs",
            json={
                "category": category,
                "amount": {"cents": cents, "currency": currency, "rate": rate},
                **kw,
            },
        ),
        201,
    )


def test_landed_cost_profit_and_margin_by_hand(api):
    # Purchase $10,000.00 at 0.92 = €9,200.00
    car = api.car(purchase_cents=1000000, currency="USD", rate="0.92")
    cid = car["id"]
    add_cost(api, cid, "transport", 65000, "EUR")  # €650.00
    add_cost(api, cid, "customs_duty", 100000, "BAM")  # 1,000.00 KM = €511.29 (511.2918...)
    add_cost(api, cid, "vat", 350000, "BAM", vat_reclaimable=True)  # reclaimable: left out
    add_cost(api, cid, "vat", 12000, "EUR", vat_reclaimable=False)  # €120.00 counts
    add_cost(api, cid, "repair", 33333, "BAM")  # 333.33 KM = €170.43 (170.4289...)
    # By hand: 9,200.00 + 650.00 + 511.29 + 120.00 + 170.43 = 10,651.72
    fin = api.ok(api.c.get(f"/api/cars/{cid}/financials"))
    assert fin["landed_cost"] == {"cents": 1065172, "currency": "EUR"}
    assert fin["reclaimable_vat"]["cents"] == 178952
    assert fin["by_category"]["purchase"]["cents"] == 920000
    assert fin["profit"] is None  # not sold yet

    costs = api.ok(api.c.get(f"/api/cars/{cid}/costs"))
    assert sum(c["eur"]["cents"] for c in costs if c["counts_in_landed_cost"]) == 1065172
    assert {c["amount"]["currency"] for c in costs} == {"EUR", "BAM", "USD"}

    # Sell for €14,040.00 incl. €2,040.00 VAT -> net €12,000.00; profit €1,348.28; margin 11.2%
    api.advance(cid, "sold")
    fin = api.ok(api.c.get(f"/api/cars/{cid}/financials"))
    assert fin["net_sale"]["cents"] == 1200000
    assert fin["profit"]["cents"] == 134828
    assert fin["margin"] == "11.2"
    car = api.ok(api.c.get(f"/api/cars/{cid}"))
    assert car["landed_cost"]["cents"] == 1065172


def test_usd_cost_needs_a_rate_and_remembers_the_last_one(api):
    car = api.car(purchase_cents=None)
    r = api.c.post(
        f"/api/cars/{car['id']}/costs",
        json={"category": "transport", "amount": {"cents": 1000, "currency": "USD"}},
    )
    assert r.status_code == 422
    assert "amount" in r.json()["error"]["fields"]
    add_cost(api, car["id"], "transport", 1000, "USD", "0.9312")
    assert api.ok(api.c.get("/api/settings"))["last_usd_rate"] == "0.9312"


def test_vat_line_must_say_if_reclaimable(api):
    car = api.car()
    r = api.c.post(
        f"/api/cars/{car['id']}/costs",
        json={"category": "vat", "amount": {"cents": 1000, "currency": "EUR"}},
    )
    assert r.status_code == 422
    assert "vat_reclaimable" in r.json()["error"]["fields"]


def test_rate_only_changes_when_amount_is_edited(api):
    car = api.car(purchase_cents=None)
    cost = add_cost(api, car["id"], "transport", 10000, "USD", "0.9")
    edited = api.ok(api.c.patch(f"/api/costs/{cost['id']}", json={"description": "Truck"}))
    assert edited["rate_to_eur"] == "0.9"
    edited = api.ok(
        api.c.patch(
            f"/api/costs/{cost['id']}",
            json={"amount": {"cents": 10000, "currency": "USD", "rate": "0.95"}},
        )
    )
    assert edited["rate_to_eur"] == "0.95" and edited["eur"]["cents"] == 9500


def test_cannot_remove_last_purchase_cost_after_purchased(api):
    car = api.car()
    api.advance(car["id"], "paid")
    cost = api.ok(api.c.get(f"/api/cars/{car['id']}/costs"))[0]
    r = api.c.delete(f"/api/costs/{cost['id']}")
    assert r.status_code == 409
