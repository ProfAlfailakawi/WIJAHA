// Snapshot upload status handling (deploy/snapshot.sh) against a fake curl on PATH.
// Regression for "snapshot attempt N/3 failed: upload HTTP 000 {storage#object ...}": the logged body was
// the previous good upload's answer left in /tmp/wijaha.put, and timed-out uploads were never verified.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(import.meta.dirname, 'snapshot.sh');

// Fake curl: the metadata token, the media upload (behaviour per call from $FAKE_UPLOADS) and the
// object metadata GET (from $FAKE_META). Upload modes: ok | timeout | timeout-after-body | e412 | ok-empty.
const FAKE_CURL = `#!/bin/sh
out=""; w=""; url=""; mt=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
    -w) w="$2"; shift ;;
    --max-time) mt="$2"; shift ;;
    -H|-X|--retry|--data-binary) shift ;;
    http*) url="$1" ;;
  esac
  shift
done
echo "$mt $url" >> "$FAKE_DIR/calls"
if [ -n "\${FAKE_HANG:-}" ]; then sleep "\${mt:-30}"; echo "curl: (28) Operation timed out after \${mt}000 milliseconds" >&2; [ -n "$w" ] && printf 000; exit 28; fi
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
  const env: NodeJS.ProcessEnv & Record<'SNAP' | 'GENFILE' | 'PUT_OUT' | 'LOCK' | 'LSNFILE' | 'STOPPING' | 'FROZEN', string> = {
    ...process.env,
    PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
    FAKE_DIR: dir,
    FAKE_UPLOADS: uploads,
    FAKE_META: meta,
    BUCKET: 'b',
    SNAP: path.join(dir, 'wijaha.dump'),
    GENFILE: path.join(dir, 'gen'),
    PUT_OUT: path.join(dir, 'put'),
    LOCK: path.join(dir, 'lock'),
    PGBIN: path.join(dir, 'bin'),
    LSNFILE: path.join(dir, 'lsn'),
    STOPPING: path.join(dir, 'stopping'),
    FROZEN: path.join(dir, 'frozen'),
  };
  // pg_dump writes a dump; pg_restore --list accepts it unless the dump says "corrupt"
  fs.writeFileSync(path.join(dir, 'bin', 'pg_dump'), '#!/bin/sh\nwhile [ $# -gt 1 ]; do shift; done; printf "%s" "${FAKE_DUMP:-dump!}" > "$1"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'bin', 'pg_restore'), '#!/bin/sh\nwhile [ $# -gt 1 ]; do shift; done; if grep -q corrupt "$1"; then echo "pg_restore: error: input file does not appear to be a valid archive" >&2; exit 1; fi\n', { mode: 0o755 });
  // psql answers the WAL position query with $FAKE_LSN (fails when it is empty)
  fs.writeFileSync(path.join(dir, 'bin', 'psql'), '#!/bin/sh\n[ -n "${FAKE_LSN:-}" ] || exit 2\necho "$FAKE_LSN"\n', { mode: 0o755 });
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

const deadPid = () => execFileSync('sh', ['-c', 'sh -c "echo \\$\\$"'], { encoding: 'utf8' }).trim(); // already exited

test('snapshot: a lock left by a dead dumper is taken over at once', () => {
  const t = setup('ok');
  const dead = deadPid();
  fs.symlinkSync(dead, t.env.LOCK);
  const start = Date.now();
  const r = t.run('LOCK_WAIT=3 dump_db 1; echo "rc=$?"');
  assert.match(r.stdout, /snapshot saved/);
  assert.match(r.stdout, /rc=0/);
  assert.match(r.stderr, new RegExp(`stale lock from dead pid ${dead}`));
  assert.ok(Date.now() - start < 2500, 'did not wait for the lock');
  assert.equal(fs.existsSync(t.env.LOCK) || fs.lstatSync(t.env.LOCK, { throwIfNoEntry: false }) !== undefined, false);
});

test('snapshot: a live lock holder is waited for, then the attempt gives up with its pid', () => {
  const t = setup('ok');
  fs.symlinkSync(String(process.pid), t.env.LOCK);
  const r = t.run('LOCK_WAIT=1 dump_db 1; echo "rc=$?"');
  assert.match(r.stdout, /rc=1/);
  assert.match(r.stderr, new RegExp(`another dump \\(pid ${process.pid}\\) held the lock`));
  assert.equal(fs.readlinkSync(t.env.LOCK), String(process.pid), 'a live lock is left alone');
});

test('snapshot: contenders racing to take over a stale lock never hold it at the same time', async () => {
  for (let round = 0; round < 4; round++) {
    const t = setup('ok');
    fs.symlinkSync(deadPid(), t.env.LOCK);
    const log = path.join(t.dir, 'held');
    const body = `my_pid; me="$MY_PID"; lock_take "$me" || exit 1; echo "in $me" >> "${log}"; sleep 0.1; echo "out $me" >> "${log}"; lock_release "$me"`;
    const runOne = () => new Promise<number>((resolve) => {
      spawn('sh', ['-c', `. "${SCRIPT}"; LOCK_WAIT=10; ${body}`], { env: t.env, stdio: 'ignore' }).on('exit', (c) => resolve(c ?? 1));
    });
    const codes = await Promise.all([runOne(), runOne(), runOne(), runOne(), runOne(), runOne()]);
    assert.deepEqual(codes, [0, 0, 0, 0, 0, 0]);
    const lines = fs.readFileSync(log, 'utf8').trim().split('\n');
    assert.equal(lines.length, 12);
    for (let i = 0; i < lines.length; i += 2) {
      const [a, pa] = lines[i].split(' '), [b, pb] = lines[i + 1].split(' ');
      assert.deepEqual([a, b, pa], ['in', 'out', pb], `overlap in ${lines.join(', ')}`);
    }
    assert.equal(fs.lstatSync(t.env.LOCK, { throwIfNoEntry: false }), undefined, 'lock released');
  }
});

test('snapshot: a dump pg_restore cannot read is never moved into place or uploaded', () => {
  const t = setup('ok');
  t.env.FAKE_DUMP = 'corrupt';
  const r = t.run('dump_db 1; echo "rc=$?"');
  assert.match(r.stdout, /rc=1/);
  assert.match(r.stderr, /dump failed validation \(pg_restore --list: pg_restore: error/);
  assert.equal(fs.readFileSync(t.env.SNAP, 'utf8'), 'dump!', 'previous good dump untouched');
  assert.equal(fs.existsSync(path.join(t.dir, 'uploads')), false, 'nothing uploaded');
  assert.deepEqual(fs.readdirSync(t.dir).filter((f) => f.startsWith('wijaha.dump.tmp')), [], 'temp dump removed');
});

test('snapshot: each run dumps to its own temp file', () => {
  const t = setup('ok');
  // an orphan of a killed run is still "writing" the shared name used before
  fs.writeFileSync(`${t.env.SNAP}.tmp`, 'corrupt partial');
  const r = t.run('dump_db 1; echo "rc=$?"');
  assert.match(r.stdout, /rc=0/);
  assert.equal(fs.readFileSync(`${t.env.SNAP}.tmp`, 'utf8'), 'corrupt partial', "the orphan's file is not touched");
});

test('snapshot: stop_dumper kills the dumper and its running children', () => {
  const t = setup('ok');
  const r = t.run(`
    ( sleep 30 & echo $! > "${t.dir}/k1"; sleep 31 & echo $! > "${t.dir}/k2"; wait ) &
    D=$!; sleep 0.5
    stop_dumper "$D" "$$"; sleep 0.5
    for p in $(cat "${t.dir}/k1" "${t.dir}/k2"); do kill -0 "$p" 2>/dev/null && echo "alive $p"; done
    wait "$D" 2>/dev/null; echo done`);
  assert.match(r.stdout, /done/);
  assert.doesNotMatch(r.stdout, /alive/);
});

test('snapshot: stop_dumper leaves alone a pid that is not its child (pid reuse)', () => {
  const t = setup('ok');
  const other = spawn('sleep', ['30'], { stdio: 'ignore' });
  try {
    const r = t.run(`stop_dumper ${other.pid} "$$"`);
    assert.match(r.stderr, /no longer a child/);
    assert.equal(other.exitCode, null);
    const state = execFileSync('ps', ['-o', 'stat=', '-p', String(other.pid)], { encoding: 'utf8' }).trim();
    assert.doesNotMatch(state, /^T/, 'not stopped');
  } finally {
    other.kill('SIGKILL');
  }
});

test('snapshot: the SIGTERM "final" run fits the 10 s budget and logs why it failed', () => {
  const t = setup('ok');
  t.env.FAKE_HANG = '1'; // the metadata server and GCS never answer
  t.env.STATE_BUCKET = 'b';
  const start = Date.now();
  const r = spawnSync('sh', [SCRIPT, 'final'], { env: t.env, encoding: 'utf8' });
  const secs = (Date.now() - start) / 1000;
  assert.notEqual(r.status, 0);
  assert.ok(secs < 9, `took ${secs} s`);
  assert.match(r.stderr, /snapshot attempt 1\/1 failed: no access token/);
  const calls = fs.readFileSync(path.join(t.dir, 'calls'), 'utf8').trim().split('\n');
  assert.deepEqual(calls.map((c) => c.split(' ')[0]), ['2'], 'one token call, 2 s cap, no retry');
});

test('snapshot: the SIGTERM "final" run with a hanging upload stays under 9 s', () => {
  const t = setup('ok');
  t.env.STATE_BUCKET = 'b';
  // token answers; upload and verification hang until their --max-time
  fs.writeFileSync(path.join(t.dir, 'bin', 'curl.real'), fs.readFileSync(path.join(t.dir, 'bin', 'curl')));
  fs.chmodSync(path.join(t.dir, 'bin', 'curl.real'), 0o755);
  fs.writeFileSync(path.join(t.dir, 'bin', 'curl'), `#!/bin/sh\ncase "$*" in *metadata.google.internal*) ;; *) FAKE_HANG=1; export FAKE_HANG ;; esac\nexec "${path.join(t.dir, 'bin', 'curl.real')}" "$@"\n`, { mode: 0o755 });
  const start = Date.now();
  const r = spawnSync('sh', [SCRIPT, 'final'], { env: t.env, encoding: 'utf8' });
  const secs = (Date.now() - start) / 1000;
  assert.notEqual(r.status, 0);
  assert.ok(secs < 9, `took ${secs} s`);
  assert.match(r.stderr, /upload HTTP 000, curl exit 28/);
});

test('snapshot: a saved dump records the WAL position it covers; a failed one does not', () => {
  const t = setup('ok,timeout', JSON.stringify({ generation: '1', md5Hash: 'other' }));
  t.env.FAKE_LSN = '0/1A2B3C';
  assert.match(t.run('dump_db 1; echo "rc=$?"').stdout, /rc=0/);
  assert.equal(fs.readFileSync(t.env.LSNFILE, 'utf8').trim(), '0/1A2B3C');
  t.env.FAKE_LSN = '0/FFFFFF';
  assert.match(t.run('dump_db 1; echo "rc=$?"').stdout, /rc=1/);
  assert.equal(fs.readFileSync(t.env.LSNFILE, 'utf8').trim(), '0/1A2B3C', 'unchanged after a failed upload');
});

test('snapshot: with no readable WAL position the recorded one is dropped (the next write snapshots)', () => {
  const t = setup('ok');
  fs.writeFileSync(t.env.LSNFILE, '0/1\n');
  t.env.FAKE_LSN = '';
  assert.match(t.run('dump_db 1; echo "rc=$?"').stdout, /rc=0/);
  assert.equal(fs.existsSync(t.env.LSNFILE), false);
});

test('snapshot: "request" mode saves once with the request limits', () => {
  const t = setup('ok');
  t.env.STATE_BUCKET = 'b';
  t.env.FAKE_LSN = '0/42';
  const r = spawnSync('sh', [SCRIPT, 'request'], { env: t.env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /snapshot saved \( *5 bytes\)/);
  assert.equal(fs.readFileSync(t.env.LSNFILE, 'utf8').trim(), '0/42');
  const calls = fs.readFileSync(path.join(t.dir, 'calls'), 'utf8').trim().split('\n');
  assert.ok(calls.some((c) => c.startsWith('4 ') && c.includes('/upload/')), `upload capped at 4 s: ${calls.join(' | ')}`);
  assert.ok(calls.some((c) => c.startsWith('2 ') && c.includes('metadata.google.internal')), 'token capped at 2 s');
});

test('snapshot: "request" mode fails after one attempt without sleeping between retries', () => {
  const t = setup('timeout', JSON.stringify({ generation: '1', md5Hash: 'other' }));
  t.env.STATE_BUCKET = 'b';
  const start = Date.now();
  const r = spawnSync('sh', [SCRIPT, 'request'], { env: t.env, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /snapshot attempt 1\/1 failed: upload HTTP 000, curl exit 28/);
  assert.ok(Date.now() - start < 3000);
  assert.deepEqual(t.uploadsSeen().length, 1);
});

test('snapshot: "request" mode leaves the snapshot to the freeze or to SIGTERM', () => {
  for (const [file, content, why] of [
    ['FROZEN', String(Math.floor(Date.now() / 1000) + 600), /deploy freeze active/],
    ['STOPPING', '', /shutting down/],
  ] as const) {
    const t = setup('ok');
    t.env.STATE_BUCKET = 'b';
    fs.writeFileSync(t.env[file], content);
    const r = spawnSync('sh', [SCRIPT, 'request'], { env: t.env, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /snapshot skipped/);
    assert.match(r.stdout, why);
    assert.equal(fs.existsSync(path.join(t.dir, 'uploads')), false, 'nothing uploaded');
  }
});

test('snap_get: the generation comes from the download itself; only a 404 allows a fresh database', () => {
  const t = setup('ok');
  const get = (codes: string) => {
    fs.rmSync(path.join(t.dir, 'k'), { force: true });
    fs.writeFileSync(path.join(t.dir, 'gen'), 'old\n');
    fs.writeFileSync(path.join(t.dir, 'bin', 'curl'), `#!/bin/sh
case "$*" in *metadata.google*) echo '{"access_token":"tok"}'; exit 0 ;; esac
echo x >> "${t.dir}/k"; n=$(wc -l < "${t.dir}/k" | tr -d ' ')
c=$(echo "${codes}" | cut -d, -f"$n")
while [ $# -gt 0 ]; do case "$1" in -D) h="$2" ;; -o) o="$2" ;; esac; shift; done
[ "$c" = cut ] && { printf part > "$o"; printf 200; exit 18; }
printf 'HTTP/2 %s\\r\\nx-goog-generation: 777\\r\\n' "$c" > "$h"; printf data > "$o"; printf "$c"
`, { mode: 0o755 });
    return t.run('sleep() { :; }; snap_get; echo "rc=$?"').stdout;
  };
  assert.match(get('200'), /rc=0/);
  assert.equal(t.gen(), '777');
  assert.match(get('404'), /rc=1/);
  assert.match(get('503,cut,200'), /rc=0/);
  assert.match(get('503,cut,403'), /rc=2/, 'unreadable is not the same as missing');
  assert.equal(t.gen(), 'old');
});

test('entrypoint: an unreadable snapshot stops the start; the port opens only after the restore', () => {
  const ep = fs.readFileSync(path.join(import.meta.dirname, 'entrypoint.sh'), 'utf8');
  assert.match(ep, /if \[ "\$GOT" = 2 \]; then\n[^\n]*\n  exit 1/);
  assert.ok(ep.indexOf('pg_restore -h') < ep.indexOf(': > "$DB_READY_FILE"'));
  assert.ok(ep.indexOf('current_lsn > "$LSNFILE"') < ep.indexOf(': > "$DB_READY_FILE"'), 'position recorded before any write');
});

test('entrypoint: no periodic background dumper; SIGTERM marks the instance as stopping first', () => {
  const ep = fs.readFileSync(path.join(import.meta.dirname, 'entrypoint.sh'), 'utf8');
  assert.doesNotMatch(ep, /sleep 45/);
  assert.doesNotMatch(ep, /while true/);
  const sigterm = ep.slice(ep.indexOf('SIGTERM: final snapshot'));
  const at = (needle: string) => sigterm.indexOf(needle);
  assert.ok(at(': > "$STOPPING"') > 0 && at(': > "$STOPPING"') < at('settle_requests 12'), 'stopping marker, then settle');
  assert.ok(at('settle_requests 12') < at('snapshot.sh" final'), 'settle before the final run');
  assert.match(sigterm, /timeout -k 0\.3 7 sh/, '1.2 s settle + 7 s final + 0.3 s kill = 8.5 s, 1.5 s before SIGKILL');
});

test('snapshot: "request" mode caps the 412 copy at 2 s (was 30 s)', () => {
  const t = setup('e412,ok');
  t.env.STATE_BUCKET = 'b';
  const r = spawnSync('sh', [SCRIPT, 'request'], { env: t.env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const calls = fs.readFileSync(path.join(t.dir, 'calls'), 'utf8').trim().split('\n');
  const copy = calls.find((c) => c.includes('copyTo'));
  assert.ok(copy?.startsWith('2 '), `copyTo capped at 2 s: ${copy}`);
});

test('snapshot: the SIGTERM "final" run uploads nothing when nothing changed since the last save', () => {
  const t = setup('ok');
  t.env.STATE_BUCKET = 'b';
  t.env.FAKE_LSN = '0/77';
  fs.writeFileSync(t.env.LSNFILE, '0/77\n');
  const r = spawnSync('sh', [SCRIPT, 'final'], { env: t.env, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /snapshot skipped: nothing changed/);
  assert.equal(fs.existsSync(path.join(t.dir, 'uploads')), false);
  t.env.FAKE_LSN = '0/78';
  const r2 = spawnSync('sh', [SCRIPT, 'final'], { env: t.env, encoding: 'utf8' });
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /snapshot saved/);
});

test('snapshot: settle_requests waits for running write handlers, bounded', () => {
  const t = setup('ok');
  const writes = path.join(t.dir, 'writes');
  fs.writeFileSync(writes, '1');
  let start = Date.now();
  let r = spawnSync('sh', ['-c', `. "${SCRIPT}"; ( sleep 0.4; echo 0 > "${writes}" ) & settle_requests 30; echo settled`], { env: { ...t.env, WRITES: writes, REQPGID: path.join(t.dir, 'pg') }, encoding: 'utf8' });
  assert.match(r.stdout, /settled/);
  let secs = (Date.now() - start) / 1000;
  assert.ok(secs >= 0.3 && secs < 2.5, `waited for the handler (${secs} s)`);
  fs.writeFileSync(writes, '2');
  start = Date.now();
  r = spawnSync('sh', ['-c', `. "${SCRIPT}"; settle_requests 3; echo settled`], { env: { ...t.env, WRITES: writes, REQPGID: path.join(t.dir, 'pg') }, encoding: 'utf8' });
  secs = (Date.now() - start) / 1000;
  assert.ok(secs < 1.5, `bounded (${secs} s)`);
  assert.match(r.stderr, /2 write\(s\) still running/);
});

test('snapshot: settle_requests kills a request snapshot in flight, so the final dump reaps its lock at once', async () => {
  const t = setup('ok');
  const pg = path.join(t.dir, 'pg');
  // A "request snapshot" started exactly as server.ts starts one (spawn detached = its own process
  // group, runSnapshotScript): it holds the lock and has a hanging child (a stuck curl).
  const req = spawn('sh', ['-c', `ln -s $$ "${t.env.LOCK}"; sleep 30 & echo $! > "${t.dir}/kid"; wait`], { detached: true, stdio: 'ignore' });
  fs.writeFileSync(pg, String(req.pid));
  for (let i = 0; i < 100 && !fs.existsSync(path.join(t.dir, 'kid')); i++) await new Promise((r) => setTimeout(r, 20));
  const kid = Number(fs.readFileSync(path.join(t.dir, 'kid'), 'utf8'));
  const exited = new Promise((r) => req.once('exit', r));
  try {
    const r = spawnSync('sh', ['-c', `
      . "${SCRIPT}"
      settle_requests 1
      sleep 0.2
      my_pid; LOCK_WAIT=1 lock_take "$MY_PID" && echo took`], { env: { ...t.env, REQPGID: pg, WRITES: path.join(t.dir, 'w') }, encoding: 'utf8', timeout: 20_000 });
    assert.match(r.stdout, /stopped the request snapshot in flight \(process group \d+/);
    await exited;
    await new Promise((res) => setTimeout(res, 100));
    assert.throws(() => process.kill(kid, 0), 'the hanging child is gone too');
    assert.match(r.stdout, /took/);
    assert.match(r.stderr, /took over a stale lock/);
    assert.equal(fs.existsSync(pg), false);
  } finally {
    try {
      process.kill(-req.pid!, 'SIGKILL');
    } catch {
      /* gone */
    }
  }
});

test('snapshot: settle_requests leaves alone a recorded group that no longer exists', () => {
  const t = setup('ok');
  const pg = path.join(t.dir, 'pg');
  fs.writeFileSync(pg, deadPid());
  const r = spawnSync('sh', ['-c', `. "${SCRIPT}"; settle_requests 1; echo done`], { env: { ...t.env, REQPGID: pg, WRITES: path.join(t.dir, 'w') }, encoding: 'utf8' });
  assert.match(r.stdout, /done/);
  assert.doesNotMatch(r.stdout, /stopped/);
  assert.equal(fs.existsSync(pg), false);
});
