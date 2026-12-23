from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace
from datetime import timedelta

import pytest
from sqlalchemy import func, select

from app import db
from app.auth import InvalidToken, bearer_token
from app.routes.deps import CurrentStamp
from app.schemas import CustomerIn
from app.services import users
from app.stamp import Stamp
from tests.conftest import ANA, MARKO, NOW, authorization, client_for, make_app

LATER = NOW + timedelta(days=1)
STAMP_PATH = "/api/test-stamp"
AT_ONCE = 8


@dataclass
class InitialsCase:
    name: str | None
    email: str
    initials: str


INITIALS_CASES = [
    InitialsCase("Ana Kovač", "x@autoflow.example", "AK"),
    InitialsCase("ana maria kovač", "x@autoflow.example", "AK"),
    InitialsCase("Šejla", "x@autoflow.example", "Š"),
    InitialsCase(None, "marko.ilic@autoflow.example", "MI"),
    InitialsCase("  ", "marko-ivan_ilic@autoflow.example", "MI"),
    InitialsCase(None, "marko@autoflow.example", "M"),
    InitialsCase(None, ".marko.@autoflow.example", "M"),
]


@pytest.mark.parametrize("case", INITIALS_CASES, ids=lambda case: case.name or case.email)
def test_initials(case):
    assert users.initials(case.name, case.email) == case.initials


def _save(engine, person, now=NOW) -> dict:
    with engine.begin() as conn:
        return users.save_person(conn, person, now)


def _count_people(engine) -> int:
    with engine.connect() as conn:
        return conn.execute(select(func.count()).select_from(db.users)).scalar_one()


def test_first_use_adds_the_person_once(engine):
    added = _save(engine, ANA)
    again = _save(engine, ANA, LATER)
    assert added == again
    assert (added["auth_id"], added["email"], added["name"]) == (ANA.auth_id, ANA.email, ANA.name)
    assert _count_people(engine) == 1


def test_a_new_name_or_email_updates_the_person(engine):
    added = _save(engine, ANA)
    renamed = _save(engine, replace(ANA, name="Ana Babić", email="ana@autoflow.example"), LATER)
    assert (renamed["id"], renamed["name"]) == (added["id"], "Ana Babić")
    assert renamed["email"] == "ana@autoflow.example"
    assert (renamed["created_at"], renamed["updated_at"]) == (NOW, LATER)
    assert _count_people(engine) == 1


def test_two_first_requests_at_once_add_one_person(engine):
    with ThreadPoolExecutor(AT_ONCE) as pool:
        saved = list(pool.map(lambda _: _save(engine, ANA)["id"], range(AT_ONCE)))
    assert len(set(saved)) == 1
    assert _count_people(engine) == 1


def test_a_person_added_in_between_is_updated_instead(engine, monkeypatch):
    first = _save(engine, ANA)
    monkeypatch.setattr(users, "_find_person", lambda conn, auth_id: None)
    second = _save(engine, replace(ANA, name="Ana Babić"), LATER)
    assert (second["id"], second["name"]) == (first["id"], "Ana Babić")


def test_a_record_names_who_added_and_who_last_changed_it(engine):
    ana = _save(engine, ANA)
    nameless = _save(engine, replace(MARKO, name=None))
    with engine.begin() as conn:
        added = Stamp(ana["id"], NOW).added()
        customer_id = db.insert_row(conn, db.customers, name="Lejla", **added)
        changed = Stamp(nameless["id"], LATER).changed()
        conn.execute(db.customers.update().values(**changed))
        query = select(db.customers).where(db.customers.c.id == customer_id)
        record = conn.execute(query).mappings().one()
        assert users.authorship(record, users.people_by_id(conn)) == {
            "created_by": {"id": ana["id"], "name": "Ana Kovač"},
            "updated_by": {"id": nameless["id"], "name": MARKO.email},
            "created_at": "2026-12-21T10:00:00",
            "updated_at": "2026-12-22T10:00:00",
        }


def test_sample_data_has_no_person(engine):
    with engine.begin() as conn:
        db.insert_row(conn, db.customers, name="Sample", created_at=NOW, updated_at=NOW)
        record = conn.execute(select(db.customers)).mappings().one()
        shown = users.authorship(record, users.people_by_id(conn))
    assert (shown["created_by"], shown["updated_by"]) == (None, None)


def test_authors_sent_in_a_request_are_ignored():
    sent = {"name": "Lejla", "created_by": 7, "updated_by": {"id": 7}}
    assert CustomerIn.model_validate(sent).data() == {"name": "Lejla"}


@pytest.fixture
def stamp_app(engine):
    app = make_app(engine)

    @app.post(STAMP_PATH)
    def show_stamp(stamp: CurrentStamp):
        return {"user_id": stamp.user_id, "now": stamp.now}

    return app


def test_the_stamp_follows_the_signed_in_person(stamp_app, engine):
    with client_for(stamp_app, ANA) as ana, client_for(stamp_app, MARKO) as marko:
        stamps = [person.post(STAMP_PATH).json() for person in (ana, marko, ana)]
    assert stamps[0] == stamps[2]
    assert stamps[0]["user_id"] != stamps[1]["user_id"]
    assert stamps[0]["now"] == NOW.isoformat()
    assert _count_people(engine) == 2


def test_me_shows_the_signed_in_person(client, marko):
    ana = client.get("/api/me").json()
    assert ana == {"id": ana["id"], "name": ANA.name, "email": ANA.email, "initials": "AK"}
    assert marko.get("/api/me").json()["initials"] == "MI"


def test_me_has_no_name_without_a_display_name(engine):
    app = make_app(engine, token_checker=lambda token: replace(MARKO, name=None))
    me = client_for(app).get("/api/me").json()
    assert (me["name"], me["email"], me["initials"]) == (None, MARKO.email, "MI")


def test_the_token_is_read_whatever_the_case_of_bearer():
    token = authorization(ANA)["Authorization"].removeprefix("Bearer ")
    assert bearer_token(f"bearer {token}") == token
    with pytest.raises(InvalidToken):
        bearer_token(None)
