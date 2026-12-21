#!/bin/sh
# Runs once, at image build time (Dockerfile): work that would otherwise repeat on every cold start.
set -eu
PGBIN=/usr/lib/postgresql/16/bin
PGDATA=/var/lib/wijaha-pg

# 1. An empty cluster with the database, the app role and pgvector. No user data: that comes from the snapshot.
mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
su postgres -c "$PGBIN/initdb -D $PGDATA -A trust -E UTF8 >/dev/null"
su postgres -c "$PGBIN/pg_ctl -D $PGDATA -o '-c listen_addresses=127.0.0.1 -c fsync=off' -w -s start"
PSQL="$PGBIN/psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c "CREATE DATABASE wijaha"
$PSQL -c "CREATE ROLE app_user LOGIN PASSWORD 'preview' NOSUPERUSER NOBYPASSRLS"
$PSQL -d wijaha -c "CREATE EXTENSION IF NOT EXISTS vector"
su postgres -c "$PGBIN/pg_ctl -D $PGDATA -m fast -w -s stop"

# 2. The id of the code migrations and seed depend on. Generous on purpose: any change under these paths runs them again.
find drizzle src/db src/shared src/server package-lock.json deploy/entrypoint.sh -type f ! -name '*.test.ts' | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1 > dist-server/code-id

# 3. V8's compiled form of the server bundle (importing it does not start the server).
NODE_COMPILE_CACHE=/app/dist-server/compile-cache node -e "import('/app/dist-server/server.mjs').then(() => { require('node:module').flushCompileCache(); process.exit(0); })"
