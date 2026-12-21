"""Shared route dependencies: one transaction per request, the clock and paging."""

from collections.abc import Callable, Iterator
from datetime import datetime
from pathlib import Path
from typing import Annotated

from fastapi import Depends, Query, Request
from sqlalchemy.engine import Connection


class FileOps:
    """File changes tied to the request's transaction, since files on disk can't be rolled back.

    - after_commit: run once the database change is saved, for example deleting a file whose row was deleted.
    - on_rollback: run if the request fails, for example removing a file an upload already wrote.
    """

    def __init__(self) -> None:
        self.after_commit: list[Callable[[], None]] = []
        self.on_rollback: list[Callable[[], None]] = []


def _run(steps: list[Callable[[], None]]) -> None:
    for step in steps:
        try:
            step()
        except OSError:
            pass  # a file that can't be removed must not fail a request whose data is already safe


def get_conn(request: Request) -> Iterator[Connection]:
    # Every request runs in one transaction, so writes that change several rows are all-or-nothing.
    # Conn below uses scope="function": the commit happens before the response is sent, so a client's
    # next request always sees this one's changes.
    ops = request.state.file_ops = FileOps()
    try:
        with request.app.state.engine.begin() as conn:
            yield conn
    except BaseException:
        _run(ops.on_rollback)
        raise
    _run(ops.after_commit)



def get_now(request: Request) -> datetime:
    return request.app.state.clock()


def get_uploads(request: Request) -> Path:
    return request.app.state.uploads


Conn = Annotated[Connection, Depends(get_conn, scope="function")]
Now = Annotated[datetime, Depends(get_now)]
Uploads = Annotated[Path, Depends(get_uploads)]


def get_file_ops(request: Request, _conn: Conn) -> FileOps:
    # Depends on Conn so the transaction (and its FileOps) exists first. FastAPI reuses the same Conn.
    return request.state.file_ops


Files = Annotated[FileOps, Depends(get_file_ops)]
PageNo = Annotated[int, Query(alias="page", ge=1)]
PageSize = Annotated[int, Query(ge=1, le=500)]
Order = Annotated[str, Query(pattern="^(asc|desc)$")]
