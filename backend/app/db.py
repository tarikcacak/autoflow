"""SQLAlchemy Core tables and the database engine.

Schema changes go through Alembic (backend/migrations). Never drop and reseed real data.
"""

from pathlib import Path

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    UniqueConstraint,
    create_engine,
    event,
)
from sqlalchemy.engine import Connection, Engine

from app.clock import company_now

metadata = MetaData(
    naming_convention={
        "ix": "ix_%(column_0_label)s",
        "uq": "uq_%(table_name)s_%(column_0_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
        "pk": "pk_%(table_name)s",
    }
)


def _common() -> list[Column]:
    return [
        Column("id", Integer, primary_key=True),
        Column("created_at", DateTime, nullable=False, default=company_now),
        Column("updated_at", DateTime, nullable=False, default=company_now),
        Column("is_sample", Boolean, nullable=False, default=False),
    ]


def _authors() -> list[Column]:
    return [
        Column("created_by", Integer, ForeignKey("users.id")),
        Column("updated_by", Integer, ForeignKey("users.id")),
    ]


users = Table(
    "users",
    metadata,
    *_common(),
    Column("auth_id", String(100), nullable=False, unique=True),
    Column("email", Text, nullable=False),
    Column("name", Text),
)

suppliers = Table(
    "suppliers",
    metadata,
    *_common(),
    *_authors(),
    Column("name", String(200), nullable=False),
    Column("kind", String(20), nullable=False),  # auction, dealer, private
    Column("country", String(100)),
    Column("contact_name", String(200)),
    Column("phone", String(50)),
    Column("email", String(200)),
    Column("notes", Text),
)

customers = Table(
    "customers",
    metadata,
    *_common(),
    *_authors(),
    Column("name", String(200), nullable=False),
    Column("phone", String(50)),
    Column("email", String(200)),
    Column("city", String(100)),
    Column("notes", Text),
)

cars = Table(
    "cars",
    metadata,
    *_common(),
    *_authors(),
    Column("vin", String(17)),
    Column("make", String(100), nullable=False),
    Column("model", String(100), nullable=False),
    Column("year", Integer),
    Column("mileage_km", Integer),
    Column("fuel", String(20)),  # petrol, diesel, hybrid, electric, lpg, other
    Column("color", String(50)),
    Column("location", String(200)),
    Column("supplier_id", Integer, ForeignKey("suppliers.id")),
    Column("asking_price_cents", Integer),
    Column("asking_price_currency", String(3)),
    Column("stage", String(30), nullable=False, default="sourcing"),
    Column("stage_entered_at", DateTime, nullable=False, default=company_now),
    Column("status", String(20), nullable=False, default="active"),  # active, dropped
    Column("dropped_reason", Text),
    Column("notes", Text),
)
_has_active_vin = (cars.c.status != "dropped") & cars.c.vin.isnot(None)
# A VIN is unique among cars that have not been dropped.
Index(
    "uq_cars_vin_active",
    cars.c.vin,
    unique=True,
    sqlite_where=_has_active_vin,
    postgresql_where=_has_active_vin,
)

stage_events = Table(
    "stage_events",
    metadata,
    *_common(),
    *_authors(),
    Column("car_id", Integer, ForeignKey("cars.id"), nullable=False, index=True),
    Column("from_stage", String(30)),
    Column("to_stage", String(30)),
    Column("kind", String(20), nullable=False),  # move, cancel, drop, restore
    Column("note", Text),
    Column("shipment_id", Integer, ForeignKey("shipments.id")),
    Column("at", DateTime, nullable=False, default=company_now),
)

costs = Table(
    "costs",
    metadata,
    *_common(),
    *_authors(),
    Column("car_id", Integer, ForeignKey("cars.id"), nullable=False, index=True),
    Column("category", String(20), nullable=False),
    Column("description", Text),
    Column("amount_cents", Integer, nullable=False),
    Column("currency", String(3), nullable=False),
    Column("rate_to_eur", String(20), nullable=False),
    Column("vat_reclaimable", Boolean),
    Column("incurred_on", Date),
)

sales = Table(
    "sales",
    metadata,
    *_common(),
    *_authors(),
    Column("car_id", Integer, ForeignKey("cars.id"), nullable=False, index=True),
    Column("customer_id", Integer, ForeignKey("customers.id")),
    Column("status", String(20), nullable=False),  # reserved, sold, cancelled
    Column("deposit_cents", Integer),
    Column("deposit_currency", String(3)),
    Column("deposit_rate", String(20)),
    Column("reserved_on", Date),
    Column("sale_price_cents", Integer),
    Column("sale_price_currency", String(3)),
    Column("sale_price_rate", String(20)),
    Column("sale_vat_cents", Integer),
    Column("sold_on", Date),
    Column("delivered_on", Date),
    Column("cancelled_on", Date),
    Column("deposit_outcome", String(20)),  # kept, refunded
    Column("notes", Text),
)
_is_open_sale = sales.c.status != "cancelled"
# Each car has at most one sale that is not cancelled.
Index(
    "uq_sales_car_open",
    sales.c.car_id,
    unique=True,
    sqlite_where=_is_open_sale,
    postgresql_where=_is_open_sale,
)

leads = Table(
    "leads",
    metadata,
    *_common(),
    *_authors(),
    Column("customer_id", Integer, ForeignKey("customers.id"), nullable=False),
    Column("car_id", Integer, ForeignKey("cars.id")),
    Column("status", String(20), nullable=False, default="new"),
    Column("follow_up_on", Date),
    Column("notes", Text),
)

shipments = Table(
    "shipments",
    metadata,
    *_common(),
    *_authors(),
    Column("reference", String(50), nullable=False, unique=True),
    Column("mode", String(20), nullable=False),  # truck, container
    Column("carrier", String(200)),
    Column("tracking_number", String(100)),
    Column("origin", String(200)),
    Column("destination", String(200)),
    Column("departed_on", Date),
    Column("expected_arrival_on", Date),
    Column("arrived_on", Date),
    Column("stage", String(30), nullable=False, default="awaiting_pickup"),
    Column("notes", Text),
)

shipment_cars = Table(
    "shipment_cars",
    metadata,
    *_common(),
    Column("shipment_id", Integer, ForeignKey("shipments.id"), nullable=False),
    Column("car_id", Integer, ForeignKey("cars.id"), nullable=False, index=True),
    UniqueConstraint("shipment_id", "car_id", name="uq_shipment_cars_pair"),
)

documents = Table(
    "documents",
    metadata,
    *_common(),
    *_authors(),
    Column("car_id", Integer, ForeignKey("cars.id"), nullable=False, index=True),
    Column("kind", String(20), nullable=False),  # photo, document
    Column("original_name", String(300), nullable=False),
    Column("stored_name", String(100), nullable=False),
    Column("content_type", String(100), nullable=False),
    Column("size_bytes", Integer, nullable=False),
)

settings = Table(
    "settings",
    metadata,
    *_common(),
    Column("key", String(50), nullable=False, unique=True),
    Column("value", JSON),
)

# Tables that hold company records, children first (safe delete order).
DATA_TABLES = [
    stage_events,
    costs,
    documents,
    shipment_cars,
    leads,
    sales,
    cars,
    shipments,
    customers,
    suppliers,
]


SCHEMA = "autoflow"
POSTGRES = "postgresql"
POOL_SIZE = 5
POOL_OVERFLOW = 5
MAX_CONNECTIONS = POOL_SIZE + POOL_OVERFLOW
CONNECT_TIMEOUT_SECONDS = 10


def is_postgres(conn: Connection) -> bool:
    return conn.dialect.name == POSTGRES


def _use_schema(dbapi_conn, _record) -> None:
    dbapi_conn.autocommit = True
    with dbapi_conn.cursor() as cursor:
        cursor.execute(f"SET search_path TO {SCHEMA}")
    dbapi_conn.autocommit = False


def make_postgres_engine(url: str) -> Engine:
    engine = create_engine(
        url,
        pool_size=POOL_SIZE,
        max_overflow=POOL_OVERFLOW,
        pool_pre_ping=True,
        hide_parameters=True,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
    event.listen(engine, "connect", _use_schema, insert=True)
    return engine


def _lowercase(value: object) -> str | None:
    return None if value is None else str(value).lower()


def make_engine(path: Path) -> Engine:
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(f"sqlite:///{path}", future=True)

    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()
        dbapi_conn.create_function("lower", 1, _lowercase, deterministic=True)

    return engine


def insert_row(conn: Connection, table: Table, **values) -> int:
    return conn.execute(table.insert().values(**values).returning(table.c.id)).scalar_one()
