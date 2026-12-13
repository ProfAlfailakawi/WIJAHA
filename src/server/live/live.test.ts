import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  cardId, contentState, endPayload, fallbackWakeAt, LIVE_ABANDON_AFTER_MS, LIVE_MAX_AGE_MS, LIVE_MAX_CARDS, LIVE_WAKE_SLOT_MS,
  nextWakeAt, parseRegistration, parseUnregistration, planWake, type LiveRow,
} from './liveCard.ts';
import { createLiveService, type LiveStore } from './liveService.ts';
import { createWakeRunner } from './wakeRunner.ts';
import { liveWakeAuth, triggerClaimsAllowed, type TriggerClaims } from './wakeAuth.ts';
import { createWakeBooker } from './cloudTasks.ts';
import { isDeadTokenReason, type ApnsResult, type ApnsSender } from './apns.ts';

const NOW = 1_800_000_000_000;
const TOKEN = 'abababababababababababababababab';
const ACTIVITY = 'A1B2C3D4-0000-4000-8000-000000000001';
const body = (over: Record<string, unknown> = {}) => ({
  activityId: ACTIVITY, token: TOKEN, position: '3', total: '7', startedAtMs: String(NOW), arabic: '1', ...over,
});

// ---------------------------------------------------------------------------------------------------------------------
// The contract with Swift
// ---------------------------------------------------------------------------------------------------------------------

// The committed file is what the Swift tests decode. This test COMPARES the server's output to it and fails on any
// difference; it never rewrites the file by itself. After a deliberate contract change regenerate it on purpose with
// `UPDATE_LIVE_CONTRACT=1 npm test` and commit the new file together with the Swift side.
test('the contract file the Swift tests decode equals what this server code produces', () => {
  const registration = body();
  const parsed = parseRegistration(registration, NOW);
  assert.ok(parsed, 'the server parses the registration the app builds');
  const end = endPayload({ position: 3, total: 7, startedAtMs: NOW, arabic: true }, NOW / 1000);
  const file = path.join(process.cwd(), 'apple/NativeTests/Tests/NativeCoreTests/wijaha-live-contract.json');
  const expected = `${JSON.stringify({ note: 'Written by src/server/live/live.test.ts. Do not edit.', registration, parsedByServer: true, end }, null, 2)}\n`;
  if (process.env.UPDATE_LIVE_CONTRACT === '1') fs.writeFileSync(file, expected);
  assert.equal(fs.readFileSync(file, 'utf8'), expected, 'the committed contract differs from the server: regenerate it deliberately with UPDATE_LIVE_CONTRACT=1');
  assert.equal(end.aps.event, 'end');
  assert.equal(end.aps['dismissal-date'], NOW / 1000);
  assert.deepEqual(Object.keys(end.aps['content-state']).sort(), ['arabic', 'phase', 'position', 'startedAt', 'total']);
});

test('dates travel as seconds since 2001 and nothing else about the person travels', () => {
  const state = contentState({ position: 3, total: 7, startedAtMs: NOW, arabic: true });
  assert.equal(state.startedAt, NOW / 1000 - 978_307_200);
  assert.equal(JSON.stringify(endPayload({ position: 1, total: 2, startedAtMs: NOW, arabic: false }, 1)).includes('alert'), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------------------------------------------------

test('a registration is accepted whole or refused whole', () => {
  assert.deepEqual(parseRegistration(body(), NOW), { activityId: ACTIVITY, token: TOKEN, position: 3, total: 7, startedAtMs: NOW, arabic: true });
  assert.equal(parseRegistration(body({ arabic: '0' }), NOW)?.arabic, false);
  assert.equal(parseRegistration(body({ token: TOKEN.toUpperCase() }), NOW)?.token, TOKEN, 'a token is compared in lower case');
  const refused: Array<[string, Record<string, unknown>]> = [
    ['token not hex', { token: 'not-a-token-at-all-zzzzzzzz' }],
    ['token too short', { token: 'ab12' }],
    ['token too long', { token: 'a'.repeat(201) }],
    ['activity id with a path', { activityId: '../../etc/passwd' }],
    ['activity id too short', { activityId: 'abc' }],
    ['position beyond total', { position: '8' }],
    ['position zero', { position: '0' }],
    ['total huge', { total: '100000' }],
    ['float position', { position: '2.5' }],
    ['negative total', { total: '-3' }],
    ['start in the future', { startedAtMs: String(NOW + 3_600_000) }],
    ['start before any card could live', { startedAtMs: String(NOW - LIVE_MAX_AGE_MS - 1) }],
    ['language missing', { arabic: undefined }],
    ['language text', { arabic: 'yes' }],
  ];
  for (const [label, over] of refused) assert.equal(parseRegistration(body(over), NOW), null, label);
  for (const bad of [null, 'x', 5, []]) assert.equal(parseRegistration(bad, NOW), null);
  // Extra fields are ignored, never stored: a title or a name sent by mistake goes nowhere.
  assert.equal('scenarioTitle' in (parseRegistration(body({ scenarioTitle: 'مقابلة', email: 'a@b.c' }), NOW) as object), false);
});

test('an unregistration names the activity and its token', () => {
  assert.deepEqual(parseUnregistration({ activityId: ACTIVITY, token: TOKEN }), { activityId: ACTIVITY, token: TOKEN });
  assert.equal(parseUnregistration({ activityId: ACTIVITY }), null);
  assert.equal(parseUnregistration({ activityId: ACTIVITY, token: 'zz' }), null);
});

// ---------------------------------------------------------------------------------------------------------------------
// The wake-up plan
// ---------------------------------------------------------------------------------------------------------------------

const row = (over: Partial<LiveRow> = {}): LiveRow => ({
  id: 'r', token: TOKEN, position: 2, total: 5, startedAtMs: NOW - 3_600_000, arabic: true,
  createdAt: NOW - 3_600_000, usedAt: NOW - 3_600_000, attempts: 0, claimUntil: 0, ...over,
});

test('a wake-up ends only cards nobody used, forgets the very old, and leaves a claimed card to its sender', () => {
  const plan = planWake([
    row({ id: 'abandoned', usedAt: NOW - LIVE_ABANDON_AFTER_MS - 1 }),
    row({ id: 'fresh', usedAt: NOW - 60_000 }),
    row({ id: 'ancient', createdAt: NOW - LIVE_MAX_AGE_MS - 1, usedAt: NOW - 60_000 }),
    row({ id: 'claimed', usedAt: NOW - LIVE_ABANDON_AFTER_MS - 1, claimUntil: NOW + 30_000 }),
  ], NOW);
  assert.deepEqual(plan.end.map((r) => r.id), ['abandoned']);
  assert.deepEqual(plan.expired, ['ancient']);
  assert.deepEqual(plan.keep.map((r) => r.id).sort(), ['claimed', 'fresh']);
});

test('the next wake-up is on the grid, never in the past, and absent when no card is left', () => {
  assert.equal(nextWakeAt(null, NOW), null);
  const at = nextWakeAt(NOW - 60_000, NOW)!;
  assert.equal(at % LIVE_WAKE_SLOT_MS, 0);
  assert.ok(at >= NOW + 60_000 && at >= NOW - 60_000 + LIVE_ABANDON_AFTER_MS);
  assert.ok(nextWakeAt(NOW - 10 * LIVE_ABANDON_AFTER_MS, NOW)! >= NOW + 60_000, 'an overdue card is not retried in a tight loop');
  assert.ok(fallbackWakeAt(NOW) >= NOW + 5 * 60_000 && fallbackWakeAt(NOW) % LIVE_WAKE_SLOT_MS === 0);
});

// ---------------------------------------------------------------------------------------------------------------------
// The service
// ---------------------------------------------------------------------------------------------------------------------

function memoryStore() {
  const rows = new Map<string, LiveRow>();
  const store: LiveStore = {
    async count() { return rows.size; },
    async upsert(r) { const old = rows.get(r.id); rows.set(r.id, { ...r, createdAt: old?.createdAt ?? r.createdAt, attempts: 0, claimUntil: 0 }); },
    async removeIfToken(id, token) { const r = rows.get(id); if (r && r.token === token) { rows.delete(id); return true; } return false; },
    async removeMany(ids) { ids.forEach((id) => rows.delete(id)); },
    async due(usedBefore, createdBefore, limit) {
      return [...rows.values()].filter((r) => r.usedAt <= usedBefore || r.createdAt <= createdBefore).sort((a, b) => a.usedAt - b.usedAt).slice(0, limit);
    },
    async claim(id, now, until) { const r = rows.get(id); if (!r || r.claimUntil > now) return false; r.claimUntil = until; return true; },
    async release(id, attempts) { const r = rows.get(id); if (r) { r.claimUntil = 0; r.attempts = attempts; } },
    async oldestUsedAt() { const all = [...rows.values()].map((r) => r.usedAt); return all.length ? Math.min(...all) : null; },
    async purgeOlderThan(createdBefore) { for (const [id, r] of rows) if (r.createdAt <= createdBefore) rows.delete(id); },
  };
  return { rows, store };
}

function harness(opts: { apns?: Partial<ApnsSender> & { result?: () => ApnsResult }; booked?: number[]; bookOk?: boolean; configured?: boolean } = {}) {
  const { rows, store } = memoryStore();
  const sent: Array<{ token: string; payload: any; priority: number }> = [];
  const booked: number[] = opts.booked ?? [];
  let clock = NOW;
  const apns: ApnsSender = {
    configured: () => opts.configured !== false,
    async send(token, payload, priority) { sent.push({ token, payload, priority }); return opts.apns?.result ? opts.apns.result() : { sent: true }; },
  };
  const service = createLiveService({
    store, apns, now: () => clock, warn: () => {},
    booker: { configured: () => opts.configured !== false, async book(at) { booked.push(at); return opts.bookOk !== false; } },
  });
  return { rows, sent, booked, service, advance: (ms: number) => { clock += ms; } };
}

const reg = (id = ACTIVITY, over: Record<string, unknown> = {}) => parseRegistration(body({ activityId: id, ...over }), NOW)!;

test('a registration books its own wake-up and stores nothing about the person', async () => {
  const h = harness();
  assert.equal(await h.service.register(reg()), 'ok');
  assert.equal(h.rows.size, 1);
  assert.deepEqual(Object.keys([...h.rows.values()][0]!).sort(), ['arabic', 'attempts', 'claimUntil', 'createdAt', 'id', 'position', 'startedAtMs', 'token', 'total', 'usedAt']);
  assert.equal(h.booked.length, 1);
  assert.ok(h.booked[0]! >= NOW + LIVE_ABANDON_AFTER_MS && h.booked[0]! % LIVE_WAKE_SLOT_MS === 0);
  assert.notEqual([...h.rows.keys()][0], ACTIVITY, 'the activity id is stored hashed');
  assert.equal([...h.rows.keys()][0], cardId(ACTIVITY));
});

test('with pushes or wake-ups not set up, nothing is stored', async () => {
  const h = harness({ configured: false });
  assert.equal(await h.service.register(reg()), 'idle');
  assert.equal(h.rows.size, 0);
});

test('a registration still succeeds when the booking fails or hangs', async () => {
  const failed = harness({ bookOk: false });
  assert.equal(await failed.service.register(reg()), 'ok');
  const { store } = memoryStore();
  const hang = createLiveService({ store, apns: { configured: () => true, send: async () => ({ sent: true }) }, bookingBudgetMs: 20, warn: () => {},
    booker: { configured: () => true, book: () => new Promise(() => {}) } });
  const started = Date.now();
  assert.equal(await hang.register(reg()), 'ok');
  assert.ok(Date.now() - started < 1000, 'the request never waits for the booking past its budget');
});

test('a new reading counts as use: usedAt moves, createdAt stays', async () => {
  const h = harness();
  await h.service.register(reg());
  const created = [...h.rows.values()][0]!.createdAt;
  h.advance(10 * 60_000);
  await h.service.register(reg(ACTIVITY, { position: '4' }));
  const r = [...h.rows.values()][0]!;
  assert.equal(r.createdAt, created);
  assert.equal(r.usedAt, NOW + 10 * 60_000);
  assert.equal(r.position, 4);
  assert.equal(h.rows.size, 1);
});

test('the table is capped and old rows make room first', async () => {
  const h = harness();
  for (let i = 0; i < LIVE_MAX_CARDS; i++) h.rows.set(`x${i}`, row({ id: `x${i}`, createdAt: NOW - 60_000, usedAt: NOW - 60_000 }));
  assert.equal(await h.service.register(reg()), 'full');
  for (const r of h.rows.values()) r.createdAt = NOW - LIVE_MAX_AGE_MS - 1;
  assert.equal(await h.service.register(reg()), 'ok');
});

test('unregister removes the card only for its own token and is quiet otherwise', async () => {
  const h = harness();
  await h.service.register(reg());
  await h.service.unregister(ACTIVITY, 'f'.repeat(32));
  assert.equal(h.rows.size, 1, 'a wrong token removes nothing');
  await h.service.unregister(ACTIVITY, TOKEN);
  assert.equal(h.rows.size, 0);
  await h.service.unregister(ACTIVITY, TOKEN); // a second one is not an error
});

test('a wake-up ends an abandoned card with one low-priority end push and books the next wake-up', async () => {
  const h = harness();
  await h.service.register(reg());
  await h.service.register(reg('B1B2C3D4-0000-4000-8000-000000000002'));
  h.advance(10 * 60_000);
  await h.service.register(reg('B1B2C3D4-0000-4000-8000-000000000002', { position: '5' })); // used again: not abandoned
  h.advance(LIVE_ABANDON_AFTER_MS - 5 * 60_000);
  h.booked.length = 0;
  const result = await h.service.wake();
  assert.equal(result.ended, 1);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0]!.priority, 5);
  assert.equal(h.sent[0]!.payload.aps.event, 'end');
  assert.equal(h.rows.size, 1, 'the card still in use stays');
  assert.equal(h.booked.length, 1, 'one wake-up booked for the remaining card');
  assert.ok(h.booked[0]! > NOW + 10 * 60_000);
});

test('a dead token is dropped, a failed send is retried up to a limit and books a fallback wake-up', async () => {
  let result: ApnsResult = { sent: false, dead: true, reason: 'BadDeviceToken' };
  const h = harness({ apns: { result: () => result } });
  await h.service.register(reg());
  h.advance(LIVE_ABANDON_AFTER_MS + 1);
  await h.service.wake();
  assert.equal(h.rows.size, 0, 'a dead token leaves the table');

  result = { sent: false, reason: 'HTTP_500' };
  await h.service.register(reg());
  h.advance(LIVE_ABANDON_AFTER_MS + 1);
  h.booked.length = 0;
  const first = await h.service.wake();
  assert.equal(first.failed, 1);
  assert.equal(h.rows.size, 1, 'kept for another try');
  assert.ok(h.booked.some((at) => at >= fallbackWakeAt(NOW)), 'a failed dispatch still books a fallback wake-up');
  await h.service.wake();
  await h.service.wake();
  assert.equal(h.rows.size, 0, 'dropped after the last attempt (the system ends the card anyway)');
});

test('when pushes are not configured a wake-up sends nothing and keeps the cards', async () => {
  const h = harness({ apns: { result: () => ({ sent: false, reason: 'APNS_NOT_CONFIGURED' }) } });
  await h.service.register(reg());
  h.advance(LIVE_ABANDON_AFTER_MS + 1);
  await h.service.wake();
  assert.equal(h.rows.size, 1);
});

test('a failed read books a fallback wake-up and reports the failure', async () => {
  const h = harness();
  const broken = createLiveService({
    store: { ...memoryStore().store, due: async () => { throw new Error('db down'); } },
    apns: { configured: () => true, send: async () => ({ sent: true }) }, warn: () => {}, now: () => NOW,
    booker: { configured: () => true, async book(at) { h.booked.push(at); return true; } },
  });
  await assert.rejects(broken.wake(), /db down/);
  assert.deepEqual(h.booked, [fallbackWakeAt(NOW)]);
});

test('a wake-up reads at most one batch', async () => {
  let asked = 0;
  const base = memoryStore().store;
  const svc = createLiveService({
    store: { ...base, due: async (_u, _c, limit) => { asked = limit; return []; } },
    apns: { configured: () => true, send: async () => ({ sent: true }) }, booker: { configured: () => false, book: async () => false }, now: () => NOW,
  });
  await svc.wake();
  assert.ok(asked > 0 && asked <= 100);
});

// ---------------------------------------------------------------------------------------------------------------------
// The wake-up runner
// ---------------------------------------------------------------------------------------------------------------------

test('only one wake-up awaits; the others answer at once and one follow-up run is guaranteed', async () => {
  let runs = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const failures: unknown[] = [];
  const wake = createWakeRunner({
    run: async () => { runs += 1; if (runs === 1) await gate; },
    onFailure: (e) => failures.push(e), minGapMs: 0, wait: async () => {},
  });
  const owner = wake();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await wake(), 'queued');
  assert.equal(await wake(), 'queued', 'a third call joins the same follow-up');
  release();
  assert.equal(await owner, 'done');
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(runs, 2, 'exactly one follow-up run');
  assert.deepEqual(failures, []);
});

test('a slow run is answered after the budget and carries on; a failing run is caught and reported', async () => {
  let finished = false;
  const slow = createWakeRunner({ run: () => new Promise<void>((resolve) => setTimeout(() => { finished = true; resolve(); }, 60)), onFailure: () => {}, budgetMs: 10, minGapMs: 0, wait: async () => {} });
  assert.equal(await slow(), 'slow');
  assert.equal(finished, false);
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(finished, true);

  const seen: unknown[] = [];
  const failing = createWakeRunner({ run: async () => { throw new Error('boom'); }, onFailure: (e) => seen.push(e), minGapMs: 0, wait: async () => {} });
  assert.equal(await failing(), 'failed');
  assert.equal(seen.length, 1);
});

test('runs start at least the minimum gap apart', async () => {
  let time = 0;
  const waits: number[] = [];
  const wake = createWakeRunner({ run: async () => {}, onFailure: () => {}, minGapMs: 5000, now: () => time, wait: async (ms) => { waits.push(ms); time += ms; } });
  await wake();
  time = 1000;
  await wake();
  assert.deepEqual(waits, [4000]);
});

// ---------------------------------------------------------------------------------------------------------------------
// Who may wake it
// ---------------------------------------------------------------------------------------------------------------------

const SA = 'wijaha-live-trigger@wijaha.iam.gserviceaccount.com';
const good: TriggerClaims = { email: SA, email_verified: true, aud: 'https://wijaha-3aqycdcnmq-ew.a.run.app/internal/live-wake' };

async function call(authorization: string | undefined, claims: TriggerClaims | Error, serviceAccount = SA, hosts = 'wijaha-3aqycdcnmq-ew.a.run.app') {
  const out = { status: 0, passed: false, refusedHook: 0 };
  const auth = liveWakeAuth({
    serviceAccount: () => serviceAccount, audienceHosts: () => hosts,
    verify: async () => { if (claims instanceof Error) throw claims; return claims; },
    refused: (_req, res, status) => { out.refusedHook += 1; (res as any).status(status).end(); },
  });
  await auth({ headers: { authorization } }, { status: (code: number) => ({ end: () => { out.status = code; } }) }, () => { out.passed = true; });
  return out;
}

test('the trigger account with an audience on this service is let in, nobody else', async () => {
  assert.equal((await call('Bearer t', good)).passed, true);
  assert.deepEqual(await call(undefined, good), { status: 401, passed: false, refusedHook: 1 });
  assert.deepEqual(await call('Bearer forged', new Error('bad signature')), { status: 401, passed: false, refusedHook: 1 });
  for (const claims of [{ ...good, email: 'other@wijaha.iam.gserviceaccount.com' }, { ...good, email_verified: false }, { ...good, aud: 'https://evil.a.run.app/x' },
    { ...good, aud: 'http://wijaha-3aqycdcnmq-ew.a.run.app/x' }, { ...good, aud: undefined }, { ...good, aud: 'https://wijaha-3aqycdcnmq-ew.a.run.app.evil.example/x' }]) {
    assert.deepEqual(await call('Bearer t', claims), { status: 403, passed: false, refusedHook: 1 }, JSON.stringify(claims));
  }
});

test('it fails closed when it is not set up', async () => {
  assert.deepEqual(await call('Bearer t', good, ''), { status: 403, passed: false, refusedHook: 1 }, 'no service account configured');
  assert.deepEqual(await call('Bearer t', good, SA, ''), { status: 403, passed: false, refusedHook: 1 }, 'no audience host configured');
  assert.equal(triggerClaimsAllowed(good, SA, ' , '), false);
});

test('Google signing keys are refetched at most once a minute', () => {
  const source = fs.readFileSync('src/server/live/wakeAuth.ts', 'utf8');
  assert.match(source, /cooldownDuration: 60_000/);
});

// ---------------------------------------------------------------------------------------------------------------------
// Booking and APNs plumbing
// ---------------------------------------------------------------------------------------------------------------------

test('the booker names one task per slot, signs it as the trigger account, treats 409 as booked, and books nothing unconfigured', async () => {
  const env = { LIVE_WAKE_QUEUE: 'projects/p/locations/europe-west1/queues/q', LIVE_WAKE_URL: 'https://svc-x.a.run.app/internal/live-wake', LIVE_TRIGGER_SA: SA } as NodeJS.ProcessEnv;
  const calls: Array<{ url: string; init: any }> = [];
  let status = 200;
  const fetcher = (async (url: string, init: any) => {
    calls.push({ url, init });
    if (String(url).includes('metadata')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }));
    return new Response('{}', { status });
  }) as unknown as typeof fetch;
  const booker = createWakeBooker(env, fetcher);
  assert.equal(await booker.book(NOW), true);
  const task = JSON.parse(calls.find((c) => c.url.includes('cloudtasks'))!.init.body).task;
  assert.equal(task.name, `projects/p/locations/europe-west1/queues/q/tasks/wijaha-live-${NOW}`);
  assert.deepEqual(task.httpRequest.oidcToken, { serviceAccountEmail: SA, audience: env.LIVE_WAKE_URL });
  assert.match(task.httpRequest.url, /^https:\/\/svc-x\.a\.run\.app\//);
  status = 409;
  assert.equal(await booker.book(NOW), true, 'already booked for this slot');
  status = 500;
  assert.equal(await booker.book(NOW + 1), false);
  assert.equal(await createWakeBooker({} as NodeJS.ProcessEnv, fetcher).book(NOW), false);
  assert.equal(createWakeBooker({} as NodeJS.ProcessEnv, fetcher).configured(), false);
});

test('APNs answers that mean «this token is gone»', () => {
  assert.equal(isDeadTokenReason(410, 'Unregistered'), true);
  assert.equal(isDeadTokenReason(400, 'BadDeviceToken'), true);
  assert.equal(isDeadTokenReason(403, 'InvalidProviderToken'), false, 'our own key problem is not the card\'s');
  assert.equal(isDeadTokenReason(429, 'TooManyRequests'), false);
});

// ---------------------------------------------------------------------------------------------------------------------
// The routes
// ---------------------------------------------------------------------------------------------------------------------

test('the routes are mounted before the snapshot hold, behind the limiters, and the wake route behind the refused-call limiter, then the OIDC check, then the ceiling', () => {
  const server = fs.readFileSync('server.ts', 'utf8');
  assert.ok(server.indexOf('registerLiveActivityRoutes(app') > 0);
  assert.ok(server.indexOf('registerLiveActivityRoutes(app') < server.indexOf("app.use('/api', snapshotHold)"), 'a card row never costs an upload');
  const routes = fs.readFileSync('src/server/live/routes.ts', 'utf8');
  assert.match(routes, /app\.post\('\/internal\/live-wake', refusedLimiter, trigger as unknown as express\.RequestHandler, wakeCeiling,/);
  assert.match(routes, /app\.post\('\/api\/live-activity\/register', registerLimiter, json,/);
  assert.match(routes, /app\.post\('\/api\/live-activity\/unregister', unregisterLimiter, json,/);
  assert.match(routes, /limit: 300/);
});

test('the routes answer as documented (real express app, fake service, no network)', async () => {
  const express = (await import('express')).default;
  const { registerLiveActivityRoutes } = await import('./routes.ts');
  const calls: string[] = [];
  let frozen = false;
  const service = {
    register: async (r: { position: number }) => { calls.push(`register:${r.position}`); return 'ok' as const; },
    unregister: async () => { calls.push('unregister'); },
    wake: async () => { calls.push('wake'); return { ended: 0, dropped: 0, failed: 0, next: null }; },
    registerEventDay: async () => 'ok' as const,
    unregisterEventDay: async () => {},
    unregisterAndroidEventDay: async () => {},
  };
  const app = express();
  registerLiveActivityRoutes(app, {
    isFrozen: () => frozen, service,
    verify: async (t) => { if (t !== 'good') throw new Error('bad'); return good; },
    env: { LIVE_TRIGGER_SA: SA, LIVE_WAKE_HOSTS: 'wijaha-3aqycdcnmq-ew.a.run.app' } as NodeJS.ProcessEnv,
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const post = (p: string, payload: unknown, headers: Record<string, string> = {}) =>
    fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload) });
  try {
    assert.equal((await post('/api/live-activity/register', body({ startedAtMs: String(Date.now()) }))).status, 200);
    assert.equal((await post('/api/live-activity/register', { token: 'x' })).status, 400);
    assert.equal((await post('/api/live-activity/unregister', { activityId: ACTIVITY, token: TOKEN })).status, 200);
    frozen = true;
    const during = await post('/api/live-activity/register', body({ startedAtMs: String(Date.now()) }));
    assert.equal(during.status, 503);
    assert.equal(during.headers.get('retry-after'), '60');
    frozen = false;
    assert.equal((await post('/internal/live-wake', {})).status, 401);
    assert.equal((await post('/internal/live-wake', {}, { authorization: 'Bearer nope' })).status, 401);
    assert.equal(calls.includes('wake'), false, 'a stranger never starts a run');
    assert.equal((await post('/internal/live-wake', {}, { authorization: 'Bearer good' })).status, 204);
    assert.ok(calls.includes('wake'));
    assert.equal((await post('/api/live-activity/register', body({ startedAtMs: String(Date.now()) }))).headers.get('cache-control'), 'no-store');
  } finally {
    server.close();
  }
});
