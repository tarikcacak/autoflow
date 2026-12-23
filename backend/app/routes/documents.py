from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.engine import Engine
from starlette.concurrency import run_in_threadpool

from app import files
from app.errors import NotFound
from app.i18n import t
from app.routes.deps import Conn, CurrentStamp, Files, Store
from app.schemas import WholeNumber
from app.storage import FileMissing

router = APIRouter(tags=["documents"])

PDF_TYPE = "application/pdf"


def _content_disposition(document: dict) -> str:
    content_type = document["content_type"]
    opens_in_browser = content_type.startswith("image/") or content_type == PDF_TYPE
    placement = "inline" if opens_in_browser else "attachment"
    return f"{placement}; filename*=utf-8''{quote(document['original_name'], safe='')}"


@router.get("/cars/{car_id}/documents")
def list_documents(car_id: WholeNumber, conn: Conn):
    return files.list_documents(conn, car_id)


@router.post("/cars/{car_id}/documents", status_code=201)
def upload(
    car_id: WholeNumber,
    conn: Conn,
    stamp: CurrentStamp,
    store: Store,
    ops: Files,
    file: Annotated[UploadFile, File()],
):
    sent = files.Upload(file.filename, file.content_type, file.file.read(files.MAX_BYTES + 1))
    return files.save_upload(conn, store, car_id, sent, stamp, ops.on_rollback)


def _find_in_own_transaction(engine: Engine, doc_id: WholeNumber) -> tuple[str, dict]:
    with engine.begin() as conn:
        return files.find_document(conn, doc_id)


async def _document_file(doc_id: WholeNumber, request: Request) -> tuple[str, dict]:
    async with request.app.state.database_slots:
        return await run_in_threadpool(_find_in_own_transaction, request.app.state.engine, doc_id)


DocumentFile = Annotated[tuple[str, dict], Depends(_document_file)]


@router.get("/documents/{doc_id}/file")
def get_file(found: DocumentFile, store: Store):
    path, document = found
    try:
        content = store.stream(path)
    except FileMissing:
        raise NotFound(t("The file is missing from the file storage.")) from None
    return StreamingResponse(
        content,
        media_type=document["content_type"],
        headers={"Content-Disposition": _content_disposition(document)},
    )


@router.delete("/documents/{doc_id}", status_code=204)
def delete(doc_id: WholeNumber, conn: Conn, store: Store, ops: Files):
    files.delete_document(conn, store, doc_id, ops.after_commit)
