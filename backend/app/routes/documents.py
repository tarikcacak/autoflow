from typing import Annotated

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import FileResponse

from app import files
from app.errors import NotFound
from app.i18n import t
from app.routes.deps import Conn, Files, Now, Uploads

router = APIRouter(tags=["documents"])


@router.get("/cars/{car_id}/documents")
def list_documents(car_id: int, conn: Conn):
    return files.list_documents(conn, car_id)


@router.post("/cars/{car_id}/documents", status_code=201)
async def upload(
    car_id: int,
    conn: Conn,
    now: Now,
    uploads: Uploads,
    ops: Files,
    file: Annotated[UploadFile, File()],
):
    content = await file.read(files.MAX_BYTES + 1)
    return files.save_upload(
        conn,
        uploads,
        car_id,
        file.filename or "file",
        file.content_type or "",
        content,
        now,
        on_rollback=ops.on_rollback,
    )


@router.get("/documents/{doc_id}/file")
def get_file(doc_id: int, conn: Conn, uploads: Uploads):
    path, d = files.file_path(conn, uploads, doc_id)
    if not path.exists():
        raise NotFound(t("The file is missing from the uploads folder."))
    disposition = (
        "inline"
        if d["content_type"].startswith("image/") or d["content_type"] == "application/pdf"
        else "attachment"
    )
    return FileResponse(
        path,
        media_type=d["content_type"],
        filename=d["original_name"],
        content_disposition_type=disposition,
    )


@router.delete("/documents/{doc_id}", status_code=204)
def delete(doc_id: int, conn: Conn, uploads: Uploads, ops: Files):
    files.delete_document(conn, uploads, doc_id, ops.after_commit)
