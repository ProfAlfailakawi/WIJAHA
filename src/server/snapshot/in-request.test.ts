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

// A fake database + snapshot runner with a fake clock. The coordinator's window timer jumps the
// clock to its deadline, so "wait 10 s for the window" takes no real time.
function fakeDb() {
  let lsn = 1;
  let saved: number | null = null;
  let runs = 0;
  let clock = 1_000_000;
  const startedAt: number[] = [];
  let releaseNext: Array<(r: SnapshotRun) => void> = [];
  let auto: SnapshotRun | null = { ok: true, out: 'snapshot saved (5 bytes)' };
  const deps: SnapshotDeps = {
    ...quiet,
    now: () => clock,
    setTimer: (fn, ms) => {
      const at = clock + ms;
      setImmediate(() => {
        if (clock < at) clock = at;
        fn();
      });
    },
    currentLsn: async () => `0/${lsn}`,
    savedLsn: () => (saved === null ? null : `0/${saved}`),
    runSnapshot: () => {
      runs++;
      startedAt.push(clock);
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
    startedAt: () => startedAt,
    saved: () => saved,
    now: () => clock,
    advance: (ms: number) => void (clock += ms),
    manual: () => void (auto = null),
    release: (r: SnapshotRun = { ok: true, out: 'snapshot saved (5 bytes)' }) => {
      const pending = releaseNext;
      releaseNext = [];
      pending.forEach((f) => f(r));
      return pending.length;
    },
  };
}
const tick = async (n = 3) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};

test('in-request snapshot: saves after a write, then skips while nothing changed', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps);
  f.write();
  assert.equal(await c.request(), 'saved');
  assert.equal(await c.request(), 'unchanged');
  assert.equal(f.runs(), 1);
  f.write();
  assert.equal(await c.request(), 'saved');
  assert.equal(f.runs(), 2);
});

test('in-request snapshot: concurrent writes are coalesced, and a write during a run gets a later run', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  f.write();
  const first = c.request();
  await tick();
  assert.equal(f.runs(), 1);
  f.write(); // three requests finish while run 1 uploads: their writes may be newer than run 1's dump
  const waiting = [c.request(), c.request(), c.request()];
  await tick();
  assert.equal(f.runs(), 1, 'no second dump while one is running');
  f.release();
  assert.equal(await first, 'saved');
  await tick(6);
  assert.equal(f.runs(), 2, 'exactly one more dump covers all three');
  f.release();
  assert.deepEqual(await Promise.all(waiting), ['saved', 'saved', 'saved']);
  assert.equal(f.saved(), 3, 'the shared run covers the latest write');
});

test('A: a change marked dirty during a run is not cleared by that run', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  f.write(); // write A
  const a = c.request();
  await tick();
  assert.equal(f.runs(), 1, "A's run is dumping");
  f.write(); // write B commits during A's run and is deferred (no budget)
  c.markDirty();
  f.release();
  assert.equal(await a, 'saved');
  assert.equal(c.isDirty(), true, "B is not in A's dump: still dirty");
  // the next run, which started after B, clears it
  f.advance(1);
  const b = c.request();
  await tick();
  f.release();
  assert.equal(await b, 'saved');
  assert.equal(c.isDirty(), false);
  assert.equal(f.saved(), 3);
});

test('a failure is reported, the data stays dirty, and a read saves it once the window is open', async () => {
  const f = fakeDb();
  f.manual();
  const warned: string[] = [];
  const c = createSnapshotCoordinator({ ...f.deps, warn: (l) => warned.push(l) }, { minIntervalMs: 10_000 });
  f.write();
  const p = c.request();
  await tick();
  f.release({ ok: false, out: 'snapshot attempt 1/1 failed: upload HTTP 000, curl exit 55' });
  assert.equal(await p, 'failed');
  assert.match(warned[0], /snapshot after write FAILED in \d+ ms .*curl exit 55/);
  assert.equal(c.isDirty(), true);
  assert.equal(c.readFlushDue(), false, 'not inside the window');
  f.advance(10_000);
  assert.equal(c.readFlushDue(), true);
  const retry = c.request();
  await tick();
  f.release();
  assert.equal(await retry, 'saved');
  assert.equal(c.isDirty(), false);
});

test('"skipped" (freeze or shutdown) is neither a save nor a failure', async () => {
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

test('an unreadable or hanging WAL position never skips a snapshot', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator({ ...f.deps, currentLsn: async () => { throw new Error('db down'); } }, { minIntervalMs: 0 });
  assert.equal(await c.request(), 'saved');
  assert.equal(await c.request(), 'saved');
  const g = fakeDb();
  const c2 = createSnapshotCoordinator({ ...g.deps, currentLsn: () => new Promise<string | null>(() => {}) }, { lsnTimeoutMs: 30 });
  const t0 = Date.now();
  assert.equal(await c2.request(), 'saved');
  assert.ok(Date.now() - t0 < 1000);
});

test('B: writes inside the window are held, then all saved by one run that starts when the window opens', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 10_000 });
  f.write();
  assert.equal(c.decide(30_000), 'hold');
  assert.equal(await c.request(), 'saved');
  const firstAt = f.startedAt()[0];
  // a burst 2 s later: three writes, all inside the window
  f.advance(2_000);
  f.write();
  assert.equal(c.decide(30_000), 'hold', '8 s left in the window + 13 s run (2.5 s WAL query + 10.5 s kill) + 1 s margin fits 30 s');
  const burst = [c.request()];
  f.write();
  burst.push(c.request());
  f.write();
  burst.push(c.request());
  assert.deepEqual(await Promise.all(burst), ['saved', 'saved', 'saved']);
  assert.equal(f.runs(), 2, 'one upload for the whole burst');
  assert.ok(f.startedAt()[1] >= firstAt + 10_000, 'the shared run starts only when the window opens');
  assert.equal(f.saved(), 5, 'it covers every write of the burst');
  assert.equal(c.isDirty(), false);
});

test('B: a write is deferred (dirty) only when its budget cannot cover the window + a run, or past the daily cap', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 10_000, maxUploadsPerDay: 2 });
  assert.equal(c.decide(14_000), 'hold', 'no window: 13 s run (2.5 s WAL query + 10.5 s kill) + 1 s');
  assert.equal(c.decide(13_999), 'budget');
  f.write();
  await c.request();
  f.advance(1_000);
  assert.equal(c.decide(23_000), 'hold', '9 s window + 13 s + 1 s');
  assert.equal(c.decide(22_999), 'budget');
  f.advance(9_000);
  f.write();
  await c.request(); // second upload of the day
  f.advance(10_000);
  assert.equal(c.decide(30_000), 'daily-cap');
  f.advance(24 * 3600_000);
  assert.equal(c.decide(30_000), 'hold');
});

test('budget: a run already in progress counts against the wait', () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  f.write();
  void c.request();
  return tick().then(() => {
    f.advance(5_000); // 8 s of the running one (13 s bound) may remain, then a full 13 s run, + 1 s
    assert.equal(c.decide(21_999), 'budget');
    assert.equal(c.decide(22_000), 'hold');
    f.release();
  });
});

async function serve(app: express.Express) {
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}

test('middleware: a write response waits for its snapshot; reads do not', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: f.now }));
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
    for (let i = 0; i < 50 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1, 'snapshot started inside the request');
    const get = await fetch(`${s.base}/api/list`);
    assert.equal(get.headers.get('server-timing'), null, 'a read is not held');
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(answered, false, 'the write is still held while its snapshot uploads');
    assert.equal(f.release(), 1);
    const r = await post;
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: true });
    assert.match(r.timing ?? '', /^snapshot;dur=\d+;desc="saved"$/);
  } finally {
    await s.close();
  }
});

test('middleware: a second write inside the window is held until the shared run saves it', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 10_000 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: f.now }));
  app.post('/api/w', (_req, res) => {
    f.write();
    res.json({ ok: true });
  });
  const s = await serve(app);
  try {
    assert.match((await fetch(`${s.base}/api/w`, { method: 'POST' })).headers.get('server-timing') ?? '', /desc="saved"/);
    f.advance(3_000);
    const t2 = (await fetch(`${s.base}/api/w`, { method: 'POST' })).headers.get('server-timing');
    assert.match(t2 ?? '', /desc="saved"/, 'held, not deferred');
    assert.equal(f.runs(), 2);
    assert.ok(f.startedAt()[1] - f.startedAt()[0] >= 10_000);
    assert.equal(f.saved(), 3);
    assert.equal(c.isDirty(), false);
  } finally {
    await s.close();
  }
});

test('middleware: a write that changed nothing answers at once; disabled = untouched', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  await c.request(); // baseline saved
  let enabled = true;
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => enabled, now: f.now }));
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

test('middleware: handler time counts; a long /api/query is answered at once and leaves the data dirty', async () => {
  const f = fakeDb();
  const c = createSnapshotCoordinator(f.deps, { minIntervalMs: 0 });
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: f.now }));
  app.post('/api/query', (_req, res) => {
    f.advance(40_000); // the LLM pipeline took 40 s: 10 s of the 50 s budget left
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

test('middleware: the hold is capped even if a run never returns; the data stays dirty', async () => {
  const f = fakeDb();
  f.manual(); // this run never finishes by itself
  // run bound 10 + 50 ms, + 1 s margin, fits the 1.1 s cap, so the response is held
  const c = createSnapshotCoordinator({ ...f.deps, now: Date.now }, { minIntervalMs: 0, killAfterMs: 50, lsnTimeoutMs: 10 });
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

test('middleware: a streamed write response is closed only after the snapshot', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: f.now }));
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
    for (let i = 0; i < 50 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1);
    f.release();
    assert.equal(await textP, 'event: a\ndata: 1\n\nevent: done\ndata: 2\n\n');
  } finally {
    await s.close();
  }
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

test('G1: with the default limits, a write arriving 200 ms into a run is held, not deferred', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps); // 10 s window, 10.5 s kill, 2.5 s WAL query
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, now: f.now }));
  app.post('/api/w', (_req, res) => {
    f.write();
    res.json({ ok: true });
  });
  const s = await serve(app);
  try {
    const first = fetch(`${s.base}/api/w`, { method: 'POST' });
    for (let i = 0; i < 50 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1);
    f.advance(200);
    assert.equal(c.decide(30_000), 'hold', '12.8 s left of the running run + 13 s + 1 s = 26.8 s < 30 s');
    const second = fetch(`${s.base}/api/w`, { method: 'POST' });
    await new Promise((r) => setTimeout(r, 50));
    f.release();
    assert.match((await first).headers.get('server-timing') ?? '', /desc="saved"/);
    for (let i = 0; i < 50 && f.runs() < 2; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 2, 'the next run starts after the first one');
    f.release();
    const t2 = (await second).headers.get('server-timing') ?? '';
    assert.match(t2, /desc="saved"/, `held, not deferred: ${t2}`);
    assert.equal(c.isDirty(), false);
  } finally {
    await s.close();
  }
});

test('deploy freeze: releaseHeld() sends held write responses at once', async () => {
  const f = fakeDb();
  f.manual(); // the snapshot never finishes by itself
  const c = createSnapshotCoordinator(f.deps);
  const hold = holdResponseForSnapshot(c, { enabled: () => true, now: f.now });
  const app = express();
  app.use('/api', hold);
  app.post('/api/w', (_req, res) => {
    f.write();
    res.json({ ok: true });
  });
  const s = await serve(app);
  try {
    const p = fetch(`${s.base}/api/w`, { method: 'POST' });
    for (let i = 0; i < 50 && f.runs() === 0; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(f.runs(), 1, 'held on a running snapshot');
    assert.equal(hold.releaseHeld(), 1);
    const r = await p;
    assert.equal(r.status, 200);
    assert.match(r.headers.get('server-timing') ?? '', /desc="released"/);
    assert.equal(hold.releaseHeld(), 0);
    f.release();
  } finally {
    await s.close();
  }
});
