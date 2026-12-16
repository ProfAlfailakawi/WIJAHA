import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, test } from 'node:test';
import { applyDelay, buildSchedule, TEMPLATES } from '../shared/tools/live.ts';
import { scheduleText as serverText } from '../server/live/eventDay.ts';
import { canPin, endEventDay, loadPinned, momentAvailable, pickSaved, PIN_MAX_AGE_MS, PIN_WINDOW_MS, pinnedExpired, planPin, planUnpin, runIdFor, savePinned, scheduleText, stepsFromRecord, syncEventDay, type MomentStep, type PinnedRecord } from './liveMoment.ts';

const T0 = new Date('2026-12-20T18:00:00Z');
const template = TEMPLATES[0]!;
const steps: MomentStep[] = buildSchedule(template, T0).map((s) => ({ start: s.start, end: s.end, title: s.en }));
const g = globalThis as unknown as { window?: unknown };
afterEach(() => { delete g.window; });

test('outside the iPhone app every call is a quiet no-op', () => {
  assert.equal(momentAvailable(), false);
  assert.equal(syncEventDay({ runId: 'ev-x-1', templateId: template.id, steps, delayMin: 0, emergency: false, eventAt: T0, arabic: true }), false);
  assert.equal(endEventDay('ev-x-1'), false);
  g.window = { webkit: { messageHandlers: { nativeMoment: { postMessage: () => { throw new Error('boom'); } } } } };
  assert.equal(endEventDay('ev-x-1'), false, 'a failing bridge never throws into the page');
});

test('inside the app one message carries times, names, a delay and a yes/no, and nothing else', () => {
  const sent: unknown[] = [];
  g.window = { webkit: { messageHandlers: { nativeMoment: { postMessage: (b: unknown) => sent.push(b) } } } };
  const now = new Date(T0.getTime() - 3 * 3_600_000);
  const real = Date.now;
  Date.now = () => now.getTime();
  try {
    assert.equal(syncEventDay({ runId: 'ev-a-1', templateId: template.id, steps, delayMin: 10, emergency: true, eventAt: T0, arabic: false }), true);
  } finally { Date.now = real; }
  const body = sent[0] as Record<string, unknown>;
  assert.deepEqual(Object.keys(body).sort(), ['arabic', 'delayMin', 'emergency', 'eventAt', 'kind', 'op', 'runId', 'schedule', 'templateId', 'titles']);
  assert.equal(body.schedule, serverText(steps.map((s): [number, number] => [s.start.getTime(), s.end.getTime()])), 'page and server write the same sheet');
  assert.equal((body.titles as string[]).length, template.steps.length);
  assert.equal(body.emergency, true);
});

test('a card is offered only from six hours before the first step until the sheet is over', () => {
  const first = steps[0]!.start.getTime();
  assert.equal(canPin(steps, new Date(first - PIN_WINDOW_MS - 1000)), false);
  assert.equal(canPin(steps, new Date(first - PIN_WINDOW_MS + 1000)), true);
  assert.equal(canPin(steps, new Date(steps.at(-1)!.end.getTime() + 1000)), false);
  assert.equal(canPin([], T0), false);
  assert.match(runIdFor(template.id, '2026-12-20T21:00'), /^[A-Za-z0-9_-]{4,64}$/);
  assert.equal(scheduleText(steps).split(',').length, steps.length);
});

test('the page has one pin control, shown only when the bridge exists', () => {
  const page = fs.readFileSync('src/pages/tools/LivePage.tsx', 'utf8');
  assert.equal(page.match(/data-testid="live-pin"/g)?.length, 1);
  assert.match(page, /\(canKeep || pinned\) && momentAvailable\(\)/);
});

test('the planner: unmount never ends; a run change ends the old run first; unpin ends; no sync until the sheet matches the run', () => {
  const base = { pinned: true, sentRun: null as string | null, runId: 'ev-a-1', stepsRun: 'ev-a-1', bridge: true };
  assert.deepEqual(planPin(base), [{ type: 'sync', runId: 'ev-a-1' }]);
  assert.deepEqual(planPin({ ...base, sentRun: 'ev-a-1' }), [{ type: 'sync', runId: 'ev-a-1' }], 'same run again is a harmless re-sync');
  assert.deepEqual(planPin({ ...base, sentRun: 'ev-a-0' }), [{ type: 'end', runId: 'ev-a-0' }, { type: 'sync', runId: 'ev-a-1' }]);
  assert.deepEqual(planPin({ ...base, stepsRun: 'ev-a-0', sentRun: 'ev-a-0' }), [], 'the sheet still belongs to the old run');
  assert.deepEqual(planPin({ ...base, pinned: false, sentRun: 'ev-a-1' }), [], 'not pinned: nothing is posted (no end on unmount either)');
  assert.deepEqual(planPin({ ...base, bridge: false }), []);
  assert.deepEqual(planPin({ ...base, sentRun: 'ev-a-1', skipSync: true }), [], 'back on the page: the app already has this sheet');
  assert.deepEqual(planPin({ ...base, sentRun: 'ev-a-0', skipSync: true }), [{ type: 'end', runId: 'ev-a-0' }, { type: 'sync', runId: 'ev-a-1' }]);
  assert.deepEqual(planUnpin('ev-a-1'), [{ type: 'end', runId: 'ev-a-1' }]);
  assert.deepEqual(planUnpin(null), []);
});

const ms = (list: Array<{ start: Date; end: Date }>): MomentStep[] => list.map((x) => ({ start: x.start, end: x.end, title: '' }));
const rec = (over: Partial<PinnedRecord> = {}): PinnedRecord => ({
  runId: 'ev-a-1', templateId: template.id, startStr: '2026-12-20T21:00', delayTotal: 10, emergency: true,
  steps: steps.map((s): [number, number] => [s.start.getTime(), s.end.getTime()]), pinnedAt: T0.getTime() - 3_600_000, ...over,
});
const memStorage = () => {
  const mem = new Map<string, string>();
  g.window = { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) } };
  return mem;
};

test('the pinned run is remembered across a route change, safely', () => {
  const mem = memStorage();
  const now = T0.getTime() - 3_600_000;
  assert.equal(loadPinned(now), null);
  savePinned(rec());
  assert.deepEqual(loadPinned(now), rec());
  mem.set('wj.live.pinned', '{"runId":5}');
  assert.equal(loadPinned(now), null, 'junk is ignored');
  savePinned(null);
  assert.equal(mem.size, 0);
  g.window = { get localStorage(): never { throw new Error('private mode'); } };
  assert.doesNotThrow(() => savePinned(rec()));
  assert.equal(loadPinned(now), null);
});

test('remount then sync posts exactly the sheet the page had before leaving, a mid-run delay included', () => {
  // The event step (index 4) is running when +10 is applied: only the end of the running step and later steps move.
  const before = applyDelay(buildSchedule(template, T0), new Date(T0.getTime() + 5 * 60_000), 10);
  const r = rec({ steps: before.map((s): [number, number] => [s.start.getTime(), s.end.getTime()]) });
  const back = stepsFromRecord(template.steps, r)!;
  assert.equal(scheduleText(ms(back)), scheduleText(ms(before)));
  // another delay after coming back moves the same steps the page would have moved without leaving
  const later = new Date(T0.getTime() + 8 * 60_000);
  assert.equal(scheduleText(ms(applyDelay(back, later, 5))), scheduleText(ms(applyDelay(before, later, 5))));
  assert.equal(back[4]!.start.getTime(), T0.getTime(), 'the event itself keeps its true start');
  assert.equal(stepsFromRecord(template.steps.slice(1), r), null, 'a changed template is not restored');
});

test('an expired or too old record is dropped and its run is ended in the app', () => {
  const mem = memStorage();
  const posts: unknown[] = [];
  (g.window as Record<string, unknown>).webkit = { messageHandlers: { nativeMoment: { postMessage: (b: unknown) => posts.push(b) } } };
  const last = Math.max(...rec().steps.map((p) => p[1]));
  savePinned(rec());
  assert.ok(loadPinned(last - 60_000), 'still running: kept');
  assert.equal(loadPinned(last + 1000), null, 'sheet over');
  assert.deepEqual(posts, [{ kind: 'eventday', op: 'end', runId: 'ev-a-1' }]);
  assert.equal(mem.size, 0);
  savePinned(rec({ pinnedAt: T0.getTime() - PIN_MAX_AGE_MS - 1 }));
  assert.equal(loadPinned(T0.getTime()), null, 'older than a card can live');
  assert.equal(posts.length, 2);
  assert.equal(pinnedExpired(rec(), T0.getTime()), false);
});

test('a link to the SAME pinned event restores the pin; another event does not', () => {
  const r = rec();
  assert.equal(pickSaved(r, null, null), r);
  assert.equal(pickSaved(r, template.id, '2026-12-20T21:00'), r);
  assert.equal(pickSaved(r, template.id, '2026-12-20T22:00'), null);
  assert.equal(pickSaved(r, 'conference', '2026-12-20T21:00'), null);
  assert.equal(pickSaved(null, null, null), null);
});

test('the page does not end the card when it unmounts, and restores the pin when it comes back (source check)', () => {
  const page = fs.readFileSync('src/pages/tools/LivePage.tsx', 'utf8');
  assert.equal(/useEffect\(\(\) => \(\) =>/.test(page), false, 'no unmount cleanup that could end the card');
  assert.match(page, /planPin\(\{ pinned, sentRun: sentRun\.current, runId, stepsRun/);
  assert.match(page, /useState\(\(\) => saved\.current\?\.runId === runIdFor\(templateId, startStr\)\)/);
  assert.match(page, /stepsFromRecord\(template\.steps, rec\)/);
  assert.equal(/restoreDelay/.test(page), false, 'no delay-shift rebuild');
});

import { pauseSpeech, remainingAt, resumeSpeech, speechSlots, startSpeech, validSpeech } from '../shared/tools/speechTimer.ts';

test('only catalogue remarks can start a timer', () => {
  assert.deepEqual(speechSlots('conference').map((s) => s.index), [4, 5]);
  assert.equal(startSpeech('run-1', 'conference', 3, 1000), null);
  assert.equal(startSpeech('bad id', 'conference', 5, 1000), null);
  assert.equal(startSpeech('run-1', 'unknown', 5, 1000), null);
});
test('pause freezes remaining time and resume sets a new deadline', () => {
  const t = startSpeech('run-1', 'conference', 5, 1000)!;
  assert.equal(t.duration, 1200);
  const paused = pauseSpeech(t, 61000);
  assert.equal(remainingAt(paused, 999999), 1140);
  const resumed = resumeSpeech(paused, 999999);
  assert.equal(remainingAt(resumed, 1000999), 1139);
  assert.equal(remainingAt(resumed, 9999999), 0);
  assert.ok(validSpeech(resumed));
  assert.equal(validSpeech({ ...resumed, duration: 999 }), false);
});
