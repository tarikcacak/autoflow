from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, File, Response, UploadFile

from app import files
from app.errors import NotFound
from app.i18n import t
from app.routes.deps import Conn, CurrentStamp, Files, Store
from app.storage import FileMissing

router = APIRouter(tags=["documents"])

PDF_TYPE = "application/pdf"


def _content_disposition(document: dict) -> str:
    content_type = document["content_type"]
    opens_in_browser = content_type.startswith("image/") or content_type == PDF_TYPE
    placement = "inline" if opens_in_browser else "attachment"
    return f"{placement}; filename*=utf-8''{quote(document['original_name'], safe='')}"


@router.get("/cars/{car_id}/documents")
def list_documents(car_id: int, conn: Conn):
    return files.list_documents(conn, car_id)


@router.post("/cars/{car_id}/documents", status_code=201)
def upload(
    car_id: int,
    conn: Conn,
    stamp: CurrentStamp,
    store: Store,
    ops: Files,
    file: Annotated[UploadFile, File()],
):
    sent = files.Upload(file.filename, file.content_type, file.file.read(files.MAX_BYTES + 1))
    return files.save_upload(conn, store, car_id, sent, stamp, ops.on_rollback)


@router.get("/documents/{doc_id}/file")
def get_file(doc_id: int, conn: Conn, store: Store):
    path, document = files.find_document(conn, doc_id)
    try:
        content = store.read(path)
    except FileMissing:
        raise NotFound(t("The file is missing from the file storage.")) from None
    return Response(
        content,
        media_type=document["content_type"],
        headers={"Content-Disposition": _content_disposition(document)},
    )


@router.delete("/documents/{doc_id}", status_code=204)
def delete(doc_id: int, conn: Conn, store: Store, ops: Files):
    files.delete_document(conn, store, doc_id, ops.after_commit)
