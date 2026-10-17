#!/bin/bash
# Manage the PostgreSQL + TimescaleDB schema (Neon by default).
# Usage: scripts/db.sh migrate|seed|verify|psql [psql args...]
# DB_URL overrides NEON_DATABASE_URL (local test databases); DB_DOCKER_NETWORK
# attaches the psql container to a Docker network. The URL is never printed.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"
# shellcheck source=load-env.sh
. "$REPO_ROOT/scripts/load-env.sh"

usage() {
  printf '%s\n' 'usage: scripts/db.sh migrate|seed|verify|psql [args...]' >&2
  exit 2
}

[ "$#" -ge 1 ] || usage
cmd="$1"
shift

url="${DB_URL:-${NEON_DATABASE_URL:-}}"
if [ -z "$url" ]; then
  printf '%s\n' 'DB_URL_MISSING'
  exit 1
fi
if [ "$cmd" != psql ]; then
  if [ -n "${DB_URL:-}" ]; then printf '%s\n' 'DB_TARGET=local'; else printf '%s\n' 'DB_TARGET=neon'; fi
fi

# psql from the official image; the host has no client. Arguments pass through.
psql() {
  docker run --rm -i ${DB_DOCKER_NETWORK:+--network "$DB_DOCKER_NETWORK"} \
    -e DBURL="$url" -v "$REPO_ROOT/db:/db:ro" postgres:18-alpine \
    sh -c 'psql "$DBURL" -v ON_ERROR_STOP=1 -qAt "$@"' -- "$@"
}

migrate() {
  local applied file version
  psql -c 'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz DEFAULT now())'
  applied="$(psql -c 'SELECT version FROM schema_migrations')"
  for file in "$REPO_ROOT"/db/migrations/*.sql; do
    version="$(basename "$file")"
    if printf '%s\n' "$applied" | grep -qxF -- "$version"; then
      continue
    fi
    # One transaction: the file and its version row commit together or not at all.
    psql --single-transaction -f "/db/migrations/$version" \
      -c "INSERT INTO schema_migrations (version) VALUES ('$version')"
    printf 'DB_MIGRATED|version=%s\n' "$version"
  done
  printf '%s\n' 'DB_MIGRATE_OK'
}

seed() {
  node "$REPO_ROOT/scripts/db-seed.mjs" | psql --single-transaction
  printf '%s\n' 'DB_SEED_OK'
}

# Each line is name|ok, where ok is t or f.
verify() {
  local result line
  result="$(psql <<'SQL'
SELECT 'products', (SELECT count(*) FROM products) = 4;
SELECT 'rfid_tags', (SELECT count(*) FROM rfid_tags) = 5;
SELECT 'devices', (SELECT count(*) FROM devices) >= 1;
SELECT 'hypertables', (SELECT count(*) FROM timescaledb_information.hypertables
  WHERE hypertable_name IN ('tag_reads','device_heartbeat','device_events')) = 3;
SELECT 'views', (SELECT count(*) FROM information_schema.views WHERE table_schema = 'public'
  AND table_name IN ('v_revenue_hourly','v_top_products','v_basket_stats','v_checkout_duration',
    'v_device_health','v_unknown_epc','v_auth_events')) = 7;
SQL
)"
  while IFS= read -r line; do
    if [ "${line#*|}" != t ]; then
      printf 'DB_VERIFY_FAIL|check=%s\n' "${line%%|*}"
      exit 1
    fi
  done <<< "$result"
  printf '%s\n' 'DB_VERIFY_OK'
}

case "$cmd" in
  migrate) migrate ;;
  seed) seed ;;
  verify) verify ;;
  psql) psql "$@" ;;
  *) usage ;;
esac
