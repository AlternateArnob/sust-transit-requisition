#!/usr/bin/env bash
# Loads a backup made by backup.sh into an EMPTY database.
#
#   bash scripts/restore.sh backups/sust_transit_20261130_150000Z.sql.gz[.gpg] [backups/..._uploads.tar.gz[.gpg]]
#
# The target is DB_NAME from the environment or backend/.env: create it first
# (CREATE DATABASE ... CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci) and point DB_NAME at it.
# The script refuses a database that already has tables unless RESTORE_FORCE=1 (the dump then
# drops and recreates every table it contains). A .gpg file needs BACKUP_PASSPHRASE. The dump is
# read completely and checked before the database is touched. The optional second argument is
# unpacked into UPLOAD_DIR's parent directory (STORAGE_DRIVER=disk only).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. scripts/lib/db-env.sh

dump=${1:-}
uploads=${2:-}
[ -f "$dump" ] || die "usage: restore.sh <dump.sql.gz[.gpg]> [uploads.tar.gz[.gpg]]"
load_db_settings
command -v mysql >/dev/null || die "mysql client not found (install mysql-client)"
PASSPHRASE=$(setting BACKUP_PASSPHRASE "")

# Prints a backup file as plain bytes, decrypting it when needed.
plain() {
  case "$1" in
    *.gpg)
      [ -n "$PASSPHRASE" ] || die "$1 is encrypted: set BACKUP_PASSPHRASE"
      printf '%s' "$PASSPHRASE" | gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 0 --decrypt "$1"
      ;;
    *) cat "$1" ;;
  esac
}
sql() { plain "$dump" | gzip -dc; }

existing=$(mysql "${CONN_ARGS[@]}" -N -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()" "$DB_NAME")
if [ "$existing" != "0" ] && [ "${RESTORE_FORCE:-0}" != "1" ]; then
  die "$DB_NAME already has $existing tables. Restore into an empty database, or set RESTORE_FORCE=1 to overwrite."
fi

echo "Checking $dump ..."
sql | tail -n 1 | grep -q 'Dump completed' || die "the dump is incomplete or cannot be decrypted"

echo "Loading into $DB_NAME on $DB_HOST ..."
sql | mysql "${CONN_ARGS[@]}" "$DB_NAME"

echo "Rows per table:"
for table in $(mysql "${CONN_ARGS[@]}" -N -e "SHOW TABLES" "$DB_NAME"); do
  printf '  %-28s %s\n' "$table" "$(mysql "${CONN_ARGS[@]}" -N -e "SELECT COUNT(*) FROM \`$table\`" "$DB_NAME")"
done

if [ -n "$uploads" ]; then
  [ -f "$uploads" ] || die "$uploads not found"
  UPLOAD_DIR=$(setting UPLOAD_DIR ./uploads)
  mkdir -p "$(dirname "$UPLOAD_DIR")"
  plain "$uploads" | tar -xzf - -C "$(dirname "$UPLOAD_DIR")"
  echo "Uploads unpacked into $UPLOAD_DIR"
fi
echo "Restore finished."
