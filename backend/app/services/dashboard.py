"""The dashboard numbers. Every total is worked out here from the stored lines."""

from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.i18n import stage_label
from app.money import eur, margin_percent
from app.services.cars import board
from app.services.common import landed_costs_by_car, net_sale_eur
from app.services.people import list_leads
from app.stages import STAGE_PHASE, TIED_UP_STAGES


def _months_back(today: date, n: int) -> list[tuple[int, int]]:
    y, m = today.year, today.month
    out = []
    for _ in range(n):
        out.append((y, m))
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(out))


def dashboard(conn: Connection, now: datetime) -> dict:
    today = now.date()
    b = board(conn, now)
    all_cards = [c for s in b["stages"] for c in s["cars"]]

    # Money tied up: landed cost of every active car from Purchased through Reserved.
    tied_ids = [c["id"] for c in all_cards if c["stage"] in TIED_UP_STAGES]
    landed = landed_costs_by_car(conn)
    tied_up = sum(landed.get(i, 0) for i in tied_ids)

    # Profit this month: sales with sold_on in the current calendar month, car in Sold or Delivered.
    sold_rows = [
        dict(r)
        for r in conn.execute(
            select(db.sales, db.cars.c.stage.label("car_stage"))
            .join(db.cars, db.cars.c.id == db.sales.c.car_id)
            .where(
                db.sales.c.status == "sold",
                db.sales.c.sold_on.isnot(None),
                db.cars.c.stage.in_(("sold", "delivered")),
            )
        ).mappings()
    ]
    this_month = [
        s for s in sold_rows if (s["sold_on"].year, s["sold_on"].month) == (today.year, today.month)
    ]
    profit = 0
    net_total = 0
    for s in this_month:
        net = net_sale_eur(s)
        profit += net - landed.get(s["car_id"], 0)
        net_total += net

    months = _months_back(today, 12)
    per_month = {m: 0 for m in months}
    for s in sold_rows:
        key = (s["sold_on"].year, s["sold_on"].month)
        if key in per_month:
            per_month[key] += 1

    stuck = sorted((c for c in all_cards if c["stuck"]), key=lambda c: (-c["over"], c["id"]))
    stuck_out = [
        {**c, "stage_label": stage_label(c["stage"]), "phase": STAGE_PHASE[c["stage"]]}
        for c in stuck[:20]
    ]
    follow_ups = list_leads(conn, now, due=True, sort="follow_up_on", order="asc", page_size=50)[
        "items"
    ]

    return {
        "today": today.isoformat(),
        "total_cars": len(all_cards),
        "phases": b["phases"],
        "stages": [
            {k: s[k] for k in ("key", "label", "phase", "limit", "count", "stuck")}
            for s in b["stages"]
        ],
        "money_tied_up": eur(tied_up),
        "money_tied_up_cars": len(tied_ids),
        "profit_this_month": eur(profit),
        "sold_this_month": len(this_month),
        "average_margin": margin_percent(profit, net_total),
        "sold_per_month": [
            {"month": f"{y:04d}-{m:02d}", "count": per_month[(y, m)]} for y, m in months
        ],
        "stuck_total": len(stuck),
        "stuck": stuck_out,
        "follow_ups": follow_ups,
    }
