import json
from dataclasses import dataclass, field

import httpx2
import pytest

from app import storage
from app.config import SettingsError
from app.storage import (
    API_KEY_HEADER,
    FileMissing,
    FileStoreError,
    LocalFileStore,
    SupabaseFileStore,
    supabase_file_store,
)
from tests.conftest import MADE_UP_SETTINGS, Api, client_for, make_app

PROJECT = "https://project.example"
SECRET_KEY = "made-up-secret-key"
BUCKET_ADDRESS = f"{PROJECT}/storage/v1/object/autoflow-files"
PATH = "7/contract.pdf"
PDF_TYPE = "application/pdf"
CONTENT = b"%PDF-1.4 contract"
UPLOAD = ("Ugovor Kovač.pdf", CONTENT, PDF_TYPE)


@dataclass
class FakeBucket:
    """Answers like Supabase Storage, keeps what it is sent, and can be told to fail."""

    files: dict[str, bytes] = field(default_factory=dict)
    requests: list[httpx2.Request] = field(default_factory=list)
    failure: httpx2.Response | httpx2.HTTPError | None = None
    fails_after_saving: bool = False

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if self.fails_after_saving and request.method == "POST":
            self._answer(request)
            raise httpx2.ReadTimeout("no answer")
        if isinstance(self.failure, httpx2.HTTPError):
            raise self.failure
        return self.failure or self._answer(request)

    def _answer(self, request: httpx2.Request) -> httpx2.Response:
        path = str(request.url).removeprefix(BUCKET_ADDRESS).lstrip("/")
        if request.method == "POST":
            self.files[path] = request.content
            return httpx2.Response(200, json={"Key": path})
        if request.method == "DELETE":
            for deleted in json.loads(request.content)["prefixes"]:
                self.files.pop(deleted, None)
            return httpx2.Response(200, json=[])
        if path in self.files:
            return httpx2.Response(200, content=self.files[path])
        return missing_file_answer()


def missing_file_answer() -> httpx2.Response:
    body = {"statusCode": "404", "error": "not_found", "message": "Object not found"}
    return httpx2.Response(400, json=body)


def missing_bucket_answer() -> httpx2.Response:
    body = {"statusCode": "404", "error": "Bucket not found", "message": "Bucket not found"}
    return httpx2.Response(400, json=body)


@pytest.fixture
def bucket():
    return FakeBucket()


@pytest.fixture
def supabase_store(bucket):
    return SupabaseFileStore(PROJECT, SECRET_KEY, transport=httpx2.MockTransport(bucket))


@pytest.fixture
def local_store(tmp_path):
    return LocalFileStore(tmp_path / "files")


@pytest.fixture(params=["supabase_store", "local_store"])
def store(request):
    return request.getfixturevalue(request.param)


@pytest.fixture
def supabase_api(engine, supabase_store):
    return Api(client_for(make_app(engine, file_store=supabase_store)))


def test_a_store_saves_reads_and_deletes(store):
    store.save(PATH, CONTENT, PDF_TYPE)
    assert store.read(PATH) == CONTENT
    store.delete([PATH, "7/never-there.pdf"])
    with pytest.raises(FileMissing):
        store.read(PATH)


def test_supabase_gets_the_right_requests(bucket, supabase_store):
    supabase_store.save(PATH, CONTENT, PDF_TYPE)
    supabase_store.read(PATH)
    supabase_store.delete([PATH])
    saved, _, deleted = bucket.requests
    assert [(r.method, str(r.url)) for r in bucket.requests] == [
        ("POST", f"{BUCKET_ADDRESS}/{PATH}"),
        ("GET", f"{BUCKET_ADDRESS}/{PATH}"),
        ("DELETE", BUCKET_ADDRESS),
    ]
    assert saved.content == CONTENT and saved.headers["Content-Type"] == PDF_TYPE
    assert json.loads(deleted.content) == {"prefixes": [PATH]}
    for request in bucket.requests:
        assert request.headers[API_KEY_HEADER] == SECRET_KEY
        assert "Authorization" not in request.headers


def test_nothing_is_sent_when_there_is_nothing_to_delete(bucket, supabase_store):
    supabase_store.delete([])
    assert bucket.requests == []


def test_many_files_are_deleted_in_batches(bucket, supabase_store, monkeypatch):
    monkeypatch.setattr(storage, "MAX_FILES_PER_DELETE", 2)
    supabase_store.delete(["1/a", "1/b", "1/c"])
    batches = [json.loads(request.content)["prefixes"] for request in bucket.requests]
    assert batches == [["1/a", "1/b"], ["1/c"]]


@pytest.mark.parametrize(
    "failure",
    [
        httpx2.Response(403, text=f"wrong key {SECRET_KEY}"),
        httpx2.Response(302, headers={"Location": "https://elsewhere.example"}),
        missing_bucket_answer(),
        httpx2.ConnectError(f"no connection {SECRET_KEY}"),
        httpx2.LocalProtocolError(f"Illegal header value {SECRET_KEY}"),
    ],
)
@pytest.mark.parametrize(
    "use",
    [
        lambda store: store.save(PATH, CONTENT, PDF_TYPE),
        lambda store: store.read(PATH),
        lambda store: store.delete([PATH]),
    ],
)
def test_a_failure_never_shows_the_secret_key(bucket, supabase_store, failure, use):
    bucket.failure = failure
    with pytest.raises(FileStoreError) as raised:
        use(supabase_store)
    assert not isinstance(raised.value, FileMissing)
    assert SECRET_KEY not in str(raised.value)
    assert raised.value.__cause__ is None and raised.value.__context__ is None


@pytest.mark.parametrize("key", ["made-up\nkey", "made-up-…"])
def test_a_key_that_cant_be_sent_is_refused_without_showing_it(key):
    with pytest.raises(SettingsError) as raised:
        SupabaseFileStore(PROJECT, key)
    assert "SUPABASE_SECRET_KEY" in str(raised.value) and "made-up" not in str(raised.value)


def test_the_store_is_built_from_the_settings():
    assert isinstance(supabase_file_store(MADE_UP_SETTINGS), SupabaseFileStore)


def test_an_upload_opens_with_its_own_name(bucket, supabase_api):
    car = supabase_api.car()
    address = f"/api/cars/{car['id']}/documents"
    document = supabase_api.ok(supabase_api.c.post(address, files={"file": UPLOAD}), 201)
    assert list(bucket.files.values()) == [CONTENT]
    opened = supabase_api.c.get(document["url"])
    assert opened.content == CONTENT and opened.headers["Content-Type"] == PDF_TYPE
    assert (
        opened.headers["Content-Disposition"] == "inline; filename*=utf-8''Ugovor%20Kova%C4%8D.pdf"
    )


def test_a_file_missing_from_the_storage_is_not_found(bucket, supabase_api):
    car = supabase_api.car()
    address = f"/api/cars/{car['id']}/documents"
    document = supabase_api.ok(supabase_api.c.post(address, files={"file": UPLOAD}), 201)
    bucket.files.clear()
    missing = supabase_api.c.get(document["url"])
    assert missing.status_code == 404 and "file storage" in missing.json()["error"]["message"]


def test_an_upload_the_storage_refuses_adds_no_document(bucket, supabase_api):
    car = supabase_api.car()
    address = f"/api/cars/{car['id']}/documents"
    bucket.failure = httpx2.Response(500, text=SECRET_KEY)
    refused = supabase_api.c.post(address, files={"file": UPLOAD})
    assert refused.status_code == 503 and SECRET_KEY not in refused.text
    assert supabase_api.c.get(address).json() == []


def test_an_upload_that_failed_after_it_was_stored_leaves_no_file(bucket, supabase_api):
    car = supabase_api.car()
    bucket.fails_after_saving = True
    refused = supabase_api.c.post(f"/api/cars/{car['id']}/documents", files={"file": UPLOAD})
    assert refused.status_code == 503
    assert [request.method for request in bucket.requests] == ["POST", "DELETE"]
    assert bucket.files == {}


def test_deleting_a_document_succeeds_when_its_file_cant_be_deleted(bucket, supabase_api):
    car = supabase_api.car()
    address = f"/api/cars/{car['id']}/documents"
    document = supabase_api.ok(supabase_api.c.post(address, files={"file": UPLOAD}), 201)
    bucket.failure = httpx2.ConnectError("no connection")
    assert supabase_api.c.delete(f"/api/documents/{document['id']}").status_code == 204
    assert supabase_api.c.get(address).json() == []


@pytest.mark.parametrize(
    ("name", "content_type"),
    [
        ("logo.svg", "image/svg+xml"),
        ("logo.png", "IMAGE/SVG+XML; charset=utf-8"),
        ("page.html", "text/html"),
        ("page.pdf", "text/html; charset=utf-8"),
    ],
)
def test_files_that_can_hold_scripts_are_refused(bucket, supabase_api, name, content_type):
    car = supabase_api.car()
    address = f"/api/cars/{car['id']}/documents"
    script = b"<script>alert(1)</script>"
    refused = supabase_api.c.post(address, files={"file": (name, script, content_type)})
    assert refused.status_code == 422 and "file" in refused.json()["error"]["fields"]
    assert bucket.requests == []
    assert supabase_api.c.get(address).json() == []


@pytest.mark.parametrize("name", ["photo.svg", "photo.html"])
def test_a_file_is_served_with_its_stored_type_and_not_one_from_its_name(supabase_api, name):
    car = supabase_api.car()
    upload = {"file": (name, CONTENT, "image/png")}
    address = f"/api/cars/{car['id']}/documents"
    document = supabase_api.ok(supabase_api.c.post(address, files=upload), 201)
    assert supabase_api.c.get(document["url"]).headers["Content-Type"] == "image/png"


class BrokenStream(httpx2.SyncByteStream):
    def __iter__(self):
        yield CONTENT
        raise httpx2.ReadError("connection lost")


@pytest.mark.parametrize("status", [200, 500])
def test_a_download_that_breaks_off_is_reported(supabase_store, bucket, status):
    bucket.failure = httpx2.Response(status, stream=BrokenStream())
    with pytest.raises(FileStoreError):
        supabase_store.read(PATH)
