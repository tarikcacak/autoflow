import asyncio
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, replace

import httpx2
import pytest
from sqlalchemy import create_engine
from sqlalchemy.pool import QueuePool

from app import config, db
from app.config import SettingsError, read_settings
from app.schemas import MAX_WHOLE_NUMBER
from app.storage import LocalFileStore
from tests.conftest import ANA, BASE_URL, Api, authorization, client_for, make_app
from tests.test_config import COMPLETE

CONCURRENT_REQUESTS = 60
POOL_WAIT_SECONDS = 5
PHOTO = b"made-up-photo"
TOO_BIG = MAX_WHOLE_NUMBER + 1


@dataclass(frozen=True)
class UploadBuilder:
    name: str = "front.jpg"
    content: bytes = PHOTO
    content_type: str = "image/jpeg"

    def build(self) -> dict:
        return {"file": (self.name, self.content, self.content_type)}


class PoolWatchingStore(LocalFileStore):
    def __init__(self, folder, engine):
        super().__init__(folder)
        self.engine = engine
        self.connections_in_use: list[int] = []

    def stream(self, path: str) -> Iterator[bytes]:
        self.connections_in_use.append(self.engine.pool.checkedout())
        return super().stream(path)


@pytest.fixture
def small_pool(data_dir):
    engine = create_engine(
        f"sqlite:///{config.db_path(data_dir)}",
        poolclass=QueuePool,
        pool_size=db.POOL_SIZE,
        max_overflow=db.POOL_OVERFLOW,
        pool_timeout=POOL_WAIT_SECONDS,
        connect_args={"check_same_thread": False},
    )
    yield engine
    engine.dispose()


@pytest.fixture
def watching_store(small_pool):
    return PoolWatchingStore(config.uploads_dir(), small_pool)


@pytest.fixture
def busy_app(small_pool, watching_store):
    return make_app(small_pool, file_store=watching_store)


def uploaded_photo(app) -> tuple[int, str]:
    with client_for(app) as client:
        api = Api(client)
        car = api.car()
        address = f"/api/cars/{car['id']}/documents"
        document = api.ok(client.post(address, files=UploadBuilder().build()), 201)
        return car["id"], document["url"]


async def answers_at_once(app, address: str) -> Counter:
    transport = httpx2.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx2.AsyncClient(
        transport=transport, base_url=BASE_URL, headers=authorization(ANA)
    ) as client:
        requests = [client.get(address) for _ in range(CONCURRENT_REQUESTS)]
        return Counter(answer.status_code for answer in await asyncio.gather(*requests))


def test_many_downloads_at_once_all_succeed(busy_app):
    _, url = uploaded_photo(busy_app)
    assert asyncio.run(answers_at_once(busy_app, url)) == {200: CONCURRENT_REQUESTS}


def test_many_record_requests_at_once_all_succeed(busy_app):
    car_id, _ = uploaded_photo(busy_app)
    answers = asyncio.run(answers_at_once(busy_app, f"/api/cars/{car_id}"))
    assert answers == {200: CONCURRENT_REQUESTS}


def test_a_download_holds_no_database_connection_while_reading_the_file(busy_app, watching_store):
    _, url = uploaded_photo(busy_app)
    with client_for(busy_app) as client:
        assert client.get(url).content == PHOTO
    assert watching_store.connections_in_use == [0]


def test_the_transaction_pooler_address_is_refused():
    url = "postgresql://autoflow:made-up-password@pooler.example:6543/postgres"
    with pytest.raises(SettingsError, match="session pooler"):
        read_settings(replace(COMPLETE, database_url=url).build())


@pytest.mark.parametrize(
    "address",
    [
        f"/api/cars/{TOO_BIG}",
        f"/api/leads/{TOO_BIG}",
        f"/api/documents/{TOO_BIG}/file",
        f"/api/cars?year_from={TOO_BIG}",
        f"/api/leads?car_id={TOO_BIG}",
        f"/api/cars?page={TOO_BIG}",
    ],
)
def test_an_oversized_number_in_the_address_is_a_validation_error(client, address):
    assert client.get(address).status_code == 422


def test_every_whole_number_in_an_address_has_a_maximum(app):
    unlimited = [
        f"{method} {path} {parameter['name']}"
        for path, methods in app.openapi()["paths"].items()
        for method, operation in methods.items()
        for parameter in operation.get("parameters", [])
        for schema in parameter["schema"].get("anyOf", [parameter["schema"]])
        if schema.get("type") == "integer" and "maximum" not in schema
    ]
    assert unlimited == []
