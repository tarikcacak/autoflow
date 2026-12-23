"""Where uploaded files are kept: a private Supabase Storage bucket, or a local folder in the tests."""

from collections.abc import Iterable, Iterator
from itertools import batched
from pathlib import Path
from typing import Protocol

import httpx2

from app.config import SUPABASE_SECRET_KEY, Settings, SettingsError

BUCKET = "autoflow-files"
OBJECT_API = "/storage/v1/object"
API_KEY_HEADER = "apikey"
TIMEOUT_SECONDS = 30.0
MAX_FILES_PER_DELETE = 1000
CHUNK_BYTES = 64 * 1024
MISSING_FILE_ERROR = "not_found"
MISSING_FILE_CODE = "NoSuchKey"


class FileStoreError(OSError):
    """The files can't be reached. Its message never holds the secret key."""


class FileMissing(FileStoreError):
    def __init__(self, path: str):
        super().__init__(f"The file {path} is missing from the file storage.")


class FileStore(Protocol):
    def save(self, path: str, content: bytes, content_type: str) -> None: ...

    def read(self, path: str) -> bytes: ...

    def stream(self, path: str) -> Iterator[bytes]: ...

    def delete(self, paths: Iterable[str]) -> None: ...


def stored_path(car_id: int, stored_name: str) -> str:
    return f"{car_id}/{stored_name}"


class LocalFileStore:
    def __init__(self, folder: Path):
        self.folder = folder

    def save(self, path: str, content: bytes, content_type: str) -> None:
        target = self.folder / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)

    def read(self, path: str) -> bytes:
        return b"".join(self.stream(path))

    def stream(self, path: str) -> Iterator[bytes]:
        target = self.folder / path
        if not target.is_file():
            raise FileMissing(path)
        return _file_chunks(target)

    def delete(self, paths: Iterable[str]) -> None:
        for path in paths:
            (self.folder / path).unlink(missing_ok=True)


def _file_chunks(target: Path) -> Iterator[bytes]:
    with target.open("rb") as file:
        while chunk := file.read(CHUNK_BYTES):
            yield chunk


def _response_chunks(response: httpx2.Response) -> Iterator[bytes]:
    try:
        yield from response.iter_bytes(CHUNK_BYTES)
    except httpx2.HTTPError:
        raise FileStoreError("The file storage stopped sending a file.") from None
    finally:
        response.close()


def _api_key_headers(secret_key: str) -> dict[str, str]:
    if not (secret_key.isascii() and secret_key.isprintable()):
        raise SettingsError(f"{SUPABASE_SECRET_KEY} has characters that a key can't have.")
    return {API_KEY_HEADER: secret_key}


def _is_missing_file(response: httpx2.Response) -> bool:
    try:
        body = response.json()
    except ValueError:
        return False
    return isinstance(body, dict) and (
        body.get("error") == MISSING_FILE_ERROR or body.get("code") == MISSING_FILE_CODE
    )


class SupabaseFileStore:
    def __init__(
        self, project_url: str, secret_key: str, transport: httpx2.BaseTransport | None = None
    ):
        self._client = httpx2.Client(
            base_url=f"{project_url}{OBJECT_API}",
            headers=_api_key_headers(secret_key),
            timeout=TIMEOUT_SECONDS,
            transport=transport,
        )

    def save(self, path: str, content: bytes, content_type: str) -> None:
        headers = {"Content-Type": content_type}
        self._check(self._send("POST", f"/{BUCKET}/{path}", content=content, headers=headers))

    def read(self, path: str) -> bytes:
        return b"".join(self.stream(path))

    def stream(self, path: str) -> Iterator[bytes]:
        response = self._send("GET", f"/{BUCKET}/{path}", stream=True)
        if not response.is_success:
            self._refuse_download(response, path)
        return _response_chunks(response)

    def _refuse_download(self, response: httpx2.Response, path: str) -> None:
        self._load(response)
        if _is_missing_file(response):
            raise FileMissing(path)
        self._check(response)

    def _load(self, response: httpx2.Response) -> None:
        try:
            response.read()
        except httpx2.HTTPError:
            raise FileStoreError("The file storage can't be reached.") from None
        finally:
            response.close()

    def delete(self, paths: Iterable[str]) -> None:
        for batch in batched(paths, MAX_FILES_PER_DELETE):
            self._check(self._send("DELETE", f"/{BUCKET}", json={"prefixes": list(batch)}))

    def _send(self, method: str, address: str, **request) -> httpx2.Response:
        response = self._answer(method, address, **request)
        if response is None:
            raise FileStoreError("The file storage can't be reached.")
        return response

    def _answer(
        self, method: str, address: str, stream: bool = False, **request
    ) -> httpx2.Response | None:
        try:
            built = self._client.build_request(method, address, **request)
            return self._client.send(built, stream=stream)
        except httpx2.HTTPError:
            return None

    def _check(self, response: httpx2.Response) -> None:
        if not response.is_success:
            raise FileStoreError(f"The file storage refused a request ({response.status_code}).")


def supabase_file_store(settings: Settings) -> SupabaseFileStore:
    return SupabaseFileStore(settings.supabase_url, settings.supabase_secret_key)
