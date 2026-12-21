"""npm run backup: copy the data folder (database and uploads) into a timestamped zip in backups/."""

import sqlite3
import sys
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from app import config, db
from app.services.settings import set_value


def make_backup(data_dir: Path | None = None, backup_dir: Path | None = None, now: datetime | None = None) -> Path:
    base = Path(data_dir or config.data_dir())
    out_dir = Path(backup_dir or config.backup_dir())
    now = now or datetime.now()
    src = config.db_path(base)
    if not src.exists():
        raise FileNotFoundError(f"No database at {src}. Start the app once, or run npm run seed.")

    # Record the time first, so the copy in the zip already shows it.
    engine = db.make_engine(src)
    with engine.begin() as conn:
        set_value(conn, "last_backup_at", now.isoformat(timespec="seconds"))
    engine.dispose()

    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"autoflow-{now:%Y%m%d-%H%M%S}.zip"
    with tempfile.TemporaryDirectory() as tmp:
        # SQLite's own backup API gives a consistent copy even while the app is running.
        snapshot = Path(tmp) / "autoflow.db"
        live, copy = sqlite3.connect(src), sqlite3.connect(snapshot)
        try:
            live.backup(copy)
        finally:
            live.close()
            copy.close()
        with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(snapshot, "data/autoflow.db")
            uploads = config.uploads_dir(base)
            if uploads.exists():
                for f in sorted(uploads.rglob("*")):
                    if f.is_file():
                        zf.write(f, f"data/uploads/{f.relative_to(uploads).as_posix()}")
    return target


def main() -> int:
    try:
        path = make_backup()
    except FileNotFoundError as e:
        print(str(e), file=sys.stderr)
        return 1
    print(f"Backup written to {path}")
    print("Copy it to another disk or a USB stick. To restore, unzip it so the data folder replaces the current one.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
