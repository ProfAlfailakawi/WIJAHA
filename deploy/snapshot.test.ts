// Snapshot upload status handling (deploy/snapshot.sh) against a fake curl on PATH.
// Regression for "snapshot attempt N/3 failed: upload HTTP 000 {storage#object ...}": the logged body was
// the previous good upload's answer left in /tmp/wijaha.put, and timed-out uploads were never verified.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(import.meta.dirname, 'snapshot.sh');

// Fake curl: the metadata token, the media upload (behaviour per call from $FAKE_UPLOADS) and the
// object metadata GET (from $FAKE_META). Upload modes: ok | timeout | timeout-after-body | e412 | ok-empty.
const FAKE_CURL = `#!/bin/sh
out=""; w=""; url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
    -w) w="$2"; shift ;;
    -H|-X|--max-time|--retry|--data-binary) shift ;;
    http*) url="$1" ;;
  esac
  shift
done
case "$url" in
  *metadata.google.internal*) echo '{"access_token":"tok","expires_in":3599}'; exit 0 ;;
  */upload/*)
    n=$(( $(cat "$FAKE_DIR/n" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAKE_DIR/n"
    echo "$url" >> "$FAKE_DIR/uploads"
    mode="$(echo "$FAKE_UPLOADS" | cut -d, -f"$n")"
    obj='{ "kind": "storage#object", "name": "wijaha.dump", "generation": "222", "size": "5" }'
    case "$mode" in
      ok) printf '%s\\n' "$obj" > "$out"; printf 200 ;;
      ok-empty) : > "$out"; printf 200 ;;
      timeout-after-body) printf '%s\\n' "$obj" > "$out"; printf 000; echo "curl: (28) Operation timed out after 90001 milliseconds" >&2; exit 28 ;;
      e412) printf '{"error":{"code":412}}' > "$out"; printf 412 ;;
      *) printf 000; echo "curl: (28) Operation timed out after 90001 milliseconds with 1000 out of 5 bytes sent" >&2; exit 28 ;;
    esac
    exit 0 ;;
  *copyTo*) exit 0 ;;
  *fields=generation,md5Hash*) printf '%s' "$FAKE_META"; exit 0 ;;
esac
exit 7
`;

function setup(uploads: string, meta = '{}') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wijaha-snap-'));
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin', 'curl'), FAKE_CURL, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'wijaha.dump'), 'dump!');
  fs.writeFileSync(path.join(dir, 'gen'), '111\n');
  const env = {
    ...process.env,
    PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
    FAKE_DIR: dir,
    FAKE_UPLOADS: uploads,
    FAKE_META: meta,
    BUCKET: 'b',
    SNAP: path.join(dir, 'wijaha.dump'),
    GENFILE: path.join(dir, 'gen'),
    PUT_OUT: path.join(dir, 'put'),
    LOCKDIR: path.join(dir, 'lock'),
  };
  const run = (body: string) => spawnSync('sh', ['-c', `. "${SCRIPT}"; ${body}`], { env, encoding: 'utf8' });
  const gen = () => fs.readFileSync(path.join(dir, 'gen'), 'utf8').trim();
  const uploadsSeen = () => fs.readFileSync(path.join(dir, 'uploads'), 'utf8').trim().split('\n');
  return { dir, env, run, gen, uploadsSeen };
}
const md5 = (s: string) => createHash('md5').update(s).digest('base64');

test('snapshot: 200 with the storage#object body is success and records the new generation', () => {
  const t = setup('ok');
  const r = t.run('snap_put; echo "rc=$?"');
  assert.match(r.stdout, /rc=0/);
  assert.equal(t.gen(), '222');
  assert.match(t.uploadsSeen()[0], /ifGenerationMatch=111$/);
});

test('snapshot: a timeout never reads the previous upload body and logs the curl exit code', () => {
  const t = setup('timeout', JSON.stringify({ generation: '111', md5Hash: 'other' }));
  // the answer of the last good upload is still on disk, exactly as in production
  fs.writeFileSync(t.env.PUT_OUT, '{ "kind": "storage#object", "name": "wijaha.dump", "generation": "111" }');
  const r = t.run('snap_put; echo "rc=$? reason=$PUT_REASON"');
  assert.match(r.stdout, /rc=1/);
  assert.match(r.stdout, /upload HTTP 000, curl exit 28 \(curl: \(28\) Operation timed out/);
  assert.doesNotMatch(r.stdout, /storage#object/);
  assert.equal(t.gen(), '111');
});

test('snapshot: no answer, but GCS holds exactly this dump = saved, with its generation', () => {
  const t = setup('timeout', JSON.stringify({ generation: '333', md5Hash: md5('dump!') }));
  const r = t.run('snap_put; echo "rc=$?"');
  assert.match(r.stdout, /rc=0/);
  assert.match(r.stderr, /counted as saved/);
  assert.equal(t.gen(), '333');
});

test('snapshot: curl failing after the object answer arrived is still success', () => {
  const t = setup('timeout-after-body');
  const r = t.run('snap_put; echo "rc=$?"');
  assert.match(r.stdout, /rc=0/);
  assert.equal(t.gen(), '222');
});

test('snapshot: 2xx without an object body is not trusted unless GCS confirms it', () => {
  const t = setup('ok-empty', JSON.stringify({ generation: '111', md5Hash: 'other' }));
  const r = t.run('snap_put; echo "rc=$? reason=$PUT_REASON"');
  assert.match(r.stdout, /rc=1 reason=upload HTTP 200, curl exit 0/);
});

test('snapshot: 412 keeps the other snapshot, then writes without the precondition', () => {
  const t = setup('e412,ok');
  const r = t.run('snap_put; echo "rc=$?"');
  assert.match(r.stdout, /rc=0/);
  assert.match(r.stderr, /SNAPSHOT CONFLICT: a newer snapshot/);
  assert.doesNotMatch(t.uploadsSeen()[1], /ifGenerationMatch/);
  assert.equal(t.gen(), '222');
});

test('snapshot: a lock left by a dead dumper is taken over at once', () => {
  const t = setup('ok');
  fs.mkdirSync(t.env.LOCKDIR);
  const dead = execFileSync('sh', ['-c', 'sh -c "echo \\$\\$"'], { encoding: 'utf8' }).trim(); // exited already
  fs.writeFileSync(path.join(t.env.LOCKDIR, 'pid'), dead);
  // pg_dump is replaced by a stub that writes the dump file
  fs.writeFileSync(path.join(t.dir, 'bin', 'pg_dump'), '#!/bin/sh\nwhile [ $# -gt 1 ]; do shift; done; echo dump! > "$1"\n', { mode: 0o755 });
  const start = Date.now();
  const r = spawnSync('sh', ['-c', `. "${SCRIPT}"; PGBIN="${path.join(t.dir, 'bin')}"; LOCK_WAIT=3 dump_db 1; echo "rc=$?"`], { env: t.env, encoding: 'utf8' });
  assert.match(r.stdout, /snapshot saved/);
  assert.match(r.stdout, /rc=0/);
  assert.match(r.stderr, /stale lock from dead pid/);
  assert.ok(Date.now() - start < 2500, 'did not wait for the lock');
  assert.equal(fs.existsSync(t.env.LOCKDIR), false);
});

test('snapshot: a live lock holder is waited for, then the attempt gives up with its pid', () => {
  const t = setup('ok');
  fs.mkdirSync(t.env.LOCKDIR);
  fs.writeFileSync(path.join(t.env.LOCKDIR, 'pid'), String(process.pid));
  const r = spawnSync('sh', ['-c', `. "${SCRIPT}"; LOCK_WAIT=1 dump_db 1; echo "rc=$?"`], { env: t.env, encoding: 'utf8' });
  assert.match(r.stdout, /rc=1/);
  assert.match(r.stderr, new RegExp(`another dump \\(pid ${process.pid}\\) held the lock`));
});
