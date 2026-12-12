import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afterEach, test } from 'node:test';
import { buildSchedule, TEMPLATES } from '../shared/tools/live.ts';
import { scheduleText as serverText } from '../server/live/eventDay.ts';
import { canPin, endEventDay, momentAvailable, PIN_WINDOW_MS, runIdFor, scheduleText, syncEventDay, type MomentStep } from './liveMoment.ts';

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
  assert.match(page, /\{canKeep && \(/);
});

test('the page ends the old run before syncing a new one and never mixes runs (source check)', () => {
  const page = fs.readFileSync('src/pages/tools/LivePage.tsx', 'utf8');
  assert.match(page, /stepsRun !== runId\) return;/);
  assert.match(page, /sentRun\.current !== runId\) endEventDay\(sentRun\.current\);\n\s+sentRun\.current = runId;/);
  assert.match(page, /\(\) => \{ if \(sentRun\.current\) endEventDay\(sentRun\.current\); \}, \[\]/);
});
