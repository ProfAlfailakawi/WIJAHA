#!/bin/sh
# Snapshot helpers for the embedded PostgreSQL (sourced by entrypoint.sh).
# Also runnable on its own: `sh deploy/snapshot.sh dump` (the deploy freeze in server.ts),
# `sh deploy/snapshot.sh request` (after a write, inside that request: src/server/snapshot/in-request.ts)
# and `sh deploy/snapshot.sh final` (the SIGTERM handler in entrypoint.sh, under `timeout`).
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
BUCKET="${BUCKET:-${STATE_BUCKET:-}}"
SNAP="${SNAP:-/tmp/wijaha.dump}"
LOCK="${LOCK:-/tmp/wijaha.dumplock}" # symlink whose target is the holder's pid (created atomically by ln -s)
LOCK_WAIT="${LOCK_WAIT:-90}"         # seconds to wait for another dump to finish
PUT_TIMEOUT="${PUT_TIMEOUT:-90}"     # curl --max-time for one upload
COPY_TIMEOUT="${COPY_TIMEOUT:-30}"     # curl --max-time for keeping a superseded copy (412)
VERIFY_TIMEOUT="${VERIFY_TIMEOUT:-20}" # curl --max-time for the "did it land anyway" metadata check
TOKEN_TIMEOUT="${TOKEN_TIMEOUT:-15}"; TOKEN_RETRY="${TOKEN_RETRY:-2}"
FROZEN="${FROZEN:-/tmp/wijaha.frozen}" # written by server.ts during a deploy: holds the epoch second the freeze ends
STOPPING="${STOPPING:-/tmp/wijaha.stopping}" # written by entrypoint.sh on SIGTERM: the final snapshot takes over
LSNFILE="${LSNFILE:-/tmp/wijaha.lsn}"         # WAL position the last saved snapshot covers (server.ts skips a snapshot when it has not moved)
WRITES="${WRITES:-/tmp/wijaha.writes}"        # written by server.ts: write handlers still running
REQPGID="${REQPGID:-/tmp/wijaha.reqsnap.pgid}" # written by server.ts: process group of a request snapshot in flight
current_lsn() { $PGBIN/psql -h 127.0.0.1 -U postgres -At -d wijaha -c 'select pg_current_wal_insert_lsn()' 2>/dev/null || true; }
# SIGTERM, before the final dump: lets running write handlers commit (up to $1 tenths of a second),
# then kills a request snapshot still in flight (its whole process group). Its lock then has a dead
# holder, which the final dump reaps at once instead of waiting for it.
settle_requests() {
  t=0
  while [ "$(cat "$WRITES" 2>/dev/null || echo 0)" != 0 ] && [ "$t" -lt "${1:-15}" ]; do sleep 0.1; t=$((t + 1)); done
  [ "$(cat "$WRITES" 2>/dev/null || echo 0)" = 0 ] || echo "SIGTERM: $(cat "$WRITES") write(s) still running; final snapshot without them" >&2
  g="$(cat "$REQPGID" 2>/dev/null || true)"
  case "$g" in ''|*[!0-9]*) return 0 ;; esac
  members="$(group_members "$g" | tr '\n' ' ')"
  if [ -n "${members% }" ]; then
    # Signal the group, and each member by pid: does not depend on how this shell's `kill` builtin
    # parses a negative pid (dash and bash differ), and catches every process of the group.
    kill -KILL "-$g" 2>/dev/null || true
    kill -KILL $members 2>/dev/null || true
    echo "SIGTERM: stopped the request snapshot in flight (process group $g: $members); the final snapshot covers it"
  fi
  rm -f "$REQPGID"
  return 0
}
# Pids whose process group is $1 (from /proc on Linux, from ps elsewhere).
group_members() {
  if [ -d /proc/self ]; then
    for st in /proc/[0-9]*/stat; do
      p="${st#/proc/}"; p="${p%/stat}"
      [ "$(sed -n 's/.*) [A-Za-z] [0-9]* \([0-9]*\) .*/\1/p' "$st" 2>/dev/null)" = "$1" ] && echo "$p"
    done
  else
    ps -A -o pid= -o pgid= 2>/dev/null | awk -v g="$1" '$2 == g { print $1 }'
  fi
  return 0
}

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

token() { curl -sf --max-time "$TOKEN_TIMEOUT" --retry "$TOKEN_RETRY" -H "Metadata-Flavor: Google" "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p'; }
GENFILE="${GENFILE:-/tmp/wijaha.gen}"   # generation of the snapshot this instance restored or last wrote (shared by every snapshot path)
gen_of() { sed -n 's/.*"generation": *"\([0-9]*\)".*/\1/p' | head -n 1; }
snap_get() {
  # One request: the generation comes from the same answer as the bytes, so the two can never disagree.
  # Returns 0 = restored file in $SNAP, 1 = the bucket has no snapshot (404), 2 = could not be read. Only 1 may lead to a
  # fresh database: building one after a network error would overwrite the real snapshot with an empty one.
  n=1
  while :; do
    code="$(curl -s --max-time 30 -D "$SNAP.headers" -o "$SNAP" -w '%{http_code}' -H "Authorization: Bearer $(token)" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump?alt=media")" || code=000
    if [ "$code" = 200 ]; then
      g="$(tr -d '\r' < "$SNAP.headers" | sed -n 's/^[Xx]-[Gg]oog-[Gg]eneration: *\([0-9]*\)$/\1/p' | tail -n 1)"
      if [ -n "$g" ]; then echo "$g" > "$GENFILE"; return 0; fi
      code="200 without a generation"
    fi
    [ "$code" != 404 ] || return 1
    echo "snapshot download attempt $n/3 failed: HTTP $code" >&2
    [ "$n" -lt 3 ] || return 2
    sleep "$n"; n=$((n + 1))
  done
}
# One upload attempt. Sets PUT_CODE (3-digit HTTP status, 000 = no answer), PUT_EXIT (curl exit code)
# and PUT_ERR (curl's own error text). The body goes to a fresh $PUT_OUT: an earlier attempt's body
# (for example the storage#object of the last good upload) must never be read as this attempt's answer.
put_once() {
  PUT_OUT="${PUT_OUT:-/tmp/wijaha.put.${DUMP_ME:-$$}}"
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
  meta="$(curl -sS --max-time "$VERIFY_TIMEOUT" -H "Authorization: Bearer $1" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump?fields=generation,md5Hash" 2>/dev/null)" || return 1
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
    curl -sf --max-time "$COPY_TIMEOUT" -X POST -H "Authorization: Bearer $tok" -H "Content-Length: 0" "https://storage.googleapis.com/storage/v1/b/$BUCKET/o/wijaha.dump/copyTo/b/$BUCKET/o/$keep" >/dev/null \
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
# This shell's own pid ($$ is the parent's inside a subshell): `sh -c` forked straight from this shell
# reports it as $PPID.
# Sets MY_PID; call it directly, never inside $(...), which would report the substitution's own subshell.
my_pid() { f="$(mktemp)"; sh -c 'echo $PPID' > "$f"; MY_PID="$(cat "$f")"; rm -f "$f"; }

# One dump at a time (a request's snapshot, the startup dump, the SIGTERM handler and the deploy freeze can overlap).
# The lock is a symlink created with `ln -s <pid>`: creation and the holder pid are one atomic step, so
# there is never a lock without a pid. A lock whose holder died (execFile kills a timed-out request or
# freeze snapshot) is removed only by a contender holding the reap
# guard (also an `ln -s` lock), which re-reads the holder under the guard first. Takeovers are therefore
# serialised, and a live lock is never removed: nothing but its holder or a guarded reaper removes it.
# True if pid $1 runs. A zombie (killed, not yet reaped by its parent: a request snapshot killed on
# SIGTERM stays one until Node reaps it) answers kill -0 but holds nothing, so it counts as dead.
alive() {
  kill -0 "$1" 2>/dev/null || return 1
  if [ -r "/proc/$1/stat" ]; then st="$(sed -n 's/.*) \([A-Za-z]\) .*/\1/p' "/proc/$1/stat" 2>/dev/null)"
  else st="$(ps -o stat= -p "$1" 2>/dev/null | cut -c1)"; fi
  [ "$st" != Z ]
}
lock_reap() {
  stale="$1"; me="$2"
  if ! ln -s "$me" "$LOCK.reap" 2>/dev/null; then
    g="$(readlink "$LOCK.reap" 2>/dev/null || true)"
    # A reaper that died holding the guard: drop the guard; the next round takes it.
    if [ -n "$g" ] && ! alive "$g" && mv "$LOCK.reap" "$LOCK.reap.dead.$me" 2>/dev/null; then
      [ "$(readlink "$LOCK.reap.dead.$me" 2>/dev/null)" = "$g" ] || ln -s "$(readlink "$LOCK.reap.dead.$me")" "$LOCK.reap" 2>/dev/null || true
      rm -f "$LOCK.reap.dead.$me"
    fi
    return 1
  fi
  if [ "$(readlink "$LOCK" 2>/dev/null || true)" = "$stale" ]; then
    rm -f "$LOCK" && echo "snapshot: took over a stale lock from dead pid $stale" >&2
  fi
  rm -f "$LOCK.reap"
}
lock_take() {
  me="$1"; w=0
  while ! ln -s "$me" "$LOCK" 2>/dev/null; do
    holder="$(readlink "$LOCK" 2>/dev/null || true)"
    if [ -n "$holder" ] && ! alive "$holder"; then
      lock_reap "$holder" "$me" || sleep 0.1
      continue
    fi
    w=$((w + 1)); [ "$w" -le "$LOCK_WAIT" ] || { echo "snapshot FAILED: another dump (pid ${holder:-?}) held the lock for $LOCK_WAIT s" >&2; return 1; }
    sleep 1
  done
}
lock_release() { [ "$(readlink "$LOCK" 2>/dev/null)" = "$1" ] && rm -f "$LOCK"; return 0; }

# Returns non-zero on failure (server.ts then retries on the next request, since the WAL position
# recorded in $LSNFILE did not move) and logs the reason of every failed attempt. $1 = attempts (the SIGTERM path uses 1).
dump_db() {
  my_pid; me="$MY_PID"; DUMP_ME="$me"
  lock_take "$me" || return 1
  rc=1
  dump_db_inner "${1:-3}" "$me" && rc=0
  lock_release "$me"
  return $rc
}
# Each run dumps to its own file (an orphan pg_dump of a killed run may still be writing its own), and a
# dump reaches $SNAP, and so the bucket, only after pg_restore can read its table of contents.
dump_db_inner() {
  tries="$1"; tmp="$SNAP.tmp.$2"; err="/tmp/wijaha.pgdump.err.$2"; n=1; reason=""
  while [ "$n" -le "$tries" ]; do
    PUT_REASON=""
    # Read before pg_dump starts, so the dump holds at least everything up to this position.
    lsn="$(current_lsn)"
    if ! $PGBIN/pg_dump -h 127.0.0.1 -U postgres -Fc wijaha -f "$tmp" 2>"$err"; then
      reason="pg_dump: $(tail -c 300 "$err" | tr '\n' ' ')"
    elif ! $PGBIN/pg_restore --list "$tmp" >/dev/null 2>"$err"; then
      reason="dump failed validation (pg_restore --list: $(tail -c 200 "$err" | tr '\n' ' ')); not uploaded"
    elif ! mv "$tmp" "$SNAP"; then
      reason="could not move the dump into place"
    elif ! snap_put; then
      reason="${PUT_REASON:-upload failed}"
    else
      echo "snapshot saved ($(wc -c < "$SNAP") bytes)"
      if [ -n "$lsn" ]; then echo "$lsn" > "$LSNFILE"; else rm -f "$LSNFILE"; fi
      rm -f "$err"
      return 0
    fi
    rm -f "$tmp"
    echo "snapshot attempt $n/$tries failed: $reason" >&2
    n=$((n + 1))
    [ "$n" -le "$tries" ] && sleep $((n * 5))
  done
  rm -f "$err"
  echo "snapshot FAILED after $tries attempt(s): $reason (will retry on the next check)" >&2
  return 1
}

# Parent pid of $1 (from /proc on Linux, from ps elsewhere).
ppid_of() {
  if [ -r "/proc/$1/stat" ]; then sed -n 's/.*) [A-Za-z] \([0-9]*\) .*/\1/p' "/proc/$1/stat"
  else ps -o ppid= -p "$1" 2>/dev/null | tr -d ' '; fi
}
children_of() {
  if [ -d /proc/self ]; then
    for st in /proc/[0-9]*/stat; do
      c="${st#/proc/}"; c="${c%/stat}"
      if [ "$(sed -n 's/.*) [A-Za-z] \([0-9]*\) .*/\1/p' "$st" 2>/dev/null)" = "$1" ]; then echo "$c"; fi
    done
  else
    ps -A -o pid= -o ppid= 2>/dev/null | awk -v p="$1" '$2 == p { print $1 }'
  fi
}
# Stops the periodic dumper (a child of this shell) and what it runs (pg_dump, a curl upload). Killing
# only the subshell left its curl running and its lock held, so the final snapshot waited on the lock
# until Cloud Run's SIGKILL. $1 = dumper pid, $2 = the shell that started it (pid-reuse guard).
stop_dumper() {
  [ -n "${1:-}" ] || return 0
  if [ "$(ppid_of "$1")" != "$2" ]; then
    echo "snapshot: dumper pid $1 is no longer a child of $2; not signalling it" >&2
    return 0
  fi
  kill -STOP "$1" 2>/dev/null || true   # frozen, it starts nothing new while its children are listed
  kids="$(children_of "$1" | tr '\n' ' ')"
  kill "$1" $kids 2>/dev/null || true
  kill -CONT "$1" 2>/dev/null || true   # a stopped process only acts on SIGTERM once continued
  return 0
}

if [ "${1:-}" = dump ] || [ "${1:-}" = final ] || [ "${1:-}" = request ]; then
  [ -n "$BUCKET" ] || { echo "no STATE_BUCKET" >&2; exit 1; }
  case "$1" in
    final)
      # SIGTERM: Cloud Run sends SIGKILL 10 s later; entrypoint.sh waits at most 1.2 s for running
      # write handlers, then wraps this in `timeout -k 0.3 7` (8.5 s in all, 1.5 s spare).
      # entrypoint.sh has already killed a request snapshot in flight (settle_requests), so its lock is reaped at once.
      # Nothing written since the last saved snapshot: no upload (saves a Class A operation per idle shutdown).
      cur="$(current_lsn)"
      if [ -n "$cur" ] && [ "$cur" = "$(cat "$LSNFILE" 2>/dev/null)" ]; then echo "snapshot skipped: nothing changed since the last saved snapshot ($cur)"; exit 0; fi
      LOCK_WAIT=2 TOKEN_TIMEOUT=2 TOKEN_RETRY=0 PUT_TIMEOUT=4 COPY_TIMEOUT=1 VERIFY_TIMEOUT=1
      dump_db 1 ;;
    request)
      # Inside a write's request (CPU allocated). One attempt with short limits: the response waits on
      # it, and a failure is retried by the next request rather than here. server.ts also kills the
      # whole process group after 10.5 s, so it never holds the lock past its response. The success
      # path fits that: lock 2 + dump ~1 + token 2 + upload 4 + verify 1.5 (only after an unanswered
      # upload) = 10.5 s. The rare 412 path (copy 2 s + a second upload) may be cut by the kill; it then
      # counts as failed and the next request retries.
      if frozen; then echo "snapshot skipped: deploy freeze active"; exit 0; fi
      if [ -f "$STOPPING" ]; then echo "snapshot skipped: shutting down, the final snapshot covers it"; exit 0; fi
      LOCK_WAIT="${REQUEST_LOCK_WAIT:-2}" TOKEN_TIMEOUT=2 TOKEN_RETRY=0 PUT_TIMEOUT=4 COPY_TIMEOUT=2 VERIFY_TIMEOUT=1.5
      dump_db 1 ;;
    *)
      dump_db 2 ;;
  esac
fi
