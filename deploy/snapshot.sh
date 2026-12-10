#!/bin/sh
# Snapshot helpers for the embedded PostgreSQL (sourced by entrypoint.sh).
# Also runnable on its own: `sh deploy/snapshot.sh dump` (used by the deploy freeze in server.ts).
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
BUCKET="${BUCKET:-${STATE_BUCKET:-}}"
SNAP="${SNAP:-/tmp/wijaha.dump}"
LOCKDIR="${LOCKDIR:-/tmp/wijaha.dumplock}"
LOCK_WAIT="${LOCK_WAIT:-90}"     # seconds to wait for another dump to finish (SIGTERM uses less: 10 s budget)
PUT_TIMEOUT="${PUT_TIMEOUT:-90}" # curl --max-time for one upload
PUT_OUT="${PUT_OUT:-/tmp/wijaha.put}"
FROZEN=/tmp/wijaha.frozen   # written by server.ts during a deploy: holds the epoch second the freeze ends

# True while a deploy freeze is active: the snapshot taken at the freeze is final for this revision,
# and the next revision restores it, so this instance must not write another one.
frozen() { [ -f "$FROZEN" ] && [ "$(date +%s)" -lt "$(cat "$FROZEN" 2>/dev/null || echo 0)" ]; }

# Deletes superseded snapshot copies older than 7 days (names carry their UTC time).
prune_superseded() {
  cutoff="wijaha.dump.superseded-$(date -u -d '7 days ago' +%Y%m%dT%H%M%SZ)"
  tok="$(token)"; [ -n "$tok" ] || return 0
  curl -sf --max-time 30 -H "Authorization: Bearer $tok" \
    "https://storage.googleapis.com/storage/v1/b/$BUCKET/o?prefix=wijaha.dump.superseded-&fields=items(name)" \
    | grep -o '"wijaha\.dump\.superseded-[0-9TZ]*"' | tr -d '"' | while read -r name; do
      if [ "$name" != "$cutoff" ] && [ "$(printf '%s\n%s\n' "$name" "$cutoff" | LC_ALL=C sort | head -n 1)" = "$name" ]; then
        curl -sf --max-time 30 -X DELETE -H "Authorization: Bearer $tok" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/$name" >/dev/null \
          && echo "pruned old gs://$BUCKET/$name"
      fi
    done
  return 0
}

token() { curl -sf --max-time 15 --retry 2 -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p'; }
GENFILE="${GENFILE:-/tmp/wijaha.gen}"   # generation of the snapshot this instance restored or last wrote (shared by the dumper and SIGTERM handler)
gen_of() { sed -n 's/.*"generation": *"\([0-9]*\)".*/\1/p' | head -n 1; }
snap_get() {
  curl -sf -H "Authorization: Bearer $(token)" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump?fields=generation" | gen_of > "$GENFILE" || true
  curl -sf -H "Authorization: Bearer $(token)" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump?alt=media" -o "$SNAP"
}
# One upload attempt. Sets PUT_CODE (3-digit HTTP status, 000 = no answer), PUT_EXIT (curl exit code)
# and PUT_ERR (curl's own error text). The body goes to a fresh $PUT_OUT: an earlier attempt's body
# (for example the storage#object of the last good upload) must never be read as this attempt's answer.
put_once() {
  rm -f "$PUT_OUT" "$PUT_OUT.err"
  PUT_EXIT=0
  PUT_CODE="$(curl -sS --max-time "$PUT_TIMEOUT" -o "$PUT_OUT" -w '%{http_code}' -X POST -H "Authorization: Bearer $1" \
    -H "Content-Type: application/octet-stream" --data-binary @"$SNAP" "$2" 2>"$PUT_OUT.err")" || PUT_EXIT=$?
  PUT_CODE="$(printf '%s' "$PUT_CODE" | tr -cd '0-9' | tail -c 3)"
  [ -n "$PUT_CODE" ] || PUT_CODE=000
  PUT_ERR="$(head -c 300 "$PUT_OUT.err" 2>/dev/null | tr '\n' ' ')"
}
# True when $PUT_OUT holds the storage#object answer for wijaha.dump (with its new generation).
put_body_is_object() {
  [ -s "$PUT_OUT" ] && grep -q '"kind": *"storage#object"' "$PUT_OUT" && grep -q '"name": *"wijaha\.dump"' "$PUT_OUT" \
    && [ -n "$(gen_of < "$PUT_OUT")" ]
}
md5_b64() { node -e "process.stdout.write(require('crypto').createHash('md5').update(require('fs').readFileSync(process.argv[1])).digest('base64'))" "$1"; }
# After an upload with no usable answer (timeout, reset): asks GCS whether the object now holds exactly
# this dump. If it does, the upload landed; its generation is recorded so the next write's
# ifGenerationMatch is right (otherwise it would 412 against our own write and keep a bogus superseded copy).
put_landed_anyway() {
  meta="$(curl -sS --max-time 20 -H "Authorization: Bearer $1" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump?fields=generation,md5Hash" 2>/dev/null)" || return 1
  remote_md5="$(printf '%s' "$meta" | sed -n 's/.*"md5Hash": *"\([^"]*\)".*/\1/p' | head -n 1)"
  remote_gen="$(printf '%s' "$meta" | gen_of)"
  [ -n "$remote_md5" ] && [ -n "$remote_gen" ] && [ "$remote_md5" = "$(md5_b64 "$SNAP")" ] || return 1
  echo "$remote_gen" > "$GENFILE"
}
# Writes with ifGenerationMatch, so a snapshot written by another instance after ours (for example the
# previous revision's final SIGTERM snapshot during a deploy) is never overwritten silently: it is kept
# as wijaha.dump.superseded-<time> for a manual merge, then this instance's snapshot becomes current.
# Success = a 2xx answer whose body is the new storage#object (or, with no answer at all, GCS already
# holding exactly this dump). Failures set PUT_REASON with the HTTP status, curl's exit code and error.
snap_put() {
  url="https://storage.googleapis.com/upload/storage/v1/b/$BUCKET/o?uploadType=media&name=wijaha.dump"
  g="$(cat "$GENFILE" 2>/dev/null || true)"
  tok="$(token)"
  [ -n "$tok" ] || { PUT_REASON="no access token from the metadata server"; return 1; }
  put_once "$tok" "$url${g:+&ifGenerationMatch=$g}"
  if [ "$PUT_CODE" = 412 ]; then
    keep="wijaha.dump.superseded-$(date -u +%Y%m%dT%H%M%SZ)"
    curl -sf --max-time 30 -X POST -H "Authorization: Bearer $tok" -H "Content-Length: 0" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump/copyTo/b/$BUCKET/o/$keep" >/dev/null \
      && echo "SNAPSHOT CONFLICT: a newer snapshot from another instance was kept as gs://$BUCKET/$keep" >&2 \
      || { PUT_REASON="SNAPSHOT CONFLICT: could not keep the other snapshot; not overwriting"; return 1; }
    put_once "$tok" "$url"
  fi
  case "$PUT_CODE" in
    2??|000)
      # 000 with an object body: GCS answered, then curl failed (for example timed out closing the stream).
      if put_body_is_object; then gen_of < "$PUT_OUT" > "$GENFILE"; return 0; fi
      if put_landed_anyway "$tok"; then
        echo "snapshot upload answer unusable (HTTP $PUT_CODE, curl exit $PUT_EXIT${PUT_ERR:+: $PUT_ERR}) but GCS holds this dump (generation $(cat "$GENFILE")); counted as saved" >&2
        return 0
      fi ;;
  esac
  # 000 + curl exit 28 = no answer within PUT_TIMEOUT s. Seen when Cloud Run throttles CPU between requests.
  PUT_REASON="upload HTTP $PUT_CODE, curl exit $PUT_EXIT${PUT_ERR:+ ($PUT_ERR)}${g:+, ifGenerationMatch=$g}: $(head -c 200 "$PUT_OUT" 2>/dev/null | tr '\n' ' ')"
  return 1
}
# Returns non-zero on failure (the dumper then keeps the change pending and tries again on its next
# check) and logs the reason of every failed attempt. $1 = attempts (the SIGTERM path uses 1: 10 s budget).
dump_db() {
  tries="${1:-3}"; n=1; reason=""
  # One dump at a time (the dumper loop, the SIGTERM handler and the deploy freeze can overlap).
  # The lock records its holder's pid: a holder that died (the SIGTERM handler kills the periodic dumper
  # mid-upload) leaves a stale lock, which is taken over at once instead of waiting out the 10 s SIGTERM budget.
  w=0
  until mkdir "$LOCKDIR" 2>/dev/null; do
    holder="$(cat "$LOCKDIR/pid" 2>/dev/null || true)"
    if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then
      echo "snapshot: taking over a stale lock from dead pid $holder" >&2
      rm -rf "$LOCKDIR"; continue
    fi
    w=$((w + 1)); [ "$w" -le "$LOCK_WAIT" ] || { echo "snapshot FAILED: another dump (pid ${holder:-?}) held the lock for $LOCK_WAIT s" >&2; return 1; }
    sleep 1
  done
  sh -c 'echo $PPID' > "$LOCKDIR/pid"   # this shell's own pid ($$ is the parent's inside a subshell)
  rc=1
  dump_db_inner "$tries" && rc=0
  rm -rf "$LOCKDIR" 2>/dev/null || true
  return $rc
}
dump_db_inner() {
  tries="$1"; n=1; reason=""
  while [ "$n" -le "$tries" ]; do
    PUT_REASON=""
    if ! $PGBIN/pg_dump -h 127.0.0.1 -U postgres -Fc wijaha -f "$SNAP.tmp" 2>/tmp/wijaha.pgdump.err; then
      reason="pg_dump: $(tail -c 300 /tmp/wijaha.pgdump.err | tr '\n' ' ')"
    elif ! mv "$SNAP.tmp" "$SNAP"; then
      reason="could not move the dump into place"
    elif ! snap_put; then
      reason="${PUT_REASON:-upload failed}"
    else
      echo "snapshot saved ($(wc -c < "$SNAP") bytes)"
      return 0
    fi
    echo "snapshot attempt $n/$tries failed: $reason" >&2
    n=$((n + 1))
    [ "$n" -le "$tries" ] && sleep $((n * 5))
  done
  echo "snapshot FAILED after $tries attempt(s): $reason (will retry on the next check)" >&2
  return 1
}


if [ "${1:-}" = dump ]; then
  [ -n "$BUCKET" ] || { echo "no STATE_BUCKET" >&2; exit 1; }
  dump_db 2
fi
