def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"ok": True, "app": "AutoFlow"}


def test_unknown_api_path_uses_error_format(client):
    r = client.get("/api/nope")
    assert r.status_code == 404
    assert "error" in r.json()


def test_transaction_commits_before_the_response_is_sent():
    """Regression: with the default scope the commit ran after the response, and a fast client's next
    request could read stale data (seen as a flaky "skip" error in the end-to-end tests)."""
    from typing import get_args

    from app.routes.deps import Conn

    depends = get_args(Conn)[1]
    assert depends.scope == "function"
