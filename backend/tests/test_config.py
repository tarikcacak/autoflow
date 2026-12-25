import socket
from dataclasses import dataclass, field, replace
from datetime import datetime

import psycopg
import pytest
import uvicorn

from app import clock, config, main
from app.config import SettingsError, load_settings, read_settings
from tests.conftest import BASE_URL, NetworkBlocked, client_for, make_app

OUTSIDE_NAME = "database.example"
OUTSIDE_ADDRESS = "192.0.2.1"
SECRET_VALUES = ("made-up-password", "made-up-secret")
RENDER_NAME = "autoflow-test.onrender.com"
OPENROUTER_KEY = "made-up-openrouter-key"
OPENROUTER_MODEL_NAME = "made-up/model"


@dataclass(frozen=True)
class EnvironmentBuilder:
    database_url: str = "postgresql://autoflow:made-up-password@database.example:5432/postgres"
    supabase_url: str = "https://project.example"
    publishable_key: str = "made-up-publishable"
    secret_key: str = "made-up-secret"
    extra: dict[str, str] = field(default_factory=dict)

    def build(self) -> dict[str, str]:
        return {
            config.DATABASE_URL: self.database_url,
            config.SUPABASE_URL: self.supabase_url,
            config.SUPABASE_PUBLISHABLE_KEY: self.publishable_key,
            config.SUPABASE_SECRET_KEY: self.secret_key,
            **self.extra,
        }


COMPLETE = EnvironmentBuilder()
WITH_OPENROUTER = replace(
    COMPLETE,
    extra={
        config.OPENROUTER_API_KEY: OPENROUTER_KEY,
        config.OPENROUTER_MODEL: OPENROUTER_MODEL_NAME,
    },
)
ON_RENDER = replace(
    COMPLETE,
    extra={
        config.RENDER: "true",
        config.RENDER_PORT: "10000",
        config.RENDER_HOST_NAME: RENDER_NAME,
    },
)


@pytest.mark.parametrize("name", config.REQUIRED_SETTINGS)
@pytest.mark.parametrize("value", [None, "", "  "])
def test_a_missing_setting_is_named(name, value):
    with pytest.raises(SettingsError) as error:
        read_settings({**COMPLETE.build(), name: value})
    assert name in str(error.value)
    assert all(other not in str(error.value) for other in config.REQUIRED_SETTINGS if other != name)


def test_every_missing_setting_is_named_at_once():
    with pytest.raises(SettingsError) as error:
        read_settings({})
    assert all(name in str(error.value) for name in config.REQUIRED_SETTINGS)


@pytest.mark.parametrize("scheme", ["postgresql", "postgres"])
def test_a_postgres_address_uses_the_installed_driver(scheme):
    settings = read_settings(replace(COMPLETE, database_url=f"{scheme}://me@host/db").build())
    assert settings.database_url == "postgresql+psycopg://me@host/db"


@pytest.mark.parametrize("url", ["sqlite:///autoflow.db", "mysql://me@host/db", "host", "postgres"])
def test_a_database_that_is_not_postgres_is_refused(url):
    with pytest.raises(SettingsError, match=config.DATABASE_URL):
        read_settings(replace(COMPLETE, database_url=url).build())


@pytest.mark.parametrize("url", ["http://project.example", "project.example", "https://"])
def test_a_supabase_address_that_is_not_https_is_refused(url):
    with pytest.raises(SettingsError, match=config.SUPABASE_URL):
        read_settings(replace(COMPLETE, supabase_url=url).build())


def test_the_supabase_address_has_no_trailing_slash():
    settings = read_settings(replace(COMPLETE, supabase_url="https://project.example/").build())
    assert settings.supabase_url == "https://project.example"


def test_secrets_stay_out_of_errors_and_printed_settings():
    with pytest.raises(SettingsError) as error:
        read_settings(replace(COMPLETE, database_url="mysql://me:made-up-password@host/db").build())
    printed = f"{error.value} {read_settings(COMPLETE.build())!r}"
    assert not any(secret in printed for secret in SECRET_VALUES)


def test_on_a_computer_only_this_machine_can_connect():
    settings = read_settings(replace(COMPLETE, extra={config.RENDER_PORT: "10000"}).build())
    assert (settings.host, settings.port) == ("127.0.0.1", 8000)
    assert settings.allowed_hosts == {"127.0.0.1", "localhost", "::1"}


def test_on_render_it_listens_where_render_says():
    settings = read_settings(ON_RENDER.build())
    assert (settings.host, settings.port) == ("0.0.0.0", 10000)
    assert RENDER_NAME in settings.allowed_hosts


def test_other_host_names_can_be_allowed():
    extra = {config.ALLOWED_HOSTS: "192.168.1.20, AutoFlow.Office"}
    settings = read_settings(replace(COMPLETE, extra=extra).build())
    assert {"192.168.1.20", "autoflow.office", "localhost"} <= settings.allowed_hosts


def test_a_port_that_is_not_a_number_is_named():
    with pytest.raises(SettingsError, match=config.LOCAL_PORT):
        read_settings(replace(COMPLETE, extra={config.LOCAL_PORT: "http"}).build())


def test_settings_come_from_the_file_and_the_environment_wins(monkeypatch):
    lines = [f"{name}={value}" for name, value in COMPLETE.build().items()]
    config.ENV_FILE.write_text("\n".join(lines))
    monkeypatch.setenv(config.SUPABASE_URL, "https://other.example")
    settings = load_settings()
    assert settings.supabase_secret_key == COMPLETE.secret_key
    assert settings.supabase_url == "https://other.example"


def test_tests_never_see_the_real_settings():
    with pytest.raises(SettingsError):
        load_settings()


def test_tests_cannot_reach_another_machine():
    with pytest.raises(NetworkBlocked):
        socket.create_connection((OUTSIDE_NAME, 443))
    with pytest.raises(NetworkBlocked):
        socket.create_connection((OUTSIDE_ADDRESS, 443))
    with pytest.raises(NetworkBlocked):
        psycopg.connect(f"postgresql://me@{OUTSIDE_NAME}/db")


def test_the_company_clock_runs_on_sarajevo_time(monkeypatch):
    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.fromisoformat("2026-07-31T22:30:00+00:00").astimezone(tz)

    monkeypatch.setattr(clock, "datetime", FrozenDatetime)
    assert clock.company_now() == datetime(2026, 8, 1, 0, 30)


def test_the_app_starts_without_the_openrouter_settings(client_on):
    settings = read_settings(COMPLETE.build())
    assert (settings.openrouter_api_key, settings.openrouter_model) == ("", "")
    assert client_on(COMPLETE).get("/api/health").status_code == 200


def test_the_openrouter_settings_are_read_and_the_key_is_never_printed():
    settings = read_settings(WITH_OPENROUTER.build())
    assert settings.openrouter_api_key == OPENROUTER_KEY
    assert settings.openrouter_model == OPENROUTER_MODEL_NAME
    assert OPENROUTER_KEY not in repr(settings)


def test_the_browser_gets_the_address_and_the_publishable_key_only(client_on):
    answer = client_on(WITH_OPENROUTER).get("/config.json", headers={"Authorization": ""})
    assert answer.status_code == 200
    assert answer.json() == {
        "supabase_url": COMPLETE.supabase_url,
        "supabase_publishable_key": COMPLETE.publishable_key,
    }


@pytest.fixture
def client_on(engine):
    def open_client(environment: EnvironmentBuilder):
        return client_for(make_app(engine, settings=read_settings(environment.build())))

    return open_client


@pytest.mark.parametrize("host", ["evil.example", RENDER_NAME, f"{RENDER_NAME}.evil.example"])
def test_on_a_computer_other_host_names_are_refused(client_on, host):
    refused = client_on(COMPLETE).get("/config.json", headers={"Host": host})
    assert refused.status_code == 400
    assert refused.json()["error"]["code"] == "bad_host"


def test_on_render_its_own_name_is_answered(client_on):
    client = client_on(ON_RENDER)
    assert client.get("/api/health", headers={"Host": RENDER_NAME}).status_code == 200
    assert client.get("/api/health", headers={"Host": "evil.example"}).status_code == 400


@pytest.mark.parametrize(
    "origin, status",
    [(f"https://{RENDER_NAME}", 201), (BASE_URL, 201), ("https://evil.example", 403)],
)
def test_on_render_changes_come_only_from_its_own_pages(client_on, origin, status):
    headers = {"Host": RENDER_NAME, "Origin": origin}
    sent = client_on(ON_RENDER).post("/api/customers", json={"name": "Lejla"}, headers=headers)
    assert sent.status_code == status


def test_starting_without_settings_says_what_is_missing():
    with pytest.raises(SystemExit) as stopped:
        main.run()
    assert all(name in str(stopped.value) for name in config.REQUIRED_SETTINGS)


def test_the_server_listens_where_the_settings_say(monkeypatch):
    started = {}
    monkeypatch.setattr(uvicorn, "run", lambda app, **options: started.update(options))
    for name, value in ON_RENDER.build().items():
        monkeypatch.setenv(name, value)
    main.run()
    assert (started["host"], started["port"]) == ("0.0.0.0", 10000)
