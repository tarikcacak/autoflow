from fastapi import APIRouter

from app.routes.deps import Conn, Now
from app.services.dashboard import dashboard

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard")
def get_dashboard(conn: Conn, now: Now):
    return dashboard(conn, now)
