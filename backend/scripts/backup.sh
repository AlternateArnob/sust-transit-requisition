#!/usr/bin/env bash
# Backs up the database (and the upload directory when files live on disk).
#
#   npm run backup                       # from backend/, settings from backend/.env
#   DB_HOST=... DB_USER=... DB_PASSWORD=... DB_NAME=... DB_SSL=true BACKUP_PASSPHRASE=... bash scripts/backup.sh
#
# Writes to $BACKUP_DIR (default ./backups):
#   <db>_<UTC time>.sql.gz            full dump: schema, data (binary-safe) and the migration table
#   <db>_<UTC time>.uploads.tar.gz    the upload directory (only when STORAGE_DRIVER=disk)
#   <db>_<UTC time>.sha256            checksums of the files above
# With BACKUP_PASSPHRASE set, each file is encrypted with GnuPG (AES-256) and gets a .gpg suffix;
# do that for every backup that leaves this machine: the dump holds emails, phone numbers and
# signature images. Files older than BACKUP_KEEP_DAYS (default 14) are deleted from $BACKUP_DIR.
set -euo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. scripts/lib/db-env.sh

load_db_settings
command -v mysqldump >/dev/null || die "mysqldump not found (install mysql-client)"

BACKUP_DIR=$(setting BACKUP_DIR ./backups)
KEEP_DAYS=$(setting BACKUP_KEEP_DAYS 14)
PASSPHRASE=$(setting BACKUP_PASSPHRASE "")
STORAGE_DRIVER=$(setting STORAGE_DRIVER disk)
UPLOAD_DIR=$(setting UPLOAD_DIR ./uploads)
[ -z "$PASSPHRASE" ] || command -v gpg >/dev/null || die "BACKUP_PASSPHRASE is set but gpg is not installed"

stamp=$(date -u +%Y%m%d_%H%M%SZ)
mkdir -p "$BACKUP_DIR"
base="$BACKUP_DIR/${DB_NAME}_${stamp}"
trap 'rm -f "$base.sql.gz" "$base.uploads.tar.gz"' ERR   # never leave a half-written backup behind

# --single-transaction: a consistent snapshot without locking the live tables (InnoDB / TiDB).
# --hex-blob: the file_blobs bytes survive as text. --column-statistics=0 and --no-tablespaces keep
# a MySQL 8 client working against TiDB and against users without the PROCESS privilege.
mysqldump "${CONN_ARGS[@]}" \
  --single-transaction --quick --skip-lock-tables --hex-blob \
  --no-tablespaces --column-statistics=0 --set-gtid-purged=OFF \
  "$DB_NAME" | gzip -9 >"$base.sql.gz"

# A dump that was cut short must never pass for a backup: mysqldump ends a complete one with this line.
gzip -t "$base.sql.gz"
gzip -dc "$base.sql.gz" | tail -n 1 | grep -q 'Dump completed' || die "the dump is incomplete"

files=("$base.sql.gz")
if [ "$STORAGE_DRIVER" = "disk" ] && [ -d "$UPLOAD_DIR" ]; then
  tar -czf "$base.uploads.tar.gz" -C "$(dirname "$UPLOAD_DIR")" "$(basename "$UPLOAD_DIR")"
  files+=("$base.uploads.tar.gz")
fi

final=()
for file in "${files[@]}"; do
  if [ -n "$PASSPHRASE" ]; then
    printf '%s' "$PASSPHRASE" | gpg --batch --yes --quiet --pinentry-mode loopback \
      --passphrase-fd 0 --symmetric --cipher-algo AES256 -o "$file.gpg" "$file"
    rm -f "$file"
    final+=("$file.gpg")
  else
    final+=("$file")
  fi
done
trap - ERR

(cd "$BACKUP_DIR" && sha256sum "${final[@]##*/}" >"${DB_NAME}_${stamp}.sha256")
find "$BACKUP_DIR" -maxdepth 1 -type f -name "${DB_NAME}_*" -mtime +"$KEEP_DAYS" -delete

echo "Backup of ${DB_NAME} written to ${BACKUP_DIR}:"
for file in "${final[@]}" "$BACKUP_DIR/${DB_NAME}_${stamp}.sha256"; do
  printf '  %s (%s)\n' "${file##*/}" "$(du -h "$file" | cut -f1)"
done
[ -n "$PASSPHRASE" ] || echo "Not encrypted (BACKUP_PASSPHRASE is not set): keep these files private."
