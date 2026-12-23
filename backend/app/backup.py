"""npm run backup: copy the team's records and uploaded files into a timestamped zip in backups/."""

import sqlite3
import sys
import tempfile
import zipfile
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from sqlalchemy import Table, select
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import SQLAlchemyError

from app import config, db, migrate
from app.clock import company_now
from app.commands import plain_reason
from app.services.settings import set_value
from app.storage import FileMissing, FileStore, stored_path, supabase_file_store

SNAPSHOT_NAME = "autoflow.db"
SNAPSHOT_IN_ZIP = f"data/{SNAPSHOT_NAME}"
UPLOADS_IN_ZIP = "data/uploads"
ROWS_PER_BATCH = 500
ONE_MOMENT = "SERIALIZABLE"
LAST_BACKUP = "last_backup_at"


@dataclass(frozen=True)
class Backup:
    path: Path
    missing_files: list[str]


class BackupNotRecorded(Exception):
    """The zip is complete, but its time couldn't be saved for Settings."""

    def __init__(self, backup: Backup, cause: Exception):
        super().__init__(plain_reason(cause))
        self.backup = backup


# What can go wrong while copying: the disk, the file store, SQLite itself, or the database layer.
FAILURES = (OSError, sqlite3.Error, SQLAlchemyError)


def _record_backup(engine: Engine, stamp: str) -> None:
    with engine.begin() as conn:
        set_value(conn, LAST_BACKUP, stamp)


def _copy_table(live: Connection, copy: Connection, table: Table) -> None:
    rows = live.execute(select(table)).mappings()
    for batch in rows.partitions(ROWS_PER_BATCH):
        copy.execute(table.insert(), [dict(row) for row in batch])


def _copy_records(engine: Engine, snapshot: Engine) -> None:
    migrate.upgrade(snapshot)
    with engine.connect() as connection, snapshot.begin() as copy:
        live = connection.execution_options(isolation_level=ONE_MOMENT)
        for table in db.metadata.sorted_tables:
            _copy_table(live, copy, table)


def _uploaded_paths(snapshot: Engine) -> list[str]:
    columns = select(db.documents.c.car_id, db.documents.c.stored_name).order_by(db.documents.c.id)
    with snapshot.connect() as conn:
        return [stored_path(row.car_id, row.stored_name) for row in conn.execute(columns)]


def _add_uploads(zf: zipfile.ZipFile, store: FileStore, paths: list[str]) -> list[str]:
    """Returns the paths that the file store no longer has."""
    missing = []
    for path in paths:
        try:
            zf.writestr(f"{UPLOADS_IN_ZIP}/{path}", store.read(path))
        except FileMissing:
            missing.append(path)
    return missing


def _write_zip(engine: Engine, store: FileStore, target: Path, stamp: str) -> list[str]:
    with tempfile.TemporaryDirectory() as folder:
        snapshot_file = Path(folder) / SNAPSHOT_NAME
        snapshot = db.make_engine(snapshot_file)
        try:
            _copy_records(engine, snapshot)
            # The copy in the zip shows its own backup time.
            _record_backup(snapshot, stamp)
            paths = _uploaded_paths(snapshot)
        finally:
            snapshot.dispose()
        with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.write(snapshot_file, SNAPSHOT_IN_ZIP)
            return _add_uploads(zf, store, paths)


@contextmanager
def _renamed_when_complete(target: Path) -> Generator[Path]:
    partial = target.with_name(target.name + ".partial")
    try:
        yield partial
        partial.replace(target)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise


def make_backup(
    engine: Engine, store: FileStore, backup_dir: Path, now: datetime | None = None
) -> Backup:
    now = now or company_now()
    stamp = now.isoformat(timespec="seconds")
    backup_dir.mkdir(parents=True, exist_ok=True)
    target = backup_dir / f"autoflow-{now:%Y%m%d-%H%M%S}.zip"
    with _renamed_when_complete(target) as partial:
        missing = _write_zip(engine, store, partial, stamp)
    backup = Backup(target, missing)
    # Only a finished backup is shown in Settings.
    try:
        _record_backup(engine, stamp)
    except FAILURES as e:
        raise BackupNotRecorded(backup, e) from e
    return backup


def _backup_from_settings() -> Backup:
    settings = config.load_settings()
    engine = db.make_postgres_engine(settings.database_url)
    try:
        return make_backup(engine, supabase_file_store(settings), config.backup_dir())
    finally:
        engine.dispose()


def _report(backup: Backup) -> None:
    print(f"Backup written to {backup.path}")
    if backup.missing_files:
        print(
            "These uploaded files are no longer in the file storage, so the backup doesn't have "
            f"them: {', '.join(backup.missing_files)}",
            file=sys.stderr,
        )
    print("Copy it to another disk or a USB stick.")


def main() -> int:
    try:
        _report(_backup_from_settings())
    except config.SettingsError as e:
        print(str(e), file=sys.stderr)
        return 1
    except BackupNotRecorded as e:
        _report(e.backup)
        print(
            "The backup is complete, but its time couldn't be saved, so Settings still shows the "
            f"previous backup: {e}",
            file=sys.stderr,
        )
    except FAILURES as e:
        print(f"The backup failed and nothing was recorded: {plain_reason(e)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
