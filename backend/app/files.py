"""Document and photo uploads, kept in the file store in a folder per car, with random names."""

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import t
from app.services.common import get_row
from app.services.users import People, authorship, people_by_id
from app.stamp import Stamp
from app.storage import FileStore, stored_path

MAX_BYTES = 20 * 1024 * 1024
MAX_NAME_LENGTH = 300
DEFAULT_NAME = "file"
RANDOM_NAME_BYTES = 16
ALLOWED = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/heic": ".heic",
    "application/pdf": ".pdf",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.oasis.opendocument.text": ".odt",
    "application/vnd.oasis.opendocument.spreadsheet": ".ods",
    "text/plain": ".txt",
    "text/csv": ".csv",
}


@dataclass(frozen=True)
class Upload:
    name: str | None
    content_type: str | None
    content: bytes


def doc_out(d: dict, people: People) -> dict:
    return {
        "id": d["id"],
        "car_id": d["car_id"],
        "kind": d["kind"],
        "original_name": d["original_name"],
        "content_type": d["content_type"],
        "size_bytes": d["size_bytes"],
        "url": f"/api/documents/{d['id']}/file",
        **authorship(d, people),
    }


def list_documents(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    rows = conn.execute(
        select(db.documents)
        .where(db.documents.c.car_id == car_id)
        .order_by(db.documents.c.id.desc())
    )
    people = people_by_id(conn)
    return [doc_out(dict(r), people) for r in rows.mappings()]


def _allowed_content_type(content_type: str | None) -> str:
    plain_type = (content_type or "").split(";")[0].strip().lower()
    if plain_type not in ALLOWED:
        raise Invalid(
            t("This file type can't be uploaded."),
            {"file": t("Upload images, PDFs or office documents.")},
        )
    return plain_type


def _check_size(content: bytes) -> None:
    if len(content) > MAX_BYTES:
        raise Invalid(t("The file is too large."), {"file": t("Files can be up to 20 MB.")})
    if not content:
        raise Invalid(t("The file is empty."), {"file": t("The file is empty.")})


def _original_name(name: str | None) -> str:
    return Path(name or DEFAULT_NAME).name[:MAX_NAME_LENGTH] or DEFAULT_NAME


def save_upload(
    conn: Connection,
    store: FileStore,
    car_id: int,
    upload: Upload,
    stamp: Stamp,
    on_rollback: list[Callable[[], None]],
) -> dict:
    get_row(conn, db.cars, car_id, "Car")
    content_type = _allowed_content_type(upload.content_type)
    _check_size(upload.content)
    stored_name = secrets.token_hex(RANDOM_NAME_BYTES) + ALLOWED[content_type]
    path = stored_path(car_id, stored_name)
    on_rollback.append(lambda: store.delete([path]))
    store.save(path, upload.content, content_type)
    doc_id = db.insert_row(
        conn,
        db.documents,
        car_id=car_id,
        kind="photo" if content_type.startswith("image/") else "document",
        original_name=_original_name(upload.name),
        stored_name=stored_name,
        content_type=content_type,
        size_bytes=len(upload.content),
        **stamp.added(),
    )
    return doc_out(get_row(conn, db.documents, doc_id, "Document"), people_by_id(conn))


def find_document(conn: Connection, doc_id: int) -> tuple[str, dict]:
    d = get_row(conn, db.documents, doc_id, "Document")
    return stored_path(d["car_id"], d["stored_name"]), d


def delete_document(
    conn: Connection, store: FileStore, doc_id: int, after_commit: list[Callable[[], None]]
) -> None:
    """Delete the row now and the file once the deletion is saved, so a failed request loses nothing."""
    path, _ = find_document(conn, doc_id)
    conn.execute(db.documents.delete().where(db.documents.c.id == doc_id))
    after_commit.append(lambda: store.delete([path]))
