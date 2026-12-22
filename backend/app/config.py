"""Where AutoFlow keeps its files. Everything lives under one data folder."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

HOST = "127.0.0.1"  # Only this machine can reach the API. See docs/STATUS.md before changing it.
PORT = int(os.environ.get("AUTOFLOW_PORT", "8000"))


def allowed_hosts() -> set[str]:
    """Host names the app answers to, and that pages sending changes may come from.

    Only this machine by default. To open AutoFlow to the office network, add the machine's address,
    for example AUTOFLOW_ALLOWED_HOSTS=192.168.1.20, and read the risk in docs/STATUS.md first.
    """
    extra = os.environ.get("AUTOFLOW_ALLOWED_HOSTS", "")
    return {"127.0.0.1", "localhost", "::1"} | {
        h.strip().lower() for h in extra.split(",") if h.strip()
    }


def data_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_DATA_DIR", ROOT / "data")).resolve()


def backup_dir() -> Path:
    return Path(os.environ.get("AUTOFLOW_BACKUP_DIR", ROOT / "backups")).resolve()


def db_path(base: Path | None = None) -> Path:
    return (base or data_dir()) / "autoflow.db"


def uploads_dir(base: Path | None = None) -> Path:
    return (base or data_dir()) / "uploads"
