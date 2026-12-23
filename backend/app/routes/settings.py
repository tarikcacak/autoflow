from fastapi import APIRouter

from app.routes.deps import Conn, Files, Store
from app.schemas import SettingsIn
from app.services import settings

router = APIRouter(tags=["settings"])


@router.get("/settings")
def get(conn: Conn):
    return settings.get_settings(conn)


@router.patch("/settings")
def update(body: SettingsIn, conn: Conn):
    return settings.update_settings(conn, body.data())


@router.post("/settings/remove-sample-data")
def remove_sample(conn: Conn, store: Store, ops: Files):
    result = settings.remove_sample_data(conn)
    # The files go only once the rows are deleted for good.
    ops.after_commit.append(lambda: store.delete(result["files"]))
    return {"removed": result["removed"], "settings": settings.get_settings(conn)}
