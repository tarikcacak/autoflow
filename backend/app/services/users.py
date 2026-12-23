import re
from collections.abc import Mapping
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.engine import Connection

from app import db
from app.auth import Identity

EMAIL_WORD_SEPARATORS = re.compile(r"[.\-_]+")
UPSERTS = {"postgresql": postgresql.insert, "sqlite": sqlite.insert}

People = dict[int, dict]


def _details(identity: Identity) -> dict[str, str | None]:
    return {"email": identity.email, "name": (identity.name or "").strip() or None}


def _find_person(conn: Connection, auth_id: str) -> dict | None:
    row = conn.execute(select(db.users).where(db.users.c.auth_id == auth_id)).mappings().first()
    return dict(row) if row else None


def _is_up_to_date(person: dict, details: dict[str, str | None]) -> bool:
    return all(person[field] == value for field, value in details.items())


def _add_or_update_person(
    conn: Connection, auth_id: str, details: dict[str, str | None], now: datetime
) -> dict:
    added = UPSERTS[conn.dialect.name](db.users).values(
        auth_id=auth_id, **details, created_at=now, updated_at=now
    )
    saved = added.on_conflict_do_update(
        index_elements=[db.users.c.auth_id], set_={**details, "updated_at": now}
    ).returning(db.users)
    return dict(conn.execute(saved).mappings().one())


def save_person(conn: Connection, identity: Identity, now: datetime) -> dict:
    details = _details(identity)
    person = _find_person(conn, identity.auth_id)
    if person and _is_up_to_date(person, details):
        return person
    return _add_or_update_person(conn, identity.auth_id, details, now)


def initials(name: str | None, email: str) -> str:
    words = (name or "").split() or EMAIL_WORD_SEPARATORS.split(email.partition("@")[0])
    letters = [word[0].upper() for word in words if word]
    return "".join(letters if len(letters) < 2 else (letters[0], letters[-1]))


def me_out(person: Mapping) -> dict:
    return {
        "id": person["id"],
        "name": person["name"],
        "email": person["email"],
        "initials": initials(person["name"], person["email"]),
    }


def person_out(person: Mapping) -> dict:
    return {"id": person["id"], "name": person["name"] or person["email"]}


def people_by_id(conn: Connection) -> People:
    return {row["id"]: person_out(row) for row in conn.execute(select(db.users)).mappings()}


def authorship(record: Mapping, people: People) -> dict:
    return {
        "created_by": people.get(record["created_by"]),
        "updated_by": people.get(record["updated_by"]),
        "created_at": record["created_at"].isoformat(timespec="seconds"),
        "updated_at": record["updated_at"].isoformat(timespec="seconds"),
    }
