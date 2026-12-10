#!/bin/sh
set -eu

# Keys come from the environment (Secret Manager) when set; otherwise generated per instance.
gen() { node -e "process.stdout.write(require('crypto').randomBytes($1).toString('hex'))"; }
export FIELD_ENCRYPTION_KEY="${FIELD_ENCRYPTION_KEY:-$(gen 32)}"
export IP_HASH_SALT="${IP_HASH_SALT:-$(gen 24)}"
export SESSION_SECRET="${SESSION_SECRET:-$(gen 32)}"

if [ -n "${DATABASE_URL:-}" ]; then
  # Persistent mode A: an external PostgreSQL (with pgvector) is configured. Nothing is stored in the container.
  echo "Using external database (DATABASE_URL)."
  npm run db:migrate
  npm run db:seed   # idempotent: inserts only what is missing
  (npm run kb:reindex -- --soft >/dev/null 2>&1 &) || true
  exec ./node_modules/.bin/tsx server.ts
fi

# Embedded PostgreSQL. With STATE_BUCKET set, snapshots (pg_dump) are kept in Cloud Storage and restored on start.
PGBIN=/usr/lib/postgresql/16/bin
PGDATA=/tmp/pgdata
BUCKET="${STATE_BUCKET:-}"
SNAP=/tmp/wijaha.dump

. "$(dirname "$0")/snapshot.sh"

mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
su postgres -c "$PGBIN/initdb -D $PGDATA -A trust -E UTF8 >/dev/null"
su postgres -c "$PGBIN/pg_ctl -D $PGDATA -o '-c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=40' -w -s start"

PSQL="$PGBIN/psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c "CREATE DATABASE wijaha"
$PSQL -c "CREATE ROLE app_user LOGIN PASSWORD 'preview' NOSUPERUSER NOBYPASSRLS"

RESTORED=0
if [ -n "$BUCKET" ] && snap_get; then
  # The dump carries the vector extension; errors on pre-existing objects are tolerated, then we verify the data.
  $PGBIN/pg_restore -h 127.0.0.1 -U postgres -d wijaha --no-owner --no-acl "$SNAP" >/dev/null 2>&1 || true
  if [ "$($PSQL -At -d wijaha -c "select count(*) from knowledge_rules" 2>/dev/null || echo 0)" -gt 0 ]; then
    RESTORED=1
    echo "Restored snapshot from gs://$BUCKET/wijaha.dump"
  else
    echo "Snapshot unusable; rebuilding from scratch" >&2
    $PSQL -c "DROP DATABASE wijaha" && $PSQL -c "CREATE DATABASE wijaha"
  fi
fi
[ "$RESTORED" = 1 ] || $PSQL -d wijaha -c "CREATE EXTENSION IF NOT EXISTS vector"

npm run db:migrate
$PSQL -d wijaha -c "GRANT USAGE ON SCHEMA public TO app_user; GRANT ALL ON ALL TABLES IN SCHEMA public TO app_user; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO app_user;"
SQL_USER=postgres npm run db:seed   # idempotent: adds what is missing; never overwrites reviewed or edited rules
$PSQL -d wijaha -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO app_user; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO app_user;"

./node_modules/.bin/tsx server.ts &
SERVER_PID=$!

if [ -n "$BUCKET" ]; then
  # A restored database equals the bucket copy; dump only a freshly built one.
  [ "$RESTORED" = 1 ] || dump_db || true
  (prune_superseded || true) &
  (
    last="$($PSQL -At -d wijaha -c "select coalesce(sum(tup_inserted+tup_updated+tup_deleted),0) from pg_stat_database where datname='wijaha'")"
    while true; do
      sleep 45
      now="$($PSQL -At -d wijaha -c "select coalesce(sum(tup_inserted+tup_updated+tup_deleted),0) from pg_stat_database where datname='wijaha'" 2>/dev/null || echo "$last")"
      if frozen; then continue; fi
      if [ "$now" != "$last" ]; then dump_db && last="$now"; fi
    done
  ) &
  DUMPER_PID=$!
fi
DUMPER_PID="${DUMPER_PID:-}"

# Stops the periodic dumper and whatever it is running (pg_dump, a curl upload): killing only the
# subshell left its curl running and its lock held, so the final snapshot below waited on the lock
# until Cloud Run's SIGKILL and was never written.
stop_dumper() {
  [ -n "${DUMPER_PID:-}" ] || return 0
  kill -STOP "$DUMPER_PID" 2>/dev/null || true   # freeze it so it starts nothing new while its children are listed
  kids=""
  for s in /proc/[0-9]*/stat; do
    p="${s#/proc/}"; p="${p%/stat}"
    if [ "$(sed -n 's/.*) [A-Za-z] \([0-9]*\) .*/\1/p' "$s" 2>/dev/null)" = "$DUMPER_PID" ]; then kids="$kids $p"; fi
  done
  kill "$DUMPER_PID" $kids 2>/dev/null || true
  kill -CONT "$DUMPER_PID" 2>/dev/null || true    # a stopped process only acts on SIGTERM once continued
  return 0
}

shutdown() {
  if [ -n "$BUCKET" ] && frozen; then
    echo "SIGTERM: deploy freeze active, the freeze snapshot is final (the next revision restored it)"
    stop_dumper
  else
    echo "SIGTERM: final snapshot"
    # Cloud Run allows 10 s after SIGTERM: short lock wait and upload timeout so a failure is still logged.
    [ -n "$BUCKET" ] && { stop_dumper; LOCK_WAIT=3 PUT_TIMEOUT=7 dump_db 1 || true; }
  fi
  kill "$SERVER_PID" 2>/dev/null || true
  su postgres -c "$PGBIN/pg_ctl -D $PGDATA -m fast -w stop" >/dev/null 2>&1 || true
  exit 0
}
trap shutdown TERM INT
wait "$SERVER_PID"
