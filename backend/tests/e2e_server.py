import os
import signal
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

from app.config import LOCAL_HOST, Settings, listening_port
from app.db import make_engine
from app.main import create_app
from app.storage import LocalFileStore
from tests.copilot_stand_in import SetAnswersModel

STAND_IN_PORT = "AUTOFLOW_STAND_IN_PORT"
DEFAULT_STAND_IN_PORT = 8001
FOLDER_PREFIX = "autoflow-e2e-"
DATABASE_NAME = "autoflow.db"
FILES_FOLDER = "files"


def stand_in_settings() -> Settings:
    port = os.environ.get(STAND_IN_PORT, DEFAULT_STAND_IN_PORT)
    return Settings(
        database_url="made-up-database-address",
        supabase_url=f"http://{LOCAL_HOST}:{port}",
        supabase_publishable_key="made-up-publishable-key",
        supabase_secret_key="made-up-secret-key",
        port=listening_port(os.environ),
    )


def serve(folder: Path) -> None:
    settings = stand_in_settings()
    engine = make_engine(folder / DATABASE_NAME)
    app = create_app(
        settings=settings,
        engine=engine,
        file_store=LocalFileStore(folder / FILES_FOLDER),
        model=SetAnswersModel(),
    )
    try:
        uvicorn.run(app, host=settings.host, port=settings.port)
    finally:
        engine.dispose()


def stop(*_signal: object) -> None:
    sys.exit()


def main() -> None:
    signal.signal(signal.SIGTERM, stop)
    with TemporaryDirectory(prefix=FOLDER_PREFIX) as folder:
        serve(Path(folder))


if __name__ == "__main__":
    main()
