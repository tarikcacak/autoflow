# Settings, sample data and backups

Part of the [AutoFlow spec](../spec.md).

## Product decisions

- (Decision 2) **Sample data and real data share one database, and real data is protected.**
   - A new database is filled with realistic sample data, so the app is useful to explore from the first run. New means that it had no AutoFlow tables before the app started, so a database emptied on purpose stays empty after a restart.
   - `npm run seed` works on the database in `DATABASE_URL`, which is the one the whole team shares. A reset replaces everyone's records and removes the uploaded files that belonged to them. Accounts and the `users` table are left alone.
   - `npm run seed` refuses to run if the database holds any record that is not sample data, unless it is given `--force`.
   - `npm run seed -- --empty` creates a clean database for real use.
   - Sample rows carry an `is_sample` flag, and a Settings action, "Remove sample data", deletes them.
   - Real work done on a sample car is never deleted by "Remove sample data". A sample car that someone added a cost, a document, a sale or a lead to, or put in a shipment, is kept as a real car with its whole history. Sample suppliers, customers and shipments that real records still use are kept too. Whatever is kept stops being sample data, so Settings stops offering the removal.
   - Uploaded files are deleted only after the database change is saved. If a reset can't delete some of the old files, it still succeeds and says so.
- (Decision 4) **Backups.** `npm run backup` copies the team's records and uploaded files from Supabase to the computer it runs on, as a timestamped zip in `backups/`. The zip holds every table, as a SQLite file, and every uploaded file. If the file storage no longer has some of the files, the backup still finishes and the command lists the missing ones. If the storage can't be reached, the backup fails. Accounts and passwords stay in Supabase and are not in it. The zip is written under a temporary name and renamed when complete, and only then is the backup time recorded. Settings shows when the last backup was made, by anyone on the team. If the zip is complete but its time can't be saved, the command says so and keeps the zip. A failure prints a plain message and leaves no partial zip. Backups are not made automatically, and there is no command that restores one into Supabase. The command says to copy the zip to another disk, and gives no restore instructions.

## Data model

| Table | Columns |
|-------|---------|
| `settings` | key, value (JSON). Holds `stage_limits`, `last_usd_rate` and `last_backup_at`. |

## API

| Area | Endpoints |
|------|-----------|
| Settings | `GET/PATCH /settings` · `POST /settings/remove-sample-data` |

## Settings screen

- The stuck limits per stage.
- A note explaining the fixed BAM rate.
- The last USD rate (read only).
- Backup status with instructions.
- Remove sample data, which needs a confirmation and says which sample records are kept because they hold real work (see product decision 2 above).

## Seed

- **Seed:** about 34 cars spread across every stage, with backdated stage events so that some are stuck. It also creates costs in all three currencies, 8 suppliers, 15 customers, 12 leads, 3 shipments (one in each shipment stage), 6 sold or delivered cars and 1 cancelled reservation. With only 6 sold cars, the "Sold per month" chart is sparse.

## Acceptance criteria

- (Criterion 6) `npm test` passes, and `npm run seed` refuses to run when real data exists.
