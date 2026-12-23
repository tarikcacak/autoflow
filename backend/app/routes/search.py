from typing import Annotated

from fastapi import APIRouter, Query

from app.routes.deps import Conn
from app.schemas import LONG_TEXT_LENGTH
from app.services import search

router = APIRouter(tags=["search"])

SearchText = Annotated[str, Query(max_length=LONG_TEXT_LENGTH)]


@router.get("/search")
def find(conn: Conn, q: SearchText = ""):
    return search.search(conn, q)
