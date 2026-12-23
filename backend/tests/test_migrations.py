from io import StringIO

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import MetaData, String, event, func, inspect, select
from sqlalchemy.exc import IntegrityError

from app import db, migrate, schemas, seed
from tests.conftest import NOW, make_app

BEFORE_PEOPLE = "0001"
AUTHORED_TABLES = (
    db.suppliers,
    db.customers,
    db.cars,
    db.stage_events,
    db.costs,
    db.sales,
    db.leads,
    db.shipments,
    db.documents,
)
VIN = "WVWZZZ1KZAW000001"
ACTIVE_VIN_CONDITION = "WHERE status != 'dropped' AND vin IS NOT NULL"
OPEN_SALE_CONDITION = "WHERE status != 'cancelled'"
TABLE_OF_BODY = {
    schemas.CarCreate: db.cars,
    schemas.CarUpdate: db.cars,
    schemas.CostIn: db.costs,
    schemas.CostUpdate: db.costs,
    schemas.CustomerIn: db.customers,
    schemas.LeadIn: db.leads,
    schemas.ShipmentIn: db.shipments,
    schemas.SupplierIn: db.suppliers,
}
CHECKED_BY_THE_SERVICES = {"vin", "fuel", "category", "kind", "status", "mode", "stage"}
LIMIT_BY_TYPE = {"string": "maxLength", "integer": "maximum"}


@pytest.fixture
def old_engine(tmp_path):
    engine = db.make_engine(tmp_path / "old.db")
    _migrate(engine, command.upgrade, BEFORE_PEOPLE)
    yield engine
    engine.dispose()


def _migrate(engine, step, revision: str) -> None:
    cfg = migrate.alembic_config()
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        step(cfg, revision)


def _sql_for(url: str) -> str:
    cfg = migrate.alembic_config()
    cfg.output_buffer = StringIO()
    cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(cfg, "head", sql=True)
    return cfg.output_buffer.getvalue()


def _count(engine, table) -> int:
    with engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(table)).scalar_one()


def _start_app(engine):
    return make_app(engine, seed_if_new=True)


def _add_old_rows(engine) -> None:
    old = MetaData()
    old.reflect(engine)
    row = {"created_at": NOW, "updated_at": NOW, "is_sample": False}
    car = {"make": "Audi", "model": "A4", "stage": "sourcing", "status": "active"}
    cost = {"category": "purchase", "amount_cents": 100, "currency": "EUR", "rate_to_eur": "1"}
    with engine.begin() as conn:
        car_id = db.insert_row(conn, old.tables["cars"], **row, **car, stage_entered_at=NOW)
        db.insert_row(conn, old.tables["costs"], **row, **cost, car_id=car_id)


def _add_car(conn, **values) -> int:
    return db.insert_row(conn, db.cars, make="VW", model="Golf", vin=VIN, **values)


def test_an_existing_database_upgrades_and_keeps_its_rows(old_engine):
    _add_old_rows(old_engine)
    migrate.upgrade(old_engine)
    with old_engine.connect() as conn:
        car = conn.execute(select(db.cars)).mappings().one()
        cost = conn.execute(select(db.costs)).mappings().one()
    assert (car["make"], car["created_by"], car["updated_by"]) == ("Audi", None, None)
    assert (cost["car_id"], cost["created_by"]) == (car["id"], None)


def test_the_migrations_build_the_tables_the_app_uses(engine):
    with engine.connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn), db.metadata) == []


@pytest.mark.parametrize("table", AUTHORED_TABLES, ids=lambda table: table.name)
def test_every_record_points_at_the_people_who_added_and_changed_it(engine, table):
    keys = inspect(engine).get_foreign_keys(table.name)
    to_users = {
        key["constrained_columns"][0] for key in keys if key["referred_table"] == db.users.name
    }
    assert to_users == {"created_by", "updated_by"}


def test_the_people_migration_can_be_undone(old_engine):
    before = inspect(old_engine).get_table_names()
    migrate.upgrade(old_engine)
    _migrate(old_engine, command.downgrade, BEFORE_PEOPLE)
    after = inspect(old_engine)
    assert after.get_table_names() == before
    assert "created_by" not in {column["name"] for column in after.get_columns(db.cars.name)}


@pytest.mark.parametrize("url", ["sqlite://", "postgresql+psycopg://"])
def test_both_unique_indexes_keep_their_conditions(url):
    sql = _sql_for(url)
    assert f"uq_cars_vin_active ON cars (vin) {ACTIVE_VIN_CONDITION}" in sql
    assert f"uq_sales_car_open ON sales (car_id) {OPEN_SALE_CONDITION}" in sql


def test_a_dropped_cars_vin_can_be_used_again(engine):
    with engine.begin() as conn:
        _add_car(conn, status="dropped")
        _add_car(conn)
    with pytest.raises(IntegrityError), engine.begin() as conn:
        _add_car(conn)


def test_a_cancelled_sale_leaves_room_for_another(engine):
    with engine.begin() as conn:
        car_id = _add_car(conn)
        db.insert_row(conn, db.sales, car_id=car_id, status="cancelled")
        db.insert_row(conn, db.sales, car_id=car_id, status="reserved")
    with pytest.raises(IntegrityError), engine.begin() as conn:
        db.insert_row(conn, db.sales, car_id=car_id, status="sold")


def test_a_database_emptied_on_purpose_stays_empty_after_a_restart(tmp_path):
    engine = db.make_engine(tmp_path / "new.db")
    _start_app(engine)
    assert _count(engine, db.cars) > 0
    with engine.begin() as conn:
        for table in db.DATA_TABLES:
            conn.execute(table.delete())
    _start_app(engine)
    assert _count(engine, db.cars) == 0
    engine.dispose()


@pytest.fixture
def transactional_engine(tmp_path):
    engine = db.make_engine(tmp_path / "new.db")

    @event.listens_for(engine, "connect")
    def leave_transactions_to_us(dbapi_conn, _record):
        dbapi_conn.isolation_level = None

    @event.listens_for(engine, "begin")
    def begin(conn):
        conn.exec_driver_sql("BEGIN")

    yield engine
    engine.dispose()


def test_a_failed_seed_leaves_the_database_new(transactional_engine, monkeypatch):
    def fail(conn, now):
        raise RuntimeError("the seed failed")

    with monkeypatch.context() as failing:
        failing.setattr(seed, "seed_sample", fail)
        with pytest.raises(RuntimeError):
            _start_app(transactional_engine)
    assert inspect(transactional_engine).get_table_names() == []
    _start_app(transactional_engine)
    assert _count(transactional_engine, db.cars) > 0


def test_a_passing_update_leaves_the_last_change_alone(engine):
    with engine.begin() as conn:
        car_id = _add_car(conn, created_at=NOW, updated_at=NOW)
        conn.execute(db.cars.update().values(is_sample=True))
        car = conn.execute(select(db.cars).where(db.cars.c.id == car_id)).mappings().one()
    assert car["updated_at"] == NOW


def test_sqlite_ignores_case_in_letters_outside_english(engine):
    with engine.begin() as conn:
        db.insert_row(conn, db.customers, name="ŠEJLA ÖZIL NUÑO")
        for typed in ("šejla", "özil", "NUñO"):
            found = select(db.customers.c.name).where(db.customers.c.name.ilike(f"%{typed}%"))
            assert conn.execute(found).first(), typed
        assert conn.execute(select(func.lower(None))).scalar_one() is None


def _limits(body) -> dict[str, dict]:
    fields = body.model_json_schema()["properties"].items()
    return {name: field.get("anyOf", [field])[0] for name, field in fields}


@pytest.mark.parametrize("body", schemas.Body.__subclasses__(), ids=lambda body: body.__name__)
def test_every_text_and_number_sent_has_a_limit(body):
    unlimited = [
        name
        for name, field in _limits(body).items()
        if not {"enum", "format"} & field.keys()
        and field.get("type") in LIMIT_BY_TYPE
        and LIMIT_BY_TYPE[field["type"]] not in field
    ]
    assert unlimited == []


def _column_length(table, name: str) -> float:
    column_type = table.c[name].type
    return (isinstance(column_type, String) and column_type.length) or float("inf")


@pytest.mark.parametrize("body", TABLE_OF_BODY, ids=lambda body: body.__name__)
def test_every_text_sent_fits_its_column(body):
    table = TABLE_OF_BODY[body]
    too_long = [
        name
        for name, field in _limits(body).items()
        if name in table.c
        and name not in CHECKED_BY_THE_SERVICES
        and field.get("maxLength", 0) > _column_length(table, name)
    ]
    assert too_long == []
