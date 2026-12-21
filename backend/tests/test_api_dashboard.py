"""Dashboard numbers and the stuck check, with a frozen clock."""

from datetime import timedelta


def test_dashboard_counts_money_profit_and_sold_per_month(api, client, clock):
    a = api.car(purchase_cents=1000000)                    # €10,000.00
    api.advance(a["id"], "customs")                         # tied up
    b = api.car(purchase_cents=2000000)                    # €20,000.00
    api.advance(b["id"], "reserved")                        # tied up (Reserved counts)
    c = api.car(purchase_cents=None)                       # Sourcing: not tied up
    s = api.car(purchase_cents=1100000)                    # sold this month
    api.advance(s["id"], "sold")                            # sale €14,040 incl. €2,040 VAT -> net €12,000
    d = api.car(purchase_cents=1000000)
    api.advance(d["id"], "delivered")

    dash = api.ok(client.get("/api/dashboard"))
    assert dash["total_cars"] == 5
    stages = {x["key"]: x["count"] for x in dash["stages"]}
    assert stages["customs"] == 1 and stages["reserved"] == 1 and stages["sourcing"] == 1
    assert stages["sold"] == 1 and stages["delivered"] == 1
    phases = {p["key"]: p["count"] for p in dash["phases"]}
    assert phases == {"buying": 1, "shipping": 0, "clearing": 1, "preparing": 0, "selling": 3}
    assert dash["money_tied_up"] == {"cents": 3000000, "currency": "EUR"}
    assert dash["money_tied_up_cars"] == 2
    # Profit: (1,200,000 - 1,100,000) + (1,200,000 - 1,000,000) = 300,000; sold_on 2026-12-18 for both.
    assert dash["sold_this_month"] == 2
    assert dash["profit_this_month"] == {"cents": 300000, "currency": "EUR"}
    assert dash["average_margin"] == "12.5"  # 300,000 / 2,400,000
    assert len(dash["sold_per_month"]) == 12
    assert dash["sold_per_month"][-1] == {"month": "2026-12", "count": 2}
    assert dash["sold_per_month"][0]["month"] == "2026-01"
    assert c  # keeps the sourcing car in play


def test_profit_this_month_uses_sold_on(api, client):
    car = api.car(purchase_cents=1000000)
    api.advance(car["id"], "reserved")
    api.ok(client.post(f"/api/cars/{car['id']}/sell", json={
        "sale_price": {"cents": 1170000, "currency": "EUR"}, "sale_vat_cents": 170000, "sold_on": "2026-12-16"}))
    sale = api.ok(client.get(f"/api/cars/{car['id']}/sales"))[0]
    dash = api.ok(client.get("/api/dashboard"))
    assert dash["sold_this_month"] == 1 and dash["profit_this_month"]["cents"] == 0
    # Moving sold_on into November takes it out of this month and into last month's bar.
    # The reservation moves back too, since a sale can't come before its reservation.
    api.ok(client.patch(f"/api/sales/{sale['id']}", json={"reserved_on": "2026-11-28", "sold_on": "2026-11-30"}))
    dash = api.ok(client.get("/api/dashboard"))
    assert dash["sold_this_month"] == 0 and dash["profit_this_month"]["cents"] == 0
    assert dash["sold_per_month"][-2] == {"month": "2026-11", "count": 1}
    assert dash["average_margin"] is None


def test_cancelled_sale_leaves_profit(api, client):
    car = api.car()
    api.advance(car["id"], "sold")
    api.ok(client.post(f"/api/cars/{car['id']}/cancel-sale", json={"deposit_outcome": "kept"}))
    dash = api.ok(client.get("/api/dashboard"))
    assert dash["sold_this_month"] == 0


def test_stuck_cars_follow_limits_and_clock(api, client, clock):
    car = api.car()
    api.advance(car["id"], "customs")                        # limit 14 days
    assert api.ok(client.get("/api/dashboard"))["stuck_total"] == 0
    clock.now += timedelta(days=14, hours=23)
    assert api.ok(client.get("/api/dashboard"))["stuck_total"] == 0
    clock.now += timedelta(days=3)                            # 17 days in Customs
    dash = api.ok(client.get("/api/dashboard"))
    assert dash["stuck_total"] == 1
    s = dash["stuck"][0]
    assert (s["id"], s["days"], s["limit"], s["over"], s["stage_label"]) == (car["id"], 17, 14, 3, "Customs clearance")
    assert next(p for p in dash["phases"] if p["key"] == "clearing")["stuck"] == 1
    assert api.ok(client.get("/api/cars", params={"stuck": True}))["total"] == 1
    # An empty limit means never stuck.
    api.ok(client.patch("/api/settings", json={"stage_limits": {"customs": None}}))
    assert api.ok(client.get("/api/dashboard"))["stuck_total"] == 0
    # A shorter limit makes it stuck again.
    api.ok(client.patch("/api/settings", json={"stage_limits": {"customs": 5}}))
    assert api.ok(client.get("/api/dashboard"))["stuck"][0]["over"] == 12


def test_stuck_list_sorted_by_overdue_days(api, client, clock):
    a = api.car(); api.advance(a["id"], "customs")           # noqa: E702
    b = api.car(); api.advance(b["id"], "purchased")         # noqa: E702
    clock.now += timedelta(days=20)
    dash = api.ok(client.get("/api/dashboard"))
    assert [s["id"] for s in dash["stuck"]] == [b["id"], a["id"]]  # +13 (limit 7) before +6 (limit 14)


def test_settings_validation(client):
    r = client.patch("/api/settings", json={"stage_limits": {"customs": 0}})
    assert r.status_code == 422 and "stage_limits.customs" in r.json()["error"]["fields"]
    r = client.patch("/api/settings", json={"stage_limits": {"flying": 3}})
    assert r.status_code == 422


def test_follow_ups_due(api, client):
    cust = api.customer()
    for due in ("2026-12-21", "2026-12-18", "2026-12-25"):
        api.ok(client.post("/api/leads", json={"customer_id": cust["id"], "follow_up_on": due}), 201)
    dash = api.ok(client.get("/api/dashboard"))
    assert [f["follow_up_on"] for f in dash["follow_ups"]] == ["2026-12-18", "2026-12-21"]
    assert dash["follow_ups"][0]["overdue"] and not dash["follow_ups"][1]["overdue"]
