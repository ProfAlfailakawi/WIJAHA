import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  createSnapshotCoordinator,
  holdResponseForSnapshot,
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
  const c = createSnapshotCoordinator({ ...f.deps, now: () => clock, warn: (l) => warned.push(l) });
  f.write();
  const p = c.request();
  await tick();
  f.release({ ok: false, out: 'snapshot attempt 1/1 failed: upload HTTP 000, curl exit 55' });
  assert.equal(await p, 'failed');
  assert.match(warned[0], /snapshot after write FAILED in \d+ ms .*curl exit 55/);
  assert.equal(c.needsRetry(), true);
  assert.equal(c.readRetryDue(), false, 'not right after the failure');
  clock += 60_000;
  assert.equal(c.readRetryDue(), true);
  const retry = c.request();
  await tick();
  f.release();
  assert.equal(await retry, 'saved');
  assert.equal(c.needsRetry(), false);
  assert.equal(c.readRetryDue(), false);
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
  assert.equal(c.needsRetry(), false);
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
  const c = createSnapshotCoordinator(f.deps);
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
  const c = createSnapshotCoordinator(f.deps);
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

test('in-request snapshot middleware: the hold is capped; the response still goes out', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
  const app = express();
  app.use('/api', holdResponseForSnapshot(c, { enabled: () => true, maxHoldMs: 100 }));
  app.delete('/api/thing', (_req, res) => {
    f.write();
    res.status(204).end();
  });
  const s = await serve(app);
  try {
    const t0 = Date.now();
    const r = await fetch(`${s.base}/api/thing`, { method: 'DELETE' });
    assert.equal(r.status, 204);
    assert.ok(Date.now() - t0 < 2000);
    assert.match(r.headers.get('server-timing') ?? '', /desc="timeout"/);
    f.release();
  } finally {
    await s.close();
  }
});

test('in-request snapshot middleware: a streamed write response is closed only after the snapshot', async () => {
  const f = fakeDb();
  f.manual();
  const c = createSnapshotCoordinator(f.deps);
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
