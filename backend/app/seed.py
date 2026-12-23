"""Sample data and the seed guard.

Works on the database in DATABASE_URL, which the whole team shares. Accounts and the users table stay.

npm run seed                 refuses if the database holds real (non-sample) records
npm run seed -- --force      wipes everything, real data included, and loads the sample data
npm run seed -- --empty      a clean, empty database for real use (also needs --force if real data exists)
"""

import math
import random
import sys
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError

from app import config, db, migrate
from app.clock import company_now
from app.commands import plain_reason
from app.money import rate_for
from app.services.common import landed_costs_by_car
from app.stages import CAR_ADDED_NOTE, STAGE_KEYS
from app.storage import FileStore, FileStoreError, stored_path, supabase_file_store

SUPPLIERS = [
    (
        "Autobid Auktion Hamburg",
        "auction",
        "Germany",
        "Jens Möller",
        "+49 40 555 0181",
        "jens@autobid.example",
    ),
    (
        "Car Outlet Antwerpen",
        "auction",
        "Belgium",
        "Pieter De Smet",
        "+32 3 555 0122",
        "pieter@caroutlet.example",
    ),
    (
        "Autohaus Brenner",
        "dealer",
        "Germany",
        "Klaus Brenner",
        "+49 69 555 0143",
        "klaus@brenner.example",
    ),
    (
        "Van Dijk Occasions",
        "dealer",
        "Netherlands",
        "Sanne van Dijk",
        "+31 20 555 0164",
        "sanne@vandijk.example",
    ),
    (
        "Wiener Gebrauchtwagen",
        "dealer",
        "Austria",
        "Markus Huber",
        "+43 1 555 0175",
        "markus@wgw.example",
    ),
    (
        "Copart Newark",
        "auction",
        "United States",
        "Ray Alvarez",
        "+1 973 555 0110",
        "ray@copart.example",
    ),
    ("Haris Mujić", "private", "Bosnia and Herzegovina", "Haris Mujić", "+387 61 555 019", None),
    (
        "Lyon Auto Export",
        "dealer",
        "France",
        "Claire Martin",
        "+33 4 555 0190",
        "claire@lyonauto.example",
    ),
]

CUSTOMERS = [
    ("Amra Hodžić", "Sarajevo"),
    ("Dino Kovačević", "Mostar"),
    ("Lejla Begić", "Sarajevo"),
    ("Mirza Selimović", "Tuzla"),
    ("Selma Delić", "Zenica"),
    ("Adnan Hasić", "Sarajevo"),
    ("Jasmin Omerović", "Bihać"),
    ("Emina Karić", "Banja Luka"),
    ("Tarik Hadžić", "Sarajevo"),
    ("Nermin Bašić", "Travnik"),
    ("Ajla Mehmedović", "Mostar"),
    ("Kenan Softić", "Tuzla"),
    ("Merima Ćosić", "Sarajevo"),
    ("Haris Pašić", "Zenica"),
    ("Lana Jurić", "Mostar"),
]

# make, model, year, fuel, color, km, stage, days in stage, supplier index, location, purchase (cents, currency)
CARS = [
    (
        "Audi",
        "A4 Avant 2.0 TDI",
        2019,
        "diesel",
        "Grey",
        128000,
        "sourcing",
        3,
        0,
        "Hamburg, DE",
        (1450000, "EUR"),
    ),
    (
        "Toyota",
        "RAV4 Hybrid",
        2020,
        "hybrid",
        "White",
        76000,
        "sourcing",
        9,
        3,
        "Utrecht, NL",
        (2390000, "EUR"),
    ),
    (
        "Ford",
        "Mustang GT",
        2018,
        "petrol",
        "Red",
        54000,
        "sourcing",
        1,
        5,
        "Newark, US",
        (1800000, "USD"),
    ),
    (
        "Mercedes-Benz",
        "C 220d",
        2019,
        "diesel",
        "Black",
        112000,
        "purchased",
        10,
        2,
        "Frankfurt, DE",
        (2150000, "EUR"),
    ),
    (
        "Škoda",
        "Superb Combi",
        2020,
        "diesel",
        "Blue",
        98000,
        "purchased",
        4,
        0,
        "Hamburg, DE",
        (1690000, "EUR"),
    ),
    (
        "Volkswagen",
        "Tiguan 2.0 TDI",
        2019,
        "diesel",
        "White",
        104000,
        "paid",
        5,
        4,
        "Vienna, AT",
        (1980000, "EUR"),
    ),
    (
        "Peugeot",
        "5008 GT",
        2020,
        "diesel",
        "Grey",
        87000,
        "paid",
        2,
        7,
        "Lyon, FR",
        (1840000, "EUR"),
    ),
    (
        "Volvo",
        "XC60 B4",
        2020,
        "diesel",
        "Silver",
        91000,
        "awaiting_pickup",
        8,
        1,
        "Antwerp, BE",
        (2620000, "EUR"),
    ),
    (
        "Peugeot",
        "3008 Allure",
        2021,
        "diesel",
        "White",
        64000,
        "awaiting_pickup",
        5,
        1,
        "Antwerp, BE",
        (1720000, "EUR"),
    ),
    (
        "Ford",
        "Kuga ST-Line",
        2020,
        "hybrid",
        "Blue",
        71000,
        "in_transit",
        18,
        1,
        "At sea",
        (1690000, "EUR"),
    ),
    (
        "Kia",
        "Sportage GT-Line",
        2021,
        "diesel",
        "Grey",
        58000,
        "in_transit",
        18,
        1,
        "At sea",
        (2040000, "EUR"),
    ),
    (
        "BMW",
        "X3 xDrive20d",
        2019,
        "diesel",
        "Black",
        118000,
        "in_transit",
        51,
        5,
        "Bremerhaven, DE",
        (2100000, "USD"),
    ),
    (
        "Hyundai",
        "Tucson",
        2022,
        "hybrid",
        "Green",
        39000,
        "in_transit",
        6,
        2,
        "On the road",
        (2480000, "EUR"),
    ),
    (
        "Renault",
        "Mégane Grandtour",
        2020,
        "diesel",
        "Grey",
        94000,
        "arrived",
        2,
        7,
        "Sarajevo yard",
        (1150000, "EUR"),
    ),
    (
        "Opel",
        "Insignia Sports Tourer",
        2019,
        "diesel",
        "Black",
        133000,
        "arrived",
        9,
        2,
        "Port of Ploče",
        (1240000, "EUR"),
    ),
    (
        "Volkswagen",
        "Passat Variant",
        2019,
        "diesel",
        "Silver",
        141000,
        "customs",
        17,
        0,
        "Sarajevo customs",
        (1380000, "EUR"),
    ),
    (
        "Seat",
        "Leon FR",
        2020,
        "petrol",
        "Red",
        67000,
        "customs",
        6,
        3,
        "Sarajevo customs",
        (1290000, "EUR"),
    ),
    (
        "Audi",
        "Q5 40 TDI",
        2019,
        "diesel",
        "White",
        109000,
        "customs",
        3,
        2,
        "Sarajevo customs",
        (2760000, "EUR"),
    ),
    (
        "Škoda",
        "Kodiaq Style",
        2020,
        "diesel",
        "Grey",
        99000,
        "inspection",
        26,
        4,
        "Sarajevo yard",
        (2210000, "EUR"),
    ),
    (
        "Toyota",
        "Corolla Touring",
        2021,
        "hybrid",
        "White",
        52000,
        "inspection",
        8,
        3,
        "Sarajevo yard",
        (1790000, "EUR"),
    ),
    (
        "BMW",
        "520d Touring",
        2019,
        "diesel",
        "Blue",
        124000,
        "reconditioning",
        24,
        2,
        "Workshop",
        (2290000, "EUR"),
    ),
    (
        "Mazda",
        "CX-5 Skyactiv",
        2019,
        "petrol",
        "Red",
        88000,
        "reconditioning",
        11,
        6,
        "Workshop",
        (2350000, "BAM"),
    ),
    (
        "Citroën",
        "C5 Aircross",
        2020,
        "diesel",
        "Grey",
        77000,
        "reconditioning",
        4,
        7,
        "Workshop",
        (1560000, "EUR"),
    ),
    (
        "Volvo",
        "V60 D4",
        2019,
        "diesel",
        "Black",
        121000,
        "listed",
        71,
        1,
        "Showroom",
        (1730000, "EUR"),
    ),
    (
        "Audi",
        "A3 Sportback",
        2020,
        "petrol",
        "White",
        61000,
        "listed",
        22,
        0,
        "Showroom",
        (1640000, "EUR"),
    ),
    (
        "Toyota",
        "Corolla 1.8 Hybrid",
        2021,
        "hybrid",
        "Silver",
        47000,
        "listed",
        12,
        3,
        "Showroom",
        (1610000, "EUR"),
    ),
    (
        "Dacia",
        "Duster Prestige",
        2021,
        "petrol",
        "Orange",
        39000,
        "listed",
        5,
        7,
        "Showroom",
        (1180000, "EUR"),
    ),
    (
        "Volkswagen",
        "Golf 8 Life",
        2021,
        "petrol",
        "Grey",
        42000,
        "reserved",
        6,
        0,
        "Showroom",
        (1690000, "EUR"),
    ),
    (
        "Hyundai",
        "i30 Fastback",
        2020,
        "petrol",
        "White",
        66000,
        "sold",
        3,
        2,
        "Showroom",
        (1190000, "EUR"),
    ),
    (
        "Škoda",
        "Octavia Combi",
        2020,
        "diesel",
        "Grey",
        102000,
        "sold",
        9,
        0,
        "Showroom",
        (1420000, "EUR"),
    ),
    (
        "Kia",
        "Ceed SW",
        2019,
        "diesel",
        "Blue",
        97000,
        "delivered",
        12,
        3,
        "Delivered",
        (1070000, "EUR"),
    ),
    (
        "Volkswagen",
        "Polo 1.0 TSI",
        2021,
        "petrol",
        "Red",
        35000,
        "delivered",
        40,
        0,
        "Delivered",
        (1050000, "EUR"),
    ),
    (
        "Renault",
        "Clio V",
        2021,
        "petrol",
        "White",
        29000,
        "delivered",
        75,
        7,
        "Delivered",
        (980000, "EUR"),
    ),
    (
        "BMW",
        "320d Touring",
        2018,
        "diesel",
        "Black",
        139000,
        "delivered",
        130,
        2,
        "Delivered",
        (1730000, "EUR"),
    ),
]

# Target margins for cars that reached Reserved or later, by car index. Prices include 17% VAT.
SALE_MARGINS = {27: 0.09, 28: 0.11, 29: 0.08, 30: 0.12, 31: 0.10, 32: 0.07, 33: 0.13}
USD_RATE = "0.92"

VIN_CHARS = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
WMI = {
    "Audi": "WAU",
    "Toyota": "JTM",
    "Ford": "1FA",
    "Mercedes-Benz": "WDD",
    "Škoda": "TMB",
    "Volkswagen": "WVW",
    "Peugeot": "VF3",
    "Volvo": "YV1",
    "Kia": "KNA",
    "BMW": "WBA",
    "Hyundai": "KMH",
    "Renault": "VF1",
    "Opel": "W0L",
    "Seat": "VSS",
    "Mazda": "JMZ",
    "Citroën": "VF7",
    "Dacia": "UU1",
}


def _vin(rng: random.Random, make: str) -> str:
    return WMI.get(make, "WXX") + "".join(rng.choice(VIN_CHARS) for _ in range(14))


def _ins(conn: Connection, table, now: datetime, **values) -> int:
    return db.insert_row(conn, table, is_sample=True, created_at=now, updated_at=now, **values)


def _cost(conn, now, car_id, category, desc, cents, currency, on: date, vat_reclaimable=None):
    _ins(
        conn,
        db.costs,
        now,
        car_id=car_id,
        category=category,
        description=desc,
        amount_cents=cents,
        currency=currency,
        rate_to_eur=rate_for(currency, USD_RATE if currency == "USD" else None),
        vat_reclaimable=vat_reclaimable,
        incurred_on=on,
    )


@dataclass
class _SeededCar:
    car_id: int
    index: int
    stage_index: int
    moments: list[datetime]

    def reached(self, stage_key: str) -> bool:
        return self.stage_index >= STAGE_KEYS.index(stage_key)

    def entered_on(self, stage_key: str) -> date:
        return self.moments[STAGE_KEYS.index(stage_key)].date()


def _seed_suppliers(conn: Connection, now: datetime) -> list[int]:
    return [
        _ins(conn, db.suppliers, now, name=n, kind=k, country=c, contact_name=cn, phone=p, email=e)
        for n, k, c, cn, p, e in SUPPLIERS
    ]


def _sample_email(name: str) -> str:
    return (
        name.split()[0]
        .lower()
        .replace("ž", "z")
        .replace("ć", "c")
        .replace("č", "c")
        .replace("š", "s")
        + "@mail.example"
    )


def _seed_customers(conn: Connection, now: datetime, rng: random.Random) -> list[int]:
    return [
        _ins(
            conn,
            db.customers,
            now,
            name=n,
            city=city,
            phone=f"+387 6{rng.randint(0, 6)} {rng.randint(100, 999)} {rng.randint(100, 999)}",
            email=_sample_email(n),
        )
        for n, city in CUSTOMERS
    ]


def _stage_moments(rng: random.Random, entered: datetime, stage_index: int) -> list[datetime]:
    moments = [entered]
    t = entered
    for _ in range(stage_index):
        t = t - timedelta(days=rng.randint(2, 9), hours=rng.randint(0, 6))
        moments.append(t)
    moments.reverse()
    return moments


def _seed_stage_history(conn: Connection, now: datetime, car: _SeededCar) -> None:
    _ins(
        conn,
        db.stage_events,
        now,
        car_id=car.car_id,
        from_stage=None,
        to_stage="sourcing",
        kind="move",
        note=CAR_ADDED_NOTE,
        at=car.moments[0],
    )
    for k in range(1, car.stage_index + 1):
        _ins(
            conn,
            db.stage_events,
            now,
            car_id=car.car_id,
            from_stage=STAGE_KEYS[k - 1],
            to_stage=STAGE_KEYS[k],
            kind="move",
            note=None,
            at=car.moments[k],
        )


def _seed_customs_costs(
    conn: Connection, now: datetime, car: _SeededCar, pcents: int, pcur: str
) -> None:
    eur_value = pcents if pcur == "EUR" else pcents // 2
    duty_bam = round(eur_value * 0.05 * 1.95583)
    vat_bam = round(eur_value * 0.17 * 1.95583)
    customs_on = car.entered_on("customs")
    _cost(conn, now, car.car_id, "customs_duty", "Customs duty 5%", duty_bam, "BAM", customs_on)
    _cost(
        conn,
        now,
        car.car_id,
        "vat",
        "Import VAT 17%",
        vat_bam,
        "BAM",
        customs_on,
        vat_reclaimable=(car.index % 3 != 0),
    )


def _seed_car_costs(
    conn: Connection, now: datetime, rng: random.Random, car: _SeededCar, pcents: int, pcur: str
) -> None:
    if car.reached("purchased"):
        _cost(
            conn,
            now,
            car.car_id,
            "purchase",
            "Purchase price",
            pcents,
            pcur,
            car.entered_on("purchased"),
        )
    if car.reached("awaiting_pickup"):
        transport = 85000 if pcur == "USD" else rng.choice([45000, 52000, 60000])
        _cost(
            conn,
            now,
            car.car_id,
            "transport",
            "Transport to Sarajevo",
            transport,
            "USD" if pcur == "USD" else "EUR",
            car.entered_on("awaiting_pickup"),
        )
    if car.reached("customs"):
        _seed_customs_costs(conn, now, car, pcents, pcur)
    if car.reached("inspection"):
        _cost(
            conn,
            now,
            car.car_id,
            "other",
            "Homologation and inspection",
            32000,
            "BAM",
            car.entered_on("inspection"),
        )
    if car.reached("listed"):
        _cost(
            conn,
            now,
            car.car_id,
            "repair",
            "Service, tyres and detailing",
            rng.choice([45000, 78000, 120000]),
            "BAM",
            car.entered_on("reconditioning"),
        )


def _set_asking_price(conn: Connection, car: _SeededCar) -> int:
    landed = landed_costs_by_car(conn, [car.car_id]).get(car.car_id, 0)
    margin = SALE_MARGINS.get(car.index, 0.12)
    price = int(math.ceil(landed / (1 - margin) * 1.17 / 10000) * 10000)
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id == car.car_id)
        .values(asking_price_cents=price, asking_price_currency="EUR")
    )
    return price


def _seed_sale(
    conn: Connection, now: datetime, car: _SeededCar, customer_id: int, price: int
) -> None:
    values = {
        "car_id": car.car_id,
        "customer_id": customer_id,
        "deposit_cents": 100000,
        "deposit_currency": "EUR",
        "deposit_rate": "1",
        "reserved_on": car.entered_on("reserved"),
        "status": "reserved",
    }
    if car.reached("sold"):
        values.update(
            status="sold",
            sale_price_cents=price,
            sale_price_currency="EUR",
            sale_price_rate="1",
            sale_vat_cents=round(price * 17 / 117),
            sold_on=car.entered_on("sold"),
        )
    if car.reached("delivered"):
        values["delivered_on"] = car.entered_on("delivered")
    _ins(conn, db.sales, now, **values)


def _seed_car(
    conn: Connection,
    now: datetime,
    rng: random.Random,
    index: int,
    spec: tuple,
    supplier_ids: list[int],
    customer_ids: list[int],
) -> int:
    make, model, year, fuel, color, km, stage, days, sup, location, (pcents, pcur) = spec
    stage_index = STAGE_KEYS.index(stage)
    entered = now - timedelta(days=days, hours=rng.randint(1, 8))
    car_id = _ins(
        conn,
        db.cars,
        now,
        vin=None if (stage == "sourcing" and index == 2) else _vin(rng, make),
        make=make,
        model=model,
        year=year,
        fuel=fuel,
        color=color,
        mileage_km=km,
        location=location,
        supplier_id=supplier_ids[sup],
        stage=stage,
        stage_entered_at=entered,
        status="active",
    )
    car = _SeededCar(car_id, index, stage_index, _stage_moments(rng, entered, stage_index))
    _seed_stage_history(conn, now, car)
    _seed_car_costs(conn, now, rng, car, pcents, pcur)
    if car.reached("reconditioning"):
        price = _set_asking_price(conn, car)
        if car.reached("reserved"):
            _seed_sale(conn, now, car, customer_ids[index % len(customer_ids)], price)
    return car_id


def _seed_cancelled_reservation(
    conn: Connection, now: datetime, car_id: int, customer_id: int
) -> None:
    cancelled_on = (now - timedelta(days=8)).date()
    _ins(
        conn,
        db.sales,
        now,
        car_id=car_id,
        customer_id=customer_id,
        status="cancelled",
        deposit_cents=50000,
        deposit_currency="EUR",
        deposit_rate="1",
        reserved_on=cancelled_on - timedelta(days=5),
        cancelled_on=cancelled_on,
        deposit_outcome="kept",
        notes="Buyer's financing fell through.",
    )
    _ins(
        conn,
        db.stage_events,
        now,
        car_id=car_id,
        from_stage="listed",
        to_stage="reserved",
        kind="move",
        note=None,
        at=datetime.combine(cancelled_on - timedelta(days=5), datetime.min.time())
        + timedelta(hours=11),
    )
    _ins(
        conn,
        db.stage_events,
        now,
        car_id=car_id,
        from_stage="reserved",
        to_stage="listed",
        kind="cancel",
        note="Reservation cancelled, deposit kept. Buyer's financing fell through.",
        at=datetime.combine(cancelled_on, datetime.min.time()) + timedelta(hours=15),
    )
    conn.execute(
        db.cars.update()
        .where(db.cars.c.id == car_id)
        .values(
            stage_entered_at=datetime.combine(cancelled_on, datetime.min.time())
            + timedelta(hours=15)
        )
    )


def _seed_dropped_car(
    conn: Connection, now: datetime, rng: random.Random, supplier_id: int
) -> None:
    dropped = _ins(
        conn,
        db.cars,
        now,
        vin=_vin(rng, "Ford"),
        make="Ford",
        model="Focus ST",
        year=2017,
        fuel="petrol",
        color="Orange",
        mileage_km=152000,
        location="Antwerp, BE",
        supplier_id=supplier_id,
        stage="sourcing",
        stage_entered_at=now - timedelta(days=20),
        status="dropped",
        dropped_reason="Accident damage found in the auction report.",
    )
    _ins(
        conn,
        db.stage_events,
        now,
        car_id=dropped,
        from_stage=None,
        to_stage="sourcing",
        kind="move",
        note=CAR_ADDED_NOTE,
        at=now - timedelta(days=20),
    )
    _ins(
        conn,
        db.stage_events,
        now,
        car_id=dropped,
        from_stage="sourcing",
        to_stage=None,
        kind="drop",
        note="Accident damage found in the auction report.",
        at=now - timedelta(days=17),
    )


def _seed_shipments(conn: Connection, now: datetime, car_ids: list[int]) -> None:
    def shipment(
        ref, mode, carrier, tracking, origin, stage, cars_idx, departed=None, eta=None, arrived=None
    ):
        sid = _ins(
            conn,
            db.shipments,
            now,
            reference=ref,
            mode=mode,
            carrier=carrier,
            tracking_number=tracking,
            origin=origin,
            destination="Sarajevo, BA",
            stage=stage,
            departed_on=departed,
            expected_arrival_on=eta,
            arrived_on=arrived,
        )
        for ci in cars_idx:
            _ins(conn, db.shipment_cars, now, shipment_id=sid, car_id=car_ids[ci])
        return sid

    today = now.date()
    shipment(
        "TR-0151",
        "truck",
        "Balkan Trans d.o.o.",
        "BT-88213",
        "Antwerp, BE",
        "awaiting_pickup",
        [7, 8],
        eta=today + timedelta(days=12),
    )
    shipment(
        "CN-0148",
        "container",
        "MSC",
        "MSCU4471920",
        "Antwerp, BE",
        "in_transit",
        [9, 10],
        departed=today - timedelta(days=18),
        eta=today + timedelta(days=9),
    )
    shipment(
        "TR-0137",
        "truck",
        "Balkan Trans d.o.o.",
        "BT-87990",
        "Frankfurt, DE",
        "arrived",
        [13, 14],
        departed=today - timedelta(days=16),
        eta=today - timedelta(days=10),
        arrived=today - timedelta(days=9),
    )


def _seed_leads(
    conn: Connection, now: datetime, car_ids: list[int], customer_ids: list[int]
) -> None:
    today = now.date()
    leads = [
        (0, 25, "viewing", 0, "Wants a test drive"),
        (1, None, "contacted", 0, "Asked about financing"),
        (2, None, "new", -1, "Any SUV under €25,000. Send new arrivals"),
        (3, 23, "negotiating", -2, "Counter-offer €23,000"),
        (4, 24, "contacted", 3, "Call back after payday"),
        (5, 21, "new", 5, "Waiting for photos after reconditioning"),
        (6, 26, "viewing", 2, "Coming Saturday with his wife"),
        (7, 19, "new", 10, "Interested once homologation is done"),
        (8, 28, "won", None, "Bought the car"),
        (10, None, "lost", None, "Bought elsewhere"),
        (11, 17, "contacted", 7, "Wants the Audi Q5 when it clears customs"),
        (12, 25, "negotiating", -4, "Asked for winter tyres in the price"),
    ]
    for cust, car, status, due, note in leads:
        _ins(
            conn,
            db.leads,
            now,
            customer_id=customer_ids[cust],
            car_id=car_ids[car] if car is not None else None,
            status=status,
            follow_up_on=(today + timedelta(days=due)) if due is not None else None,
            notes=note,
        )


def seed_sample(conn: Connection, now: datetime) -> None:
    """Load about 30 sample cars with backdated history. Every row is flagged is_sample."""
    rng = random.Random(20261221)
    supplier_ids = _seed_suppliers(conn, now)
    customer_ids = _seed_customers(conn, now, rng)
    car_ids = [
        _seed_car(conn, now, rng, index, spec, supplier_ids, customer_ids)
        for index, spec in enumerate(CARS)
    ]
    _seed_cancelled_reservation(conn, now, car_ids[24], customer_ids[9])
    _seed_dropped_car(conn, now, rng, supplier_ids[1])
    _seed_shipments(conn, now, car_ids)
    _seed_leads(conn, now, car_ids, customer_ids)

    from app.services.settings import set_value

    set_value(conn, "last_usd_rate", USD_RATE)


def has_real_data(conn: Connection) -> bool:
    return any(
        conn.execute(select(t.c.id).where(t.c.is_sample.is_(False)).limit(1)).first()
        for t in db.DATA_TABLES
    )


def wipe(conn: Connection) -> None:
    for t in db.DATA_TABLES:
        conn.execute(t.delete())
    conn.execute(
        db.settings.delete().where(db.settings.c.key.in_(("stage_limits", "last_usd_rate")))
    )


REFUSAL = (
    "The database holds real records (not sample data), so it was not reset.\n"
    "Make a backup first with: npm run backup\n"
    "Then, if you really want to replace everything, run: npm run seed -- --force"
)
EMPTY_DONE = "The database is now empty and ready for real data."
SAMPLE_DONE = "Sample data loaded."


class SeedRefused(Exception):
    pass


def _uploaded_paths(conn: Connection) -> list[str]:
    rows = conn.execute(select(db.documents.c.car_id, db.documents.c.stored_name))
    return [stored_path(row.car_id, row.stored_name) for row in rows]


def _replace_records(conn: Connection, force: bool, empty: bool, now: datetime) -> list[str]:
    """Returns the paths of the uploaded files that belonged to the replaced records."""
    if has_real_data(conn) and not force:
        raise SeedRefused(REFUSAL)
    paths = _uploaded_paths(conn)
    wipe(conn)
    if not empty:
        seed_sample(conn, now)
    return paths


def _delete_files(store: FileStore, paths: list[str]) -> str:
    try:
        store.delete(paths)
    except FileStoreError as e:
        return f"\nSome of the old uploaded files couldn't be deleted: {e}"
    return ""


def run_seed(
    engine: Engine,
    store: FileStore,
    force: bool = False,
    empty: bool = False,
    now: datetime | None = None,
) -> str:
    with engine.begin() as conn:
        migrate.upgrade_within(conn)
        paths = _replace_records(conn, force, empty, now or company_now())
    return (EMPTY_DONE if empty else SAMPLE_DONE) + _delete_files(store, paths)


def _seed_from_settings(argv: list[str]) -> str:
    settings = config.load_settings()
    engine = db.make_postgres_engine(settings.database_url)
    try:
        print(f"Working on the shared database at {engine.url.host}.")
        return run_seed(
            engine, supabase_file_store(settings), force="--force" in argv, empty="--empty" in argv
        )
    finally:
        engine.dispose()


def main(argv: list[str]) -> int:
    try:
        print(_seed_from_settings(argv))
        return 0
    except (SeedRefused, config.SettingsError) as e:
        print(str(e), file=sys.stderr)
    except SQLAlchemyError as e:
        print(f"The database was not changed: {plain_reason(e)}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
