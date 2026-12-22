"""Document and photo uploads, stored under data/uploads/{car_id}/ with random names."""

import secrets
from collections.abc import Callable
from datetime import datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.engine import Connection

from app import db
from app.errors import Invalid
from app.i18n import t
from app.services.common import get_row

MAX_BYTES = 20 * 1024 * 1024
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


def doc_out(d: dict) -> dict:
    return {
        "id": d["id"],
        "car_id": d["car_id"],
        "kind": d["kind"],
        "original_name": d["original_name"],
        "content_type": d["content_type"],
        "size_bytes": d["size_bytes"],
        "created_at": d["created_at"].isoformat(timespec="seconds"),
        "url": f"/api/documents/{d['id']}/file",
    }


def list_documents(conn: Connection, car_id: int) -> list[dict]:
    get_row(conn, db.cars, car_id, "Car")
    rows = conn.execute(
        select(db.documents)
        .where(db.documents.c.car_id == car_id)
        .order_by(db.documents.c.id.desc())
    )
    return [doc_out(dict(r)) for r in rows.mappings()]


def save_upload(
    conn: Connection,
    uploads: Path,
    car_id: int,
    filename: str,
    content_type: str,
    content: bytes,
    now: datetime,
    on_rollback: list[Callable[[], None]] | None = None,
) -> dict:
    get_row(conn, db.cars, car_id, "Car")
    content_type = (content_type or "").split(";")[0].strip().lower()
    if content_type not in ALLOWED:
        raise Invalid(
            t("This file type can't be uploaded."),
            {"file": t("Upload images, PDFs or office documents.")},
        )
    if len(content) > MAX_BYTES:
        raise Invalid(t("The file is too large."), {"file": t("Files can be up to 20 MB.")})
    if not content:
        raise Invalid(t("The file is empty."), {"file": t("The file is empty.")})
    folder = uploads / str(car_id)
    folder.mkdir(parents=True, exist_ok=True)
    stored = secrets.token_hex(16) + ALLOWED[content_type]
    target = folder / stored
    target.write_bytes(content)
    if on_rollback is not None:
        # If the row is never saved, don't leave the file behind.
        on_rollback.append(lambda: target.unlink(missing_ok=True))
    kind = "photo" if content_type.startswith("image/") else "document"
    name = Path(filename or "file").name[:300] or "file"
    doc_id = db.insert_row(
        conn,
        db.documents,
        car_id=car_id,
        kind=kind,
        original_name=name,
        stored_name=stored,
        content_type=content_type,
        size_bytes=len(content),
        created_at=now,
        updated_at=now,
    )
    return doc_out(get_row(conn, db.documents, doc_id, "Document"))


def file_path(conn: Connection, uploads: Path, doc_id: int) -> tuple[Path, dict]:
    d = get_row(conn, db.documents, doc_id, "Document")
    return uploads / str(d["car_id"]) / d["stored_name"], d


def delete_document(
    conn: Connection, uploads: Path, doc_id: int, after_commit: list[Callable[[], None]]
) -> None:
    """Delete the row now and the file once the deletion is saved, so a failed request loses nothing."""
    path, _ = file_path(conn, uploads, doc_id)
    conn.execute(db.documents.delete().where(db.documents.c.id == doc_id))
    after_commit.append(lambda: path.unlink(missing_ok=True))


def remove_files(uploads: Path, files: list[tuple[int, str]]) -> None:
    for car_id, stored in files:
        (uploads / str(car_id) / stored).unlink(missing_ok=True)
