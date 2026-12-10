import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createSnapshotCoordinator,
  holdResponseForSnapshot,
  runSnapshotScript,
  type SnapshotDeps,
  type SnapshotRun,
} from './in-request.ts';

const quiet = { log: () => {}, warn: () => {} };

function fakeDb() {
  let lsn = 1;
  let saved: number | null = null;
  let runs = 0;
  let releaseNext: Array<(r: SnapshotRun) => void> = [];
  let auto: SnapshotRun | null = { ok: true, out: 'snapshot saved (5 bytes)' };
  const deps: SnapshotDeps = {
    ...quiet,
    currentLsn: async () => `0/${lsn}`,
    savedLsn: () => (saved === null ? null : `0/${saved}`),
    runSnapshot: () => {
      runs++;
      const covers = lsn; // the dump sees every write made before it starts
      return new Promise<SnapshotRun>((resolve) => {
        const done = (r: SnapshotRun) => {
          if (r.ok && !/skipped/.test(r.out)) saved = covers;
          resolve(r);
        };
        if (auto) setImmediate(() => done(auto!));
        else releaseNext.push(done);
      });
    },
  };
  return {
    deps,
    write: () => void lsn++,
    runs: () => runs,
    saved: () => saved,
    manual: () => void (auto = null),
    release: (r: SnapshotRun = { ok: true, out: 'snapshot saved (5 bytes)' }) => {
      const pending = releaseNext;
      releaseNext = [];
      pending.forEach((f) => f(r));
      return pending.length;
    },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

test('in-request snapshot: saves after a write, then skips while nothing changed', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps);
  f.write();
  assert.equal(await c.request(), 'saved');
  assert.equal(await c.request(), 'unchanged');
  assert.equal(await c.request(), 'unchanged');
  assert.equal(f.runs(), 1);
  f.write();
  assert.equal(await c.request(), 'saved');
  assert.equal(f.runs(), 2);
});

test('in-request snapshot: concurrent writes are coalesced, and a write during a run gets a later run', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
  f.write();
  const first = c.request(); // starts run 1
  await tick();
  assert.equal(f.runs(), 1);
  // three requests finish while run 1 is uploading: their writes may be newer than run 1's dump
  f.write();
  const waiting = [c.request(), c.request(), c.request()];
  await tick();
  assert.equal(f.runs(), 1, 'no second dump while one is running');
  f.release();
  assert.equal(await first, 'saved');
  await tick();
  await tick();
  assert.equal(f.runs(), 2, 'exactly one more dump covers all three');
  f.release();
  assert.deepEqual(await Promise.all(waiting), ['saved', 'saved', 'saved']);
  assert.equal(f.saved(), 3, 'the shared run covers the latest write');
});

test('in-request snapshot: a failure is reported, retried by the next request, and reads retry at most once a minute', async () => {
  const f = fakeDb();
  f.manual();
  let clock = 1_000_000;
  const warned: string[] = [];
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock, warn: (l) => warned.push(l) }, { minIntervalMs: 60_000 });
  f.write();
  const p = c.request();
  await tick();
  f.release({ ok: false, out: 'snapshot attempt 1/1 failed: upload HTTP 000, curl exit 55' });
  assert.equal(await p, 'failed');
  assert.match(warned[0], /snapshot after write FAILED in \d+ ms .*curl exit 55/);
  assert.equal(c.isDirty(), true);
  assert.equal(c.readFlushDue(), false, 'not right after the failure');
  assert.equal(c.decide(30_000), 'window', 'no new upload inside the window');
  clock += 60_000;
  assert.equal(c.readFlushDue(), true);
  assert.equal(c.decide(30_000), 'hold');
  const retry = c.request();
  await tick();
  f.release();
  assert.equal(await retry, 'saved');
  assert.equal(c.isDirty(), false);
  assert.equal(c.readFlushDue(), false);
});

test('in-request snapshot: "skipped" (freeze or shutdown) is neither a save nor a failure', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
  f.write();
  const p = c.request();
  await tick();
  f.release({ ok: true, out: 'snapshot skipped: shutting down, the final snapshot covers it' });
  assert.equal(await p, 'skipped');
  assert.equal(f.saved(), null);
});

test('in-request snapshot: an unreadable WAL position never skips a snapshot', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator({ ...f.deps, currentLsn: async () => { throw new Error('db down'); } });
  assert.equal(await c.request(), 'saved');
  assert.equal(await c.request(), 'saved');
  assert.equal(f.runs(), 2);
});

async function serve(app: express.Express) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

test('in-request snapshot middleware: a write response waits for its snapshot; reads do not', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true }));
  app.post('/api/booking', (_req, res) => {
    f.write();
    res.json({ ok: true });
  });
  app.get('/api/list', (_req, res) => res.json({ items: [] }));
  const s = await serve(app);
  try {
    let answered = false;
    const post = fetch(`${s.base}/api/booking`, { method: 'POST' }).then(async (r) => {
      answered = true;
      return { status: r.status, timing: r.headers.get('server-timing'), body: await r.json() };
    });
    for (let i = 0; i < 20 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1, 'snapshot started inside the request');
    const get = await fetch(`${s.base}/api/list`);
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('server-timing'), null, 'a read is not held');
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(answered, false, 'the write is still held while its snapshot uploads');
    assert.equal(f.release(), 1);
    const r = await post;
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
    assert.match(r.timing ?? '', /^snapshot;dur=\d+;desc="saved"$/);
    assert.equal(f.saved(), 2);
  } finally {
    await s.close();
  }
});

test('in-request snapshot middleware: a write that changed nothing answers at once; disabled = untouched', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  await c.request(); // baseline saved
  let enabled = true;
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => enabled }));
  app.post('/api/noop', (_req, res) => res.status(400).json({ error: 'bad' }));
  const s = await serve(app);
  try {
    const r = await fetch(`${s.base}/api/noop`, { method: 'POST' });
    assert.equal(r.status, 400);
    assert.match(r.headers.get('server-timing') ?? '', /desc="unchanged"/);
    assert.equal(f.runs(), 1);
    enabled = false;
    const r2 = await fetch(`${s.base}/api/noop`, { method: 'POST' });
    assert.equal(r2.headers.get('server-timing'), null);
  } finally {
    await s.close();
  }
});

test('in-request snapshot middleware: the hold is capped even if a run never returns; the data stays dirty', async () => {
  const f = fakeDb();
  f.manual(); // this run never finishes by itself
  // killAfterMs 50: worst wait 50 ms + 1 s margin fits the 1.1 s cap, so the response is held
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0, killAfterMs: 50 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, maxHoldMs: 1_100 }));
  app.delete('/api/thing', (_req, res) => {
    f.write();
    res.status(204).end();
  });
  const s = await serve(app);
  try {
    const t0 = Date.now();
    const r = await fetch(`${s.base}/api/thing`, { method: 'DELETE' });
    assert.equal(r.status, 204);
    assert.ok(Date.now() - t0 < 3000);
    assert.match(r.headers.get('server-timing') ?? '', /desc="timeout"/);
    assert.equal(c.isDirty(), true);
    f.release();
  } finally {
    await s.close();
  }
});

test('in-request snapshot middleware: a streamed write response is closed only after the snapshot', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true }));
  app.post('/api/stream', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.flushHeaders();
    res.write('event: a\ndata: 1\n\n');
    f.write();
    res.end('event: done\ndata: 2\n\n');
  });
  const s = await serve(app);
  try {
    const textP = fetch(`${s.base}/api/stream`, { method: 'POST' }).then((r) => r.text());
    for (let i = 0; i < 20 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1);
    f.release();
    assert.equal(await textP, 'event: a\ndata: 1\n\nevent: done\ndata: 2\n\n');
  } finally {
    await s.close();
  }
});

test('cost guard: one upload per window; a write inside it is not held and marks the data dirty', async () => {
  const f = fakeDb();
  let clock = 0;
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock }, { minIntervalMs: 60_000 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: () => clock }));
  app.post('/api/w', (_req, res) => {
    f.write();
    res.json({ ok: true });
  });
  app.get('/api/r', (_req, res) => res.json({ ok: true }));
  const s = await serve(app);
  try {
    const t1 = (await fetch(`${s.base}/api/w`, { method: 'POST' })).headers.get('server-timing');
    assert.match(t1 ?? '', /desc="saved"/);
    clock += 10_000;
    const t2 = (await fetch(`${s.base}/api/w`, { method: 'POST' })).headers.get('server-timing');
    assert.match(t2 ?? '', /desc="deferred-window"/);
    assert.equal(f.runs(), 1, 'no second upload inside 60 s');
    assert.equal(c.isDirty(), true);
    clock += 10_000;
    assert.equal((await fetch(`${s.base}/api/r`)).headers.get('server-timing'), null, 'a read inside the window is not held');
    clock += 40_000;
    const t3 = (await fetch(`${s.base}/api/r`)).headers.get('server-timing');
    assert.match(t3 ?? '', /desc="saved"/, 'after the window, the next request saves the dirty data');
    assert.equal(f.runs(), 2);
    assert.equal(f.saved(), 3);
    assert.equal(c.isDirty(), false);
  } finally {
    await s.close();
  }
});

test('cost guard: at most maxUploadsPerDay uploads per rolling 24 h', async () => {
  const f = fakeDb();
  let clock = 0;
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock }, { minIntervalMs: 0, maxUploadsPerDay: 3 });
  for (let i = 0; i < 3; i++) {
    f.write();
    assert.equal(c.decide(30_000), 'hold');
    await c.request();
    clock += 1000;
  }
  assert.equal(c.decide(30_000), 'daily-cap');
  clock += 24 * 3600_000;
  assert.equal(c.decide(30_000), 'hold');
});

test('budget: the time the handler already used counts; no budget = answer at once, data dirty', async () => {
  const f = fakeDb();
  let clock = 0;
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock }, { minIntervalMs: 0, killAfterMs: 15_000 });
  assert.equal(c.decide(30_000), 'hold');
  assert.equal(c.decide(15_999), 'budget', 'needs a full run (15 s) plus margin');
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: () => clock }));
  app.post('/api/query', (_req, res) => {
    clock += 40_000; // the LLM pipeline took 40 s: 10 s of the 50 s budget left
    f.write();
    res.json({ answer: 'x' });
  });
  const s = await serve(app);
  try {
    const r = await fetch(`${s.base}/api/query`, { method: 'POST' });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('server-timing') ?? '', /desc="deferred-budget"/);
    assert.equal(f.runs(), 0);
    assert.equal(c.isDirty(), true);
  } finally {
    await s.close();
  }
});

test('budget: a run already in progress counts against the wait', () => {
  const f = fakeDb();
  f.manual();
  let clock = 0;
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock }, { minIntervalMs: 0, killAfterMs: 15_000 });
  f.write();
  void c.request();
  clock += 5_000; // 10 s of the running one may remain, then a full run for this caller
  assert.equal(c.decide(25_999), 'budget');
  assert.equal(c.decide(26_000), 'hold');
  f.release();
});

test('a WAL position query that hangs counts as "changed" after the timeout', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator({ ...f.deps, currentLsn: () => new Promise<string | null>(() => {}) }, { lsnTimeoutMs: 30 });
  const t0 = Date.now();
  assert.equal(await c.request(), 'saved');
  assert.ok(Date.now() - t0 < 1000);
});

test('drain: waits for running write handlers (the deploy freeze uses it), bounded', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  const counts: number[] = [];
  const hold = holdResponseForSnapshot(c, { enabled: () => true, onInHandlerChange: (n) => counts.push(n) });
  let finish!: () => void;
  const app = express();
  app.use('/api', hold);
  app.post('/api/slow', (_req, res) => {
    finish = () => res.json({ ok: true });
  });
  const s = await serve(app);
  try {
    const p = fetch(`${s.base}/api/slow`, { method: 'POST' });
    for (let i = 0; i < 50 && hold.inHandler() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(hold.inHandler(), 1);
    assert.equal(await hold.drain(50), false, 'gives up after the bound');
    const drained = hold.drain(5_000);
    finish();
    assert.equal(await drained, true);
    assert.equal((await p).status, 200);
    assert.deepEqual(counts, [1, 0]);
  } finally {
    await s.close();
  }
});

test('runSnapshotScript: a stuck run is killed with its whole process group, and its lock is reaped at once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wijaha-req-'));
  const lock = path.join(dir, 'lock');
  const script = path.join(dir, 'stuck.sh');
  // takes the lock like snapshot.sh does, starts a "curl" child, and hangs
  fs.writeFileSync(script, `#!/bin/sh\nln -s $$ "${lock}"\nsleep 30 &\necho $! > "${dir}/child"\nwait\n`);
  const pidFile = path.join(dir, 'pgid');
  const t0 = Date.now();
  const r = await runSnapshotScript({ script, killAfterMs: 300, pidFile });
  assert.equal(r.ok, false);
  assert.match(r.out, /snapshot killed after 300 ms/);
  assert.ok(Date.now() - t0 < 3000);
  const child = Number(fs.readFileSync(path.join(dir, 'child'), 'utf8'));
  await new Promise((res) => setTimeout(res, 100));
  assert.throws(() => process.kill(child, 0), 'the child of the killed run is gone too');
  assert.equal(fs.existsSync(pidFile), false);
  // the next dump (here: the SIGTERM final one) reaps the dead holder's lock without waiting
  const snap = path.join(import.meta.dirname, '../../../deploy/snapshot.sh');
  const taken = spawnSync('sh', ['-c', `. "${snap}"; my_pid; LOCK_WAIT=1 lock_take "$MY_PID" && echo took`], {
    env: { ...process.env, LOCK: lock },
    encoding: 'utf8',
  });
  assert.match(taken.stdout, /took/);
  assert.match(taken.stderr, /took over a stale lock/);
});
