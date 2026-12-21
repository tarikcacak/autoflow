"""Where AutoFlow keeps its files. Everything lives under one data folder."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

HOST = "127.0.0.1"  # Only this machine can reach the API. See docs/STATUS.md before changing it.
PORT = int(os.environ.get("AUTOFLOW_PORT", "8000"))


def data_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_DATA_DIR", ROOT / "data")).resolve()


def backup_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_BACKUP_DIR", ROOT / "backups")).resolve()


def db_path(base: Path | None = None) -> Path:
    return (base or data_dir()) / "autoflow.db"


def uploads_dir(base: Path | None = None) -> Path:
    return (base or data_dir()) / "uploads"
