import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { applyDelay, buildSchedule, statusAt, TEMPLATES } from '../../shared/tools/live.ts';
import {
  ALERT_WORDS, alertWordsFor, decisiveIndex, evaluate, eventAlertPayload, eventCardId, eventContentState, eventEndPayload, EVENTDAY_LINGER_MS,
  EVENTDAY_MAX_AGE_MS, EVENTDAY_MAX_ATTEMPTS, EVENTDAY_PIN_WINDOW_MS, EVENTDAY_STALE_GRACE_MS, eventUpdatePayload, firstWakeAt,
  parseEventRegistration, planEventRow, scheduleText, templateById, type EventRow,
} from './eventDay.ts';
import { createLiveService, type EventDayStore, type LiveStore } from './liveService.ts';
import { fallbackWakeAt } from './liveCard.ts';
import type { ApnsResult, ApnsSender } from './apns.ts';
import type { FcmSender, LiveFcmData } from './fcm.ts';

const MIN = 60_000;
const T0 = 1_800_000_000_000; // the event itself (a whole minute)
const TOKEN = 'cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd';
const ACTIVITY = 'E1B2C3D4-0000-4000-8000-000000000001';
const template = TEMPLATES[0]!; // official reception: 9 steps, the event itself is step 4 (minute 0)
const sheet = (delay = 0) => buildSchedule(template, new Date(T0), delay).map((s): [number, number] => [s.start.getTime(), s.end.getTime()]);
const NOW = T0 - 100 * MIN;

const wire = (over: Record<string, unknown> = {}) => ({
  activityId: ACTIVITY, token: TOKEN, templateId: template.id, schedule: scheduleText(sheet()), delayMin: '0', emergency: '0', arabic: '1',
  others: '0', alertOk: '1', ...over,
});

// ---------------------------------------------------------------------------------------------------------------------
// The contract with Swift
// ---------------------------------------------------------------------------------------------------------------------

// The committed file is what the Swift tests decode. This test COMPARES the server's output to it and fails on any
// difference; it never rewrites the file by itself. After a deliberate contract change regenerate it on purpose with
// `UPDATE_LIVE_CONTRACT=1 npm test` and commit the new file together with the Swift side.
test('the contract file the Swift tests decode equals what this server code produces', () => {
  // A run sheet where a +10 delay was applied from inside step 4 (the event itself), so the times are the real ones.
  const steps = applyDelay(buildSchedule(template, new Date(T0)), new Date(T0 + 5 * MIN), 10).map((s): [number, number] => [s.start.getTime(), s.end.getTime()]);
  const registration = wire({ schedule: scheduleText(steps), delayMin: '10', emergency: '1', others: '2' });
  const parsed = parseEventRegistration(registration, T0 - 30 * MIN);
  assert.ok(parsed, 'the server parses the registration the app builds');
  const reading = { templateId: template.id, steps, delayMin: 10, emergency: true, arabic: true, others: 2, alertOk: true };
  const moments: Array<[string, number]> = [
    ['before the first step', T0 - 130 * MIN],
    ['first step running', T0 - 80 * MIN],
    ['the event itself starts', T0 + 1_000],
    ['inside the delayed step', T0 + 5 * MIN],
    ['a late step', T0 + 50 * MIN],
    ['after the last step', T0 + 400 * MIN],
  ];
  const cases = moments.map(([label, now]) => {
    const row: EventRow = { ...reading, id: 'r', token: TOKEN, nextAt: 1, alerted: false, createdAt: 1, usedAt: 1, attempts: 0, claimUntil: 0 };
    const action = planEventRow(row, now);
    assert.notEqual(action.kind, 'wait');
    const aps = (action as { payload: { aps: Record<string, unknown> } }).payload.aps;
    return {
      label, nowMs: now, action: action.kind, priority: (action as { priority: number }).priority, event: aps.event,
      hasAlert: 'alert' in aps, state: aps['content-state'], staleDate: aps['stale-date'] ?? null, dismissalDate: aps['dismissal-date'] ?? null,
    };
  });
  const file = path.join(process.cwd(), 'apple/NativeTests/Tests/NativeCoreTests/wijaha-eventday-contract.json');
  const expected = `${JSON.stringify({
    note: 'Written by src/server/live/eventDay.test.ts. Do not edit.', registration, parsedByServer: true,
    reading: { templateId: template.id, delayMin: 10, emergency: true, arabic: true, others: 2, alertOk: true, schedule: scheduleText(steps) }, cases,
  }, null, 2)}\n`;
  if (process.env.UPDATE_LIVE_CONTRACT === '1') fs.writeFileSync(file, expected);
  assert.equal(fs.readFileSync(file, 'utf8'), expected, 'the committed contract differs from the server: regenerate it deliberately with UPDATE_LIVE_CONTRACT=1');
  // The sound is made only within two minutes of the event's start: «inside the delayed step» (5 min in) is a silent update.
  assert.deepEqual(cases.map((c) => c.action), ['update', 'update', 'alert', 'update', 'update', 'end']);
});

// ---------------------------------------------------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------------------------------------------------

test('a registration is accepted whole or refused whole', () => {
  const ok = parseEventRegistration(wire(), NOW)!;
  assert.equal(ok.templateId, template.id);
  assert.equal(ok.steps.length, template.steps.length);
  assert.equal(ok.arabic, true);
  assert.equal(ok.alertOk, true);
  const shifted = (hours: number) => scheduleText(sheet().map(([s, e]): [number, number] => [s + hours * 3_600_000, e + hours * 3_600_000]));
  const refused: Array<[string, Record<string, unknown>]> = [
    ['token not hex', { token: 'not-a-token-at-all-zzzzzzzz' }],
    ['activity id with a path', { activityId: '../../etc/passwd' }],
    ['unknown template', { templateId: 'wedding' }],
    ['schedule with the wrong number of steps', { schedule: scheduleText(sheet().slice(1)) }],
    ['schedule text not numbers', { schedule: 'a-b,c-d' }],
    ['a step that ends before it starts', { schedule: scheduleText(sheet().map(([s, e], i): [number, number] => (i === 2 ? [e, s] : [s, e]))) }],
    ['steps out of order', { schedule: scheduleText(sheet().map(([s, e], i): [number, number] => (i === 3 ? [s - 4 * 3_600_000, e - 4 * 3_600_000] : [s, e]))) }],
    ['a step seven hours long', { schedule: scheduleText(sheet().map(([s, e], i): [number, number] => (i === 1 ? [s, s + 7 * 3_600_000] : [s, e]))) }],
    ['pinned more than six hours ahead', { schedule: shifted(8) }],
    ['a sheet older than any card can live', { schedule: shifted(-10) }],
    ['delay beyond reason', { delayMin: '9999' }],
    ['float delay', { delayMin: '2.5' }],
    ['others beyond nine', { others: '10' }],
    ['emergency text', { emergency: 'medical' }],
    ['language missing', { arabic: undefined }],
    ['alert flag missing', { alertOk: undefined }],
  ];
  for (const [label, over] of refused) assert.equal(parseEventRegistration(wire(over), NOW), null, label);
  for (const bad of [null, 'x', 5, []]) assert.equal(parseEventRegistration(bad, NOW), null);
  const sneaky = parseEventRegistration(wire({ stepTitles: 'step names', guest: 'x', email: 'a@b.c', emergencyKind: 'medical' }), NOW) as object;
  for (const key of ['stepTitles', 'guest', 'email', 'emergencyKind']) assert.equal(key in sneaky, false, `${key} is never kept`);
  assert.equal(EVENTDAY_PIN_WINDOW_MS, 6 * 3_600_000);
});

test('Android event-day registration is accepted with a per-install proof and stores only its hash', () => {
  const key = 'a'.repeat(64);
  const parsed = parseEventRegistration(wire({ token: '', androidToken: 'F'.repeat(120), androidDeviceKey: key }), NOW);
  assert.ok(parsed);
  assert.equal(parsed.token, '');
  assert.equal(parsed.androidDeviceHash, createHash('sha256').update(key).digest('hex'));
  assert.equal(parseEventRegistration(wire({ token: '', androidToken: 'bad', androidDeviceKey: key }), NOW), null);
});

test('the card id is its own: a practice card with the same activity id does not collide', async () => {
  const { cardId } = await import('./liveCard.ts');
  assert.notEqual(eventCardId(ACTIVITY), cardId(ACTIVITY));
});

// ---------------------------------------------------------------------------------------------------------------------
// The rule that decides what the card says (mirrors statusAt in src/shared/tools/live.ts)
// ---------------------------------------------------------------------------------------------------------------------

test('evaluate agrees with the page\'s own statusAt at every minute of a sheet, delays included', () => {
  const base = applyDelay(buildSchedule(template, new Date(T0)), new Date(T0 + 12 * MIN), 10);
  const steps = base.map((s): [number, number] => [s.start.getTime(), s.end.getTime()]);
  for (let m = -130; m <= 130; m++) {
    const now = T0 + m * MIN + 17_000;
    const page = statusAt(base, new Date(now));
    const ev = evaluate(steps, now);
    assert.equal(ev.phase, page.phase, `phase at ${m}`);
    if (page.phase === 'running') assert.equal(ev.index, page.current!.index, `current at ${m}`);
    if (page.phase === 'before' || page.phase === 'between') assert.equal(ev.index, page.next!.index, `next at ${m}`);
    if (page.phase !== 'done') assert.equal(Math.round((ev.targetMs! - now) / 1000), page.phase === 'running' ? page.secondsLeftInCurrent : page.secondsToNext, `seconds at ${m}`);
  }
});

test('a gap between two steps is «between», and the countdown aims at the next start', () => {
  const steps = sheet();
  steps[5] = [steps[5]![0] + 6 * MIN, steps[5]![1] + 6 * MIN];
  const inGap = steps[4]![1] + 2 * MIN;
  const ev = evaluate(steps, inGap);
  assert.equal(ev.phase, 'between');
  assert.equal(ev.index, 5);
  assert.equal(ev.targetMs, steps[5]![0]);
  assert.equal(ev.nextAtMs, steps[5]![0]);
});

test('the first wake-up is the next change, never in the past', () => {
  const steps = sheet();
  assert.equal(firstWakeAt(steps, NOW), steps[0]![0]);
  assert.equal(firstWakeAt(steps, steps[0]![0] + MIN), steps[0]![1]);
  assert.equal(firstWakeAt(steps, T0 + 10_000 * MIN), T0 + 10_000 * MIN + 1000);
});

// ---------------------------------------------------------------------------------------------------------------------
// What is pushed: quiet except for one moment
// ---------------------------------------------------------------------------------------------------------------------

const row = (over: Partial<EventRow> = {}): EventRow => ({
  id: eventCardId(ACTIVITY), token: TOKEN, templateId: template.id, steps: sheet(), delayMin: 0, emergency: false, arabic: true, others: 0, alertOk: true,
  nextAt: NOW, alerted: false, createdAt: NOW, usedAt: NOW, attempts: 0, claimUntil: 0, ...over,
});

test('a boundary is a silent update at priority 5, and says «old» if it arrives late', () => {
  const a = planEventRow(row(), NOW + 5 * MIN);
  assert.equal(a.kind, 'update');
  assert.equal((a as { priority: number }).priority, 5);
  const aps = (a as { payload: { aps: Record<string, any> } }).payload.aps;
  assert.equal('alert' in aps, false);
  assert.equal(aps.event, 'update');
  assert.equal(aps['stale-date'], Math.floor((a.kind === 'update' ? a.ev.targetMs! : 0) / 1000) + EVENTDAY_STALE_GRACE_MS / 1000);
  assert.equal(JSON.stringify(a).includes('sound'), false);
});

test('the one decisive push: the event itself starts, priority 10 with a generic alert, once, and only if the app allowed it', () => {
  const at = T0 + 2_000;
  const alert = planEventRow(row(), at);
  assert.equal(alert.kind, 'alert');
  assert.equal((alert as { priority: number }).priority, 10);
  const aps = (alert as { payload: { aps: Record<string, any> } }).payload.aps;
  const ev0 = (alert as { ev: { index: number; count: number } }).ev;
  assert.deepEqual(aps.alert, { title: '🎬 بدأت الفعالية', body: `الخطوة ${ev0.index + 1} من ${ev0.count}`, sound: 'default' });
  assert.match(aps.alert.body, /^الخطوة \d+ من \d+$/);
  assert.equal(aps['content-state'].index, decisiveIndex(template));
  // the same moment again: no second sound
  assert.equal(planEventRow(row({ alerted: true }), at).kind, 'update');
  // quiet hours, a muted kind or no permission on the phone: the app said no
  assert.equal(planEventRow(row({ alertOk: false }), at).kind, 'update');
  // no other step ever makes a sound
  for (let m = -130; m < 130; m++) {
    const now = T0 + m * MIN + 1000;
    const kind = planEventRow(row(), now).kind;
    const decisive = evaluate(sheet(), now);
    if (kind === 'alert') assert.ok(decisive.phase === 'running' && decisive.index === decisiveIndex(template));
  }
  const english = (eventAlertPayload({ ...row(), arabic: false }, evaluate(sheet(), at), 1) as { aps: { alert: object } }).aps.alert;
  assert.deepEqual(english, { title: '🎬 The event has started', body: `Step ${ev0.index + 1} of ${ev0.count}`, sound: 'default' });
  // without usable numbers the old generic words stay as the fallback
  assert.deepEqual(alertWordsFor(true, { index: -1, count: 0 }), { title: ALERT_WORDS.ar.title, body: ALERT_WORDS.ar.body });
  assert.deepEqual(alertWordsFor(false, { index: 0, count: 0 }), { title: ALERT_WORDS.en.title, body: ALERT_WORDS.en.body });
});

test('a row not due waits; a finished sheet ends once, lingers ten minutes and carries its last state', () => {
  assert.equal(planEventRow(row({ nextAt: NOW + 5 * MIN }), NOW).kind, 'wait');
  const end = planEventRow(row(), T0 + 500 * MIN);
  assert.equal(end.kind, 'end');
  assert.equal((end as { priority: number }).priority, 5);
  const aps = (end as { payload: { aps: Record<string, any> } }).payload.aps;
  assert.equal(aps.event, 'end');
  assert.equal(aps['dismissal-date'], Math.floor((T0 + 500 * MIN) / 1000) + EVENTDAY_LINGER_MS / 1000);
  assert.equal(aps['content-state'].phase, 'done');
  assert.equal('target' in aps['content-state'], false, 'a finished card has no countdown');
  assert.equal('alert' in aps, false);
});

test('nothing about the person, the guests, the steps or the kind of emergency is in a push', () => {
  const steps = sheet();
  const everything = [0, 1, 2].flatMap((i) => [
    eventUpdatePayload(row({ emergency: true }), evaluate(steps, T0 + i * 20 * MIN), 1),
    eventAlertPayload(row({ emergency: true }), evaluate(steps, T0 + 1000), 1),
    eventEndPayload(row(), evaluate(steps, T0 + 600 * MIN), 1),
  ]);
  const keys = new Set<string>();
  const walk = (o: unknown) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); } };
  everything.forEach(walk);
  assert.deepEqual([...keys].sort(), ['alert', 'aps', 'arabic', 'body', 'content-state', 'count', 'delayMin', 'dismissal-date', 'emergency', 'event', 'index', 'others', 'phase', 'since', 'sound', 'stale-date', 'target', 'timestamp', 'title', 'until']);
  const text = JSON.stringify(everything);
  for (const word of ['medical', 'طبي', 'vip', 'guest', template.ar, template.en]) assert.equal(text.includes(word), false, word);
  assert.equal(eventContentState({ ...row(), emergency: true }, evaluate(steps, T0)).emergency, true);
});

// ---------------------------------------------------------------------------------------------------------------------
// The service
// ---------------------------------------------------------------------------------------------------------------------

function memory() {
  const rows = new Map<string, EventRow>();
  const store: EventDayStore = {
    async count() { return rows.size; },
    async upsert(r) { const old = rows.get(r.id); rows.set(r.id, { ...r, createdAt: old?.createdAt ?? r.createdAt, alerted: old?.alerted ?? false, attempts: 0, claimUntil: 0 }); },
    async removeIfToken(id, token) { const r = rows.get(id); if (r && r.token === token) { rows.delete(id); return true; } return false; },
    async removeIfDeviceHash(id, deviceHash) { const r = rows.get(id); if (r && r.androidDeviceHash === deviceHash) { rows.delete(id); return true; } return false; },
    async removeMany(ids) { ids.forEach((id) => rows.delete(id)); },
    async due(nextBefore, createdBefore, limit) {
      return [...rows.values()].filter((r) => (r.nextAt > 0 && r.nextAt <= nextBefore) || r.createdAt <= createdBefore).sort((a, b) => a.nextAt - b.nextAt).slice(0, limit);
    },
    async claim(id, now, until) { const r = rows.get(id); if (!r || r.claimUntil > now) return false; r.claimUntil = until; return true; },
    async advance(id, nextAt, alerted, revision) { const r = rows.get(id); if (r) { r.nextAt = nextAt; r.alerted = alerted; if (revision !== undefined) r.revision = revision; r.attempts = 0; r.claimUntil = 0; } },
    async release(id, attempts) { const r = rows.get(id); if (r) { r.claimUntil = 0; r.attempts = attempts; } },
    async earliestNextAt() { const all = [...rows.values()].map((r) => r.nextAt).filter((n) => n > 0); return all.length ? Math.min(...all) : null; },
    async purgeOlderThan(createdBefore) { for (const [id, r] of rows) if (r.createdAt <= createdBefore) rows.delete(id); },
  };
  return { rows, store };
}

const idle: LiveStore = {
  async count() { return 0; }, async upsert() {}, async removeIfToken() { return false; }, async removeMany() {}, async due() { return []; },
  async claim() { return true; }, async release() {}, async oldestUsedAt() { return null; }, async purgeOlderThan() {},
};

function harness(opts: { result?: () => ApnsResult; configured?: boolean; bookOk?: boolean; noEventDay?: boolean; fcm?: FcmSender } = {}) {
  const { rows, store } = memory();
  const sent: Array<{ token: string; payload: any; priority: number }> = [];
  const booked: number[] = [];
  let clock = NOW;
  const apns: ApnsSender = {
    configured: () => opts.configured !== false,
    async send(token, payload, priority) { sent.push({ token, payload, priority }); return opts.result ? opts.result() : { sent: true }; },
  };
  const service = createLiveService({
    store: idle, eventDay: opts.noEventDay ? undefined : store, apns, fcm: opts.fcm, now: () => clock, warn: () => {},
    booker: { configured: () => opts.configured !== false, async book(at) { booked.push(at); return opts.bookOk !== false; } },
  });
  return { rows, sent, booked, service, at: (ms: number) => { clock = ms; } };
}

test('an Android-only pin advances from the existing event wake chain through the injected FCM sender', async () => {
  const sent: LiveFcmData[] = [];
  const fcm: FcmSender = { configured: () => true, async send(_token, data) { sent.push(data); return { sent: true }; } };
  const h = harness({ configured: true, fcm });
  const registration = reg({ token: '', androidToken: 'F'.repeat(120), androidDeviceKey: 'a'.repeat(64) });
  assert.equal(await h.service.registerEventDay(registration), 'ok');
  h.at(sheet()[0]![0]);
  await h.service.wake();
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.liveKind, 'eventday');
  assert.equal(sent[0]?.liveAction, 'update');
  assert.equal(sent[0]?.liveRevision, '1');
});
const reg = (over: Record<string, unknown> = {}) => parseEventRegistration(wire(over), NOW)!;

test('a registration books the wake-up for the next boundary and stores the bounded sheet plus push binding', async () => {
  const h = harness();
  assert.equal(await h.service.registerEventDay(reg()), 'ok');
  assert.equal(h.rows.size, 1);
  const stored = [...h.rows.values()][0]!;
  assert.deepEqual(Object.keys(stored).sort(), ['alertOk', 'alerted', 'androidDeviceHash', 'androidToken', 'arabic', 'attempts', 'claimUntil', 'createdAt', 'delayMin', 'emergency', 'id', 'nextAt', 'others', 'revision', 'steps', 'templateId', 'token', 'usedAt']);
  assert.equal(stored.androidToken, null);
  assert.equal(stored.androidDeviceHash, null);
  assert.equal(stored.revision, 0);
  assert.equal(stored.nextAt, sheet()[0]![0]);
  assert.deepEqual(h.booked, [sheet()[0]![0]]);
  assert.equal(stored.id, eventCardId(ACTIVITY));
  assert.notEqual(stored.id, ACTIVITY);
});

test('without pushes, wake-ups or the store, nothing is kept', async () => {
  assert.equal(await harness({ configured: false }).service.registerEventDay(reg()), 'idle');
  const h = harness({ noEventDay: true });
  assert.equal(await h.service.registerEventDay(reg()), 'idle');
  assert.equal(h.rows.size, 0);
});

test('an Android token is not reported active while its FCM feature flag is off', async () => {
  const h = harness({ configured: true });
  assert.equal(await h.service.registerEventDay(reg({ token: '', androidToken: 'F'.repeat(120), androidDeviceKey: 'a'.repeat(64) })), 'idle');
  assert.equal(h.rows.size, 0);
});

test('a registration still succeeds when the booking fails', async () => {
  const h = harness({ bookOk: false });
  assert.equal(await h.service.registerEventDay(reg()), 'ok');
});

test('a new reading (a delay) moves the next wake-up but keeps createdAt and the one-sound memory', async () => {
  const h = harness();
  await h.service.registerEventDay(reg());
  const first = [...h.rows.values()][0]!;
  first.alerted = true;
  h.at(NOW + 10 * MIN);
  await h.service.registerEventDay(reg({ delayMin: '10', schedule: scheduleText(sheet(10)) }));
  const r = [...h.rows.values()][0]!;
  assert.equal(h.rows.size, 1);
  assert.equal(r.createdAt, NOW);
  assert.equal(r.alerted, true);
  assert.equal(r.delayMin, 10);
  assert.equal(r.nextAt, sheet(10)[0]![0]);
});

test('the chain: each wake-up pushes the due boundary, advances the row and books the next boundary', async () => {
  const h = harness();
  await h.service.registerEventDay(reg());
  const steps = sheet();
  h.booked.length = 0;
  h.at(steps[0]![0] + 2_000);
  const r1 = await h.service.wake();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0]!.priority, 5);
  assert.equal(h.sent[0]!.payload.aps['content-state'].phase, 'running');
  assert.equal(h.sent[0]!.payload.aps['content-state'].index, 0);
  assert.equal([...h.rows.values()][0]!.nextAt, steps[0]![1]);
  assert.equal(r1.next, steps[0]![1]);
  assert.deepEqual(h.booked, [steps[0]![1]]);
  // a second wake-up before the next boundary pushes nothing (the booking is the same task name, so it is idempotent)
  h.at(steps[0]![0] + 60_000);
  await h.service.wake();
  assert.equal(h.sent.length, 1, 'no duplicate push');
});

test('the event itself is the only push with a sound, and it is made once', async () => {
  const h = harness();
  await h.service.registerEventDay(reg());
  const steps = sheet();
  for (let i = 0; i < steps.length; i++) {
    h.at(steps[i]![0] + 1_000);
    await h.service.wake();
  }
  const loud = h.sent.filter((s) => s.priority === 10);
  assert.equal(loud.length, 1);
  assert.equal(loud[0]!.payload.aps['content-state'].index, 4);
  assert.equal(h.sent.filter((s) => 'alert' in s.payload.aps).length, 1);
  assert.equal([...h.rows.values()][0]!.alerted, true);
});

test('the last wake-up ends the card, lingering, and the row leaves the table', async () => {
  const h = harness();
  await h.service.registerEventDay(reg());
  const last = Math.max(...sheet().map(([, e]) => e));
  h.at(last + 1_000);
  const result = await h.service.wake();
  assert.equal(h.sent.at(-1)!.payload.aps.event, 'end');
  assert.equal(h.rows.size, 0);
  assert.equal(result.next, null, 'nothing left to wake for');
});

test('a dead token is dropped; a failed send is retried a few times, books a quick fallback, then drops; unconfigured keeps the card', async () => {
  let result: ApnsResult = { sent: false, dead: true, reason: 'BadDeviceToken' };
  const h = harness({ result: () => result });
  await h.service.registerEventDay(reg());
  h.at(sheet()[0]![0] + 1000);
  await h.service.wake();
  assert.equal(h.rows.size, 0, 'a dead token leaves the table');

  result = { sent: false, reason: 'HTTP_500' };
  h.at(NOW);
  await h.service.registerEventDay(reg());
  h.booked.length = 0;
  h.at(sheet()[0]![0] + 1000);
  await h.service.wake();
  assert.equal(h.rows.size, 1);
  assert.ok(h.booked.every((at) => at >= sheet()[0]![0] + 1000 + 29_000), 'a failed push is retried after a real back-off, never at once');
  assert.ok(h.booked.some((at) => at <= sheet()[0]![0] + 1000 + 31_000), 'and still soon');
  for (let i = 1; i < EVENTDAY_MAX_ATTEMPTS; i++) { h.at(sheet()[0]![0] + 1000 + i * 31_000); await h.service.wake(); }
  assert.equal(h.rows.size, 0, 'dropped after the last attempt (the system ends the card anyway)');

  const u = harness({ result: () => ({ sent: false, reason: 'APNS_NOT_CONFIGURED' }) });
  await u.service.registerEventDay(reg());
  u.at(sheet()[0]![0] + 1000);
  await u.service.wake();
  assert.equal(u.rows.size, 1);
});

test('a card older than nine hours is forgotten, and unregister is idempotent and token-checked', async () => {
  const h = harness();
  await h.service.registerEventDay(reg());
  await h.service.unregisterEventDay(ACTIVITY, 'f'.repeat(32));
  assert.equal(h.rows.size, 1, 'a wrong token removes nothing');
  h.at(NOW + EVENTDAY_MAX_AGE_MS + MIN);
  await h.service.wake();
  assert.equal(h.rows.size, 0);
  await h.service.registerEventDay(reg());
  await h.service.unregisterEventDay(ACTIVITY, TOKEN);
  assert.equal(h.rows.size, 0);
  await h.service.unregisterEventDay(ACTIVITY, TOKEN);
});

test('a wake-up that has no event-day work books nothing extra; the practice cleanup is unchanged', async () => {
  const h = harness();
  const result = await h.service.wake();
  assert.equal(result.next, null);
  assert.equal(h.booked.length, 0);
  assert.ok(fallbackWakeAt(NOW) > NOW);
});

// ---------------------------------------------------------------------------------------------------------------------
// The routes and the schema
// ---------------------------------------------------------------------------------------------------------------------

test('the event-day routes answer as documented (real express app, fake service)', async () => {
  const express = (await import('express')).default;
  const { registerLiveActivityRoutes } = await import('./routes.ts');
  const calls: string[] = [];
  let frozen = false;
  const service = {
    register: async () => 'ok' as const, unregister: async () => {}, wake: async () => ({ ended: 0, dropped: 0, failed: 0, next: null }),
    registerEventDay: async (r: { steps: unknown[] }) => { calls.push(`register:${r.steps.length}`); return 'ok' as const; },
    unregisterEventDay: async () => { calls.push('unregister'); },
    unregisterAndroidEventDay: async () => { calls.push('android-unregister'); },
  };
  const app = express();
  registerLiveActivityRoutes(app, { isFrozen: () => frozen, service, env: {} as NodeJS.ProcessEnv });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const post = (p: string, payload: unknown) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  const fresh = Date.now() + 30 * MIN;
  const live = buildSchedule(template, new Date(fresh)).map((s): [number, number] => [s.start.getTime(), s.end.getTime()]);
  try {
    const ok = await post('/api/live-activity/eventday/register', wire({ schedule: scheduleText(live) }));
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal((await post('/api/live-activity/eventday/register', { token: 'x' })).status, 400);
    assert.equal((await post('/api/live-activity/eventday/unregister', { activityId: ACTIVITY, token: TOKEN })).status, 200);
    assert.equal((await post('/api/live-activity/eventday/android-unregister', { activityId: ACTIVITY, androidDeviceKey: 'a'.repeat(64) })).status, 200);
    assert.equal((await post('/api/live-activity/eventday/android-unregister', { activityId: ACTIVITY, androidDeviceKey: 'bad' })).status, 400);
    assert.equal((await post('/api/live-activity/eventday/unregister', { activityId: ACTIVITY })).status, 400);
    frozen = true;
    const during = await post('/api/live-activity/eventday/register', wire({ schedule: scheduleText(live) }));
    assert.equal(during.status, 503);
    assert.equal(during.headers.get('retry-after'), '60');
    assert.deepEqual(calls, ['register:9', 'unregister', 'android-unregister']);
  } finally {
    server.close();
  }
});

test('the routes are behind the same limiters, and the migration creates exactly the table the store reads', () => {
  const routes = fs.readFileSync('src/server/live/routes.ts', 'utf8');
  assert.match(routes, /app\.post\('\/api\/live-activity\/eventday\/register', registerLimiter, json,/);
  assert.match(routes, /app\.post\('\/api\/live-activity\/eventday\/unregister', unregisterLimiter, json,/);
  const sql = fs.readFileSync('drizzle/0003_live_activity_eventday.sql', 'utf8');
  for (const column of ['id', 'token', 'template_id', 'schedule', 'delay_min', 'emergency', 'arabic', 'others', 'alert_ok', 'alerted', 'next_at', 'created_at', 'used_at', 'attempts', 'claim_until']) {
    assert.match(sql, new RegExp(`"${column}" `), column);
  }
  assert.equal(/title|name|email|guest/i.test(sql), false, 'the table has no column that could hold a person or a title');
  assert.ok(templateById(template.id));
});

test('a late decisive push is a silent update, not «the event starts now»', () => {
  const late = planEventRow(row(), T0 + 9 * MIN);
  assert.equal(late.kind, 'update');
  assert.equal(planEventRow(row(), T0 + 100_000).kind, 'alert');
  assert.equal(EVENTDAY_STALE_GRACE_MS, 30_000);
});

test('an event-day store failure does not break the practice chain', async () => {
  const warned: string[] = [];
  const broken: EventDayStore = { ...memory().store, async due() { throw new Error('relation does not exist'); } };
  const booked: number[] = [];
  const service = createLiveService({
    store: idle, eventDay: broken, apns: { configured: () => true, async send() { return { sent: true }; } }, now: () => NOW,
    warn: (m: string) => warned.push(m), booker: { configured: () => true, async book(at) { booked.push(at); return true; } },
  });
  const result = await service.wake();
  assert.ok(result.next !== null);
  assert.ok(warned.some((m) => m.includes('event-day wake failed')));
  assert.ok(booked.length >= 1);
});

test('rows claimed elsewhere or without a key wait for a back-off, not one second', async () => {
  const h = harness({ result: () => ({ sent: false, reason: 'APNS_NOT_CONFIGURED' }) });
  await h.service.registerEventDay(reg());
  h.booked.length = 0;
  h.at(sheet()[0]![0] + 1000);
  const r = await h.service.wake();
  assert.ok(r.next! >= sheet()[0]![0] + 1000 + 299_000);
});
