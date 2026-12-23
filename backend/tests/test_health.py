import pytest
from sqlalchemy.exc import IntegrityError

from app.db import insert_row, leads, shipments
from app.routes.deps import Conn
from app.storage import FileStoreError


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "app": "AutoFlow"}


def test_the_front_page_and_unknown_pages_need_no_sign_in(signed_out):
    for path in ("/", "/cars/7", "/apiary"):
        assert signed_out.get(path).status_code != 401


def test_a_uniqueness_clash_is_a_conflict(app, client):
    @app.post("/api/test-clash")
    def clash(conn: Conn):
        for _ in range(2):
            insert_row(conn, shipments, reference="TR-1", mode="truck")

    answer = client.post("/api/test-clash")
    assert answer.status_code == 409
    assert answer.json()["error"]["code"] == "clash"
    assert client.get("/api/shipments").json()["total"] == 0


def test_another_broken_database_rule_is_not_called_a_clash(app, client):
    @app.post("/api/test-broken")
    def broken(conn: Conn):
        insert_row(conn, leads, customer_id=999)

    with pytest.raises(IntegrityError):
        client.post("/api/test-broken")


def test_files_that_cant_be_reached_give_503(app, client):
    @app.post("/api/test-files")
    def unreachable():
        raise FileStoreError

    answer = client.post("/api/test-files")
    assert answer.status_code == 503
    assert answer.json()["error"]["code"] == "files_unavailable"


def test_unknown_api_path_uses_error_format(client):
    r = client.get("/api/nope")
    assert r.status_code == 404
    assert "error" in r.json()


def test_transaction_commits_before_the_response_is_sent():
    """Regression: with the default scope the commit ran after the response, and a fast client's next
    request could read stale data (seen as a flaky "skip" error in the end-to-end tests)."""
    from typing import get_args

    depends = get_args(Conn)[1]
    assert depends.scope == "function"
