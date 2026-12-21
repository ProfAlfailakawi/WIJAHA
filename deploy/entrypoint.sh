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
  NODE_ENV=development SEED_DEMO_ACCOUNTS=false npm run db:seed   # idempotent: inserts only what is missing
  (npm run kb:reindex -- --soft >/dev/null 2>&1 &) || true
  exec node dist-server/server.mjs
fi

# Embedded PostgreSQL. With STATE_BUCKET set, snapshots (pg_dump) are kept in Cloud Storage and restored on start.
PGBIN=/usr/lib/postgresql/16/bin
PGDATA=/var/lib/wijaha-pg
BUCKET="${STATE_BUCKET:-}"
SNAP=/tmp/wijaha.dump

. "$(dirname "$0")/snapshot.sh"

# The cluster (database wijaha, role app_user, vector extension) is made at image build time: deploy/prepare-image.sh.
# Cold start: the snapshot downloads and the server code loads while PostgreSQL starts.
export DB_READY_FILE=/tmp/wijaha.db-ready
rm -f "$DB_READY_FILE"
GET_PID=""
if [ -n "$BUCKET" ]; then snap_get & GET_PID=$!; fi
NODE_COMPILE_CACHE=/app/dist-server/compile-cache node dist-server/server.mjs &
SERVER_PID=$!

su postgres -c "$PGBIN/pg_ctl -D $PGDATA -o '-c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=40' -w -s start"
PSQL="$PGBIN/psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q"

RESTORED=0
GOT=1
if [ -n "$GET_PID" ]; then GOT=0; wait "$GET_PID" || GOT=$?; fi
if [ "$GOT" = 2 ]; then
  echo "The snapshot could not be read; not starting on an empty database" >&2
  exit 1
fi
if [ "$GOT" = 0 ]; then
  # The dump carries the vector extension; errors on pre-existing objects are tolerated, then we verify the data.
  $PGBIN/pg_restore -h 127.0.0.1 -U postgres -d wijaha --no-owner --no-acl "$SNAP" >/dev/null 2>&1 || true
  if [ "$($PSQL -At -d wijaha -c "select count(*) from knowledge_rules" 2>/dev/null || echo 0)" -gt 0 ]; then
    RESTORED=1
    echo "Restored snapshot from gs://$BUCKET/wijaha.dump"
  else
    echo "Snapshot unusable; rebuilding from scratch" >&2
    $PSQL -c "DROP DATABASE wijaha" && $PSQL -c "CREATE DATABASE wijaha" && $PSQL -d wijaha -c "CREATE EXTENSION IF NOT EXISTS vector"
  fi
fi

grant_app() { $PSQL -d wijaha -c "GRANT USAGE ON SCHEMA public TO app_user; GRANT ALL ON ALL TABLES IN SCHEMA public TO app_user; GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO app_user;"; }

# Migrations and the reference seed depend only on the code. The database records which code last ran them (boot.prepared,
# saved with the next snapshot), so they run once per release instead of on every cold start.
CODE_ID="$(cat /app/dist-server/code-id)"
PREPARED="$($PSQL -At -d wijaha -c "select code_id from boot.prepared" 2>/dev/null || true)"
if [ "$RESTORED" = 1 ] && [ -n "$CODE_ID" ] && [ "$PREPARED" = "$CODE_ID" ]; then
  echo "Schema and reference data are current; migrate and seed skipped"
  grant_app
else
  npm run db:migrate
  grant_app
  # The seed script refuses NODE_ENV=production; it loads the reference catalogue (rules, scenarios, plans) only, never accounts.
  NODE_ENV=development SEED_DEMO_ACCOUNTS=false SQL_USER=postgres npm run db:seed   # idempotent: adds what is missing; never overwrites reviewed or edited rules
  grant_app
  $PSQL -d wijaha -c "CREATE SCHEMA IF NOT EXISTS boot; DROP TABLE IF EXISTS boot.prepared; CREATE TABLE boot.prepared AS SELECT '$CODE_ID'::text AS code_id"
fi

if [ -n "$BUCKET" ]; then
  # A restored database equals the bucket copy (plus what migrate/seed recreate on every start): record
  # its WAL position so an instance that only served reads uploads nothing; dump only a freshly built one.
  if [ "$RESTORED" = 1 ]; then current_lsn > "$LSNFILE"; fi
fi
: > "$DB_READY_FILE"   # the server opens its port now
if [ -n "$BUCKET" ]; then
  [ "$RESTORED" = 1 ] || dump_db || true
  (prune_superseded || true) &
  # No periodic dumper. Cloud Run gives CPU only while a request is open, so a background upload
  # between requests was throttled and died (curl exit 16/18/55). Snapshots are taken instead:
  #  - inside every write's request, before its response (server.ts, src/server/snapshot/in-request.ts);
  #  - by the deploy freeze (cloudbuild.yaml -> /internal/freeze);
  #  - on SIGTERM (below).
fi
DUMPER_PID=""   # kept for stop_dumper (no-op while no periodic dumper runs)

shutdown() {
  if [ -n "$BUCKET" ] && frozen; then
    echo "SIGTERM: deploy freeze active, the freeze snapshot is final (the next revision restored it)"
    stop_dumper "$DUMPER_PID" "$$"
  else
    echo "SIGTERM: final snapshot"
    if [ -n "$BUCKET" ]; then
      : > "$STOPPING"   # requests arriving from now on leave it to this final snapshot
      stop_dumper "$DUMPER_PID" "$$"
      settle_requests 12   # up to 1.2 s for write handlers in progress; then stop a request snapshot in flight
      # Cloud Run sends SIGKILL 10 s after SIGTERM. `final` uses short lock/token/upload timeouts, and
      # `timeout 7` (which signals the whole process group, curl and pg_dump included) bounds it, so the
      # outcome is always logged before the SIGKILL.
      rc=0
      STATE_BUCKET="$BUCKET" SNAP="$SNAP" PGBIN="$PGBIN" timeout -k 0.3 7 sh "$(dirname "$0")/snapshot.sh" final || rc=$?
      if [ "$rc" = 124 ] || [ "$rc" = 137 ]; then
        echo "SIGTERM: final snapshot FAILED: still running after 7 s, killed (writes since the last saved snapshot are lost)" >&2
      elif [ "$rc" != 0 ]; then
        echo "SIGTERM: final snapshot FAILED (exit $rc); writes since the last saved snapshot are lost" >&2
      fi
    fi
  fi
  kill "$SERVER_PID" 2>/dev/null || true
  su postgres -c "$PGBIN/pg_ctl -D $PGDATA -m fast -w stop" >/dev/null 2>&1 || true
  exit 0
}
trap shutdown TERM INT
wait "$SERVER_PID"
