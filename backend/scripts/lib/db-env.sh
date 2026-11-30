# shellcheck shell=bash
# Shared by backup.sh and restore.sh. Reads the database settings from the environment, or from
# backend/.env when a variable is not set, and builds the client connection options.

env_file="${ENV_FILE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.env}"

die() {
  echo "error: $*" >&2
  exit 1
}

# setting NAME [DEFAULT]: the environment wins, then backend/.env, then the default. An empty value
# counts as unset (an unset GitHub secret arrives as an empty string).
setting() {
  local name=$1 default=${2-} line
  if [ -n "${!name:-}" ]; then
    printf '%s' "${!name}"
    return
  fi
  if [ -f "$env_file" ]; then
    line=$(grep -E "^${name}=" "$env_file" | tail -n 1 || true)
    if [ -n "$line" ]; then
      line=${line#*=}
      # Drop a trailing "  # comment" and surrounding quotes, like the .env.example lines have.
      printf '%s' "$line" | sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//; s/^"(.*)"$/\1/'
      return
    fi
  fi
  printf '%s' "$default"
}

load_db_settings() {
  DB_HOST=$(setting DB_HOST 127.0.0.1)
  DB_PORT=$(setting DB_PORT 3306)
  DB_USER=$(setting DB_USER "")
  DB_NAME=$(setting DB_NAME "")
  [ -n "$DB_USER" ] && [ -n "$DB_NAME" ] || die "DB_USER and DB_NAME must be set (environment or backend/.env)"
  # The password travels in the environment, never on the command line (where `ps` would show it).
  MYSQL_PWD=$(setting DB_PASSWORD "")
  export MYSQL_PWD

  CONN_ARGS=(--host="$DB_HOST" --port="$DB_PORT" --user="$DB_USER" --default-character-set=utf8mb4)
  if [ "$(setting DB_SSL false)" = "true" ]; then
    # Hosted databases (TiDB Cloud): TLS with the certificate and host name verified.
    CONN_ARGS+=(--ssl-mode=VERIFY_IDENTITY)
    local ca=${DB_SSL_CA:-/etc/ssl/certs/ca-certificates.crt}
    [ -f "$ca" ] && CONN_ARGS+=(--ssl-ca="$ca")
  fi
}
