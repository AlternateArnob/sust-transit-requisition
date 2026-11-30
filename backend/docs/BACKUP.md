# Backup and restore

The free TiDB Cloud tier has no backup guarantee (Part 1 §19.4), so the database is dumped every day
by a GitHub Actions job, and a dump can be loaded into an empty database with one command.

## What is backed up

| What                                                                                                                | Where it lives                                                       | In the backup                |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------- |
| Every table (users, requisitions, trips, allocations, slips, mileage, notifications, audit log, the migration list) | MySQL / TiDB                                                         | `<db>_<time>.sql.gz`         |
| Signatures and supporting documents                                                                                 | `file_blobs` table when `STORAGE_DRIVER=db` (production)             | inside the dump              |
| Signatures and supporting documents                                                                                 | `UPLOAD_DIR` when `STORAGE_DRIVER=disk` (local, a university server) | `<db>_<time>.uploads.tar.gz` |

Everything is encrypted with GnuPG (AES-256) when `BACKUP_PASSPHRASE` is set, and the file gets a `.gpg` suffix.
The dump contains personal data, so any backup that leaves the machine must be encrypted.

## Daily job

`.github/workflows/backup.yml` runs at 02:41 Dhaka time (and on demand: Actions > Database backup > Run workflow).
It dumps with `DB_SSL=true`, encrypts, and uploads one artifact `db-backup-<run id>` kept for 30 days.
Set these repository secrets once: `BACKUP_DB_HOST`, `BACKUP_DB_PORT` (4000 for TiDB Cloud), `BACKUP_DB_USER`
(read-only is enough), `BACKUP_DB_PASSWORD`, `BACKUP_DB_NAME`, `BACKUP_PASSPHRASE`.

- **Keep the passphrase outside GitHub as well** (a password manager). Without it a backup cannot be opened.
- The artifact of a **public** repository can be downloaded by any GitHub user. That is why the job refuses to
  run without a passphrase and always encrypts.
- Look at the Actions tab now and then: a red run means no backup that day. GitHub also switches scheduled
  workflows off after 60 days with no activity in the repository; press "Enable workflow" if it says so.
- To keep a backup for longer than 30 days, download the artifact and store it somewhere safe.

## Manual backup

From `backend/`, with the database settings in `.env` (or exported):

```bash
BACKUP_PASSPHRASE='a long passphrase' npm run backup      # writes ./backups/ (ignored by git)
```

## Restore

1. Download the artifact (or take a manual backup) and unzip it. You get `sust_transit_<time>Z.sql.gz.gpg`.
2. Create an **empty** database and point `DB_NAME` at it. To rehearse, use a scratch database; to recover,
   use the new production database:

   ```sql
   CREATE DATABASE sust_transit_restore CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   ```

3. From `backend/`:

   ```bash
   DB_NAME=sust_transit_restore BACKUP_PASSPHRASE='the passphrase' \
     npm run restore -- /path/to/sust_transit_<time>Z.sql.gz.gpg
   # STORAGE_DRIVER=disk only: add the uploads archive as a second argument
   ```

   The script reads and checks the whole dump first (a wrong passphrase or a cut-off file stops it before
   the database is touched), refuses a database that already has tables (`RESTORE_FORCE=1` overrides), loads
   the dump and prints the number of rows of every table.

4. The dump includes the `knex_migrations` table, so the restored database is already at the right schema
   version. Do **not** run `npm run migrate` on it unless a newer migration exists.
5. Point the backend at it (`DB_NAME`, or the new host) and check `/api/v1/health` and a login.

## Restore test

Run it after changing the backup scripts and once before go-live. It proves a backup can really be restored:

1. `npm run backup` (with a passphrase) against the database to protect.
2. Create an empty scratch database and run the restore into it (step 3 above).
3. Compare every table of the source and the copy; any output after `MISMATCH` is a problem:

   ```bash
   for t in $(mysql -N -e "SHOW TABLES" source_db); do
     a=$(mysql -N -e "CHECKSUM TABLE \`$t\`" source_db | cut -f2)
     b=$(mysql -N -e "CHECKSUM TABLE \`$t\`" scratch_db | cut -f2)
     [ "$a" = "$b" ] || echo "MISMATCH $t"
   done
   ```

4. Drop the scratch database.

Result of the last run (2026-11-30, MySQL 8.0, a small database with 2 users, 1 requisition with a Bangla
purpose, a file blob containing NUL, quote and backslash bytes, a JSON audit row and one upload file):
all 25 tables identical (`CHECKSUM TABLE`), the blob byte-for-byte equal, the Bangla text and the
uploaded file intact; a wrong passphrase, a missing passphrase, a truncated dump and a non-empty target were
all refused without changing the target database; a failed dump left no partial file.
