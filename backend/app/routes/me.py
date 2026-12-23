from fastapi import APIRouter

from app.routes.deps import Conn, CurrentIdentity, Now
from app.services import users

router = APIRouter(tags=["people"])


@router.get("/me")
def get(conn: Conn, now: Now, identity: CurrentIdentity):
    return users.me_out(users.save_person(conn, identity, now))
