"""Shared route dependencies: one transaction per request, the clock and paging."""

from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Query, Request
from sqlalchemy.engine import Connection


def get_conn(request: Request) -> Iterator[Connection]:
    # Every request runs in one transaction, so writes that change several rows are all-or-nothing.
    # Conn below uses scope="function": the commit happens before the response is sent, so a client's
    # next request always sees this one's changes.
    with request.app.state.engine.begin() as conn:
        yield conn


def get_now(request: Request) -> datetime:
    return request.app.state.clock()


def get_uploads(request: Request) -> Path:
    return request.app.state.uploads


Conn = Annotated[Connection, Depends(get_conn, scope="function")]
Now = Annotated[datetime, Depends(get_now)]
Uploads = Annotated[Path, Depends(get_uploads)]
PageNo = Annotated[int, Query(alias="page", ge=1)]
PageSize = Annotated[int, Query(ge=1, le=500)]
Order = Annotated[str, Query(pattern="^(asc|desc)$")]
