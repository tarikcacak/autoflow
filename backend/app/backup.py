"""npm run backup: copy the data folder (database and uploads) into a timestamped zip in backups/."""

import sqlite3
import sys
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from sqlalchemy.exc import SQLAlchemyError

from app import config, db
from app.services.settings import set_value


class BackupNotRecorded(Exception):
    """The zip is complete, but its time couldn't be saved for Settings."""

    def __init__(self, path: Path, cause: Exception):
        super().__init__(str(cause))
        self.path = path


# What can go wrong while copying: the disk, SQLite itself, or the database layer.
FAILURES = (OSError, sqlite3.Error, SQLAlchemyError)


def _record_backup(db_file: Path, stamp: str) -> None:
    engine = db.make_engine(db_file)
    try:
        with engine.begin() as conn:
            set_value(conn, "last_backup_at", stamp)
    finally:
        engine.dispose()


def make_backup(
    data_dir: Path | None = None, backup_dir: Path | None = None, now: datetime | None = None
) -> Path:
    base = Path(data_dir or config.data_dir())
    out_dir = Path(backup_dir or config.backup_dir())
    now = now or datetime.now()
    src = config.db_path(base)
    if not src.exists():
        raise FileNotFoundError(f"No database at {src}. Start the app once, or run npm run seed.")

    stamp = now.isoformat(timespec="seconds")
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"autoflow-{now:%Y%m%d-%H%M%S}.zip"
    partial = target.with_name(target.name + ".partial")
    try:
        with tempfile.TemporaryDirectory() as tmp:
            # SQLite's own backup API gives a consistent copy even while the app is running.
            snapshot = Path(tmp) / "autoflow.db"
            live, copy = sqlite3.connect(src), sqlite3.connect(snapshot)
            try:
                live.backup(copy)
            finally:
                live.close()
                copy.close()
            # The copy in the zip shows its own backup time.
            _record_backup(snapshot, stamp)
            with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.write(snapshot, "data/autoflow.db")
                uploads = config.uploads_dir(base)
                if uploads.exists():
                    for f in sorted(uploads.rglob("*")):
                        if f.is_file():
                            zf.write(f, f"data/uploads/{f.relative_to(uploads).as_posix()}")
        partial.replace(target)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    # Only a finished backup is shown in Settings.
    try:
        _record_backup(src, stamp)
    except FAILURES as e:
        raise BackupNotRecorded(target, e) from e
    return target


def main() -> int:
    try:
        path = make_backup()
    except FileNotFoundError as e:
        print(str(e), file=sys.stderr)
        return 1
    except BackupNotRecorded as e:
        print(f"Backup written to {e.path}")
        print(
            f"But its time couldn't be saved, so Settings still shows the previous backup: {e}",
            file=sys.stderr,
        )
        print("The backup itself is complete. Copy it to another disk or a USB stick.")
        return 0
    except FAILURES as e:
        print(f"The backup failed and nothing was recorded: {e}", file=sys.stderr)
        return 1
    print(f"Backup written to {path}")
    print(
        "Copy it to another disk or a USB stick. To restore, unzip it so the data folder replaces the current one."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
