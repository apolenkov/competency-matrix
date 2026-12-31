#!/bin/sh
# Copies of the database in /backups. "once" makes one copy, "nightly" makes one every 24 hours.
# Stays shell: the PostgreSQL image has no Node.
set -eu
umask 077

KEEP_DAYS=30
DAY_SECONDS=86400

# The name of the database reaches psql as a parameter, never as a part of the statement.
accept_connections() {
  psql --dbname=postgres --quiet --set=ON_ERROR_STOP=1 --set=db="$1" <<'SQL'
ALTER DATABASE :"db" WITH ALLOW_CONNECTIONS true;
SQL
}

# The application reconnects at once, so new connections are refused before the old ones are ended.
swap() {
  psql --dbname=postgres --quiet --set=ON_ERROR_STOP=1 --output=/dev/null \
    --set=db="$PGDATABASE" --set=fresh="$1" --set=kept="$2" <<'SQL'
ALTER DATABASE :"db" WITH ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend("pid") FROM "pg_stat_activity" WHERE "datname" = :'db';
BEGIN;
ALTER DATABASE :"db" RENAME TO :"kept";
ALTER DATABASE :"fresh" RENAME TO :"db";
COMMIT;
SQL
}

baseline() {
  psql --dbname="$1" -XqAt --set=ON_ERROR_STOP=1 <<'SQL'
SELECT encode(
  sha256(
    convert_to(
      string_agg(migration_name || ':' || checksum, E'\n' ORDER BY started_at, finished_at, migration_name),
      'UTF8'
    )
  ),
  'hex'
)
FROM "_prisma_migrations"
HAVING count(*) > 0
  AND bool_and(
    migration_name IS NOT NULL
    AND length(migration_name) > 0
    AND started_at IS NOT NULL
    AND finished_at IS NOT NULL
    AND rolled_back_at IS NULL
    AND length(checksum) = 64
  );
SQL
}

copy() {
  target="/backups/matrix-$(date -u +%Y%m%dT%H%M%SZ).dump"
  # The final name appears only when the copy is complete. One chain: "copy ||" below switches "set -e" off in here.
  pg_dump --format=custom --file="$target.partial" &&
    mv "$target.partial" "$target" &&
    find /backups -name 'matrix-*.dump*' -mtime "+$KEEP_DAYS" -delete &&
    echo "Copy is ready: $target"
}

case "${1:-}" in
  once) copy ;;
  nightly)
    while true; do
      sleep "$DAY_SECONDS"
      copy || echo "The copy failed, the next one is in 24 hours" >&2
    done
    ;;
  restore)
    # Into a new database: a later migration may have added tables that hold the old ones in place.
    # The present database keeps its data under another name.
    source="/backups/$(basename "${2:?name of the copy}")"
    fresh="${PGDATABASE}_restored"
    kept="${PGDATABASE}_before_$(date -u +%Y%m%dT%H%M%SZ)"
    createdb "$fresh"
    # Only remove the database created by this attempt, including on a failed baseline query.
    trap 'dropdb --if-exists "$fresh"' EXIT
    pg_restore --no-owner --exit-on-error --dbname="$fresh" "$source"
    current=$(baseline "$PGDATABASE")
    restored=$(baseline "$fresh")
    if [ -z "$current" ] || [ "$restored" != "$current" ]; then
      echo "Incompatible database migration" >&2
      exit 1
    fi
    # Whatever fails on the way, the working database takes connections again.
    trap 'accept_connections "$PGDATABASE"; dropdb --if-exists "$fresh"' EXIT
    swap "$fresh" "$kept"
    trap - EXIT
    accept_connections "$kept"
    echo "Restored from $source. The former database is $kept"
    ;;
  *)
    echo "Usage: backup.sh once | nightly | restore matrix-....dump" >&2
    exit 2
    ;;
esac
