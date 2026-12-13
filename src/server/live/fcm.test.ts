import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventDayFcmData, createFcmSender } from './fcm.ts';
import type { EventAction, EventRow } from './eventDay.ts';

const row = {
  id: '1'.repeat(64), token: '', androidToken: 'F'.repeat(120), androidDeviceHash: 'a'.repeat(64), revision: 0,
  templateId: 'private-template-name', steps: [[1000, 2000]], delayMin: 0, emergency: false, arabic: true, others: 0, alertOk: false,
  nextAt: 1000, alerted: false, createdAt: 1, usedAt: 1, attempts: 0, claimUntil: 0,
  guestName: 'sensitive', venue: 'private location', freeText: 'do not send',
} as unknown as EventRow;
const action = { kind: 'update', priority: 5, payload: {} as any, ev: { phase: 'running', index: 0, count: 1, targetMs: 2000, sinceMs: 1000, untilMs: 2000, nextAtMs: 2000 } } as Exclude<EventAction, { kind: 'wait' }>;

test('FCM contains only fixed event-day state and a device-key hash', () => {
  const data = eventDayFcmData(row, action, 1, 90_000);
  assert.ok(data);
  assert.deepEqual(Object.keys(data).sort(), ['liveAction', 'liveArabic', 'liveAt', 'liveCount', 'liveDelay', 'liveDeviceKeyHash', 'liveEmergency', 'liveExpiresAt', 'liveIndex', 'liveKey', 'liveKind', 'liveOthers', 'livePhase', 'liveRevision', 'liveStaleAt', 'liveTargetAt', 'liveVersion'].sort());
  assert.equal(data.liveStaleAt, '32000');
  const encoded = JSON.stringify(data);
  for (const forbidden of ['private-template-name', 'sensitive', 'private location', 'do not send']) assert.equal(encoded.includes(forbidden), false);
  assert.equal(eventDayFcmData({ ...row, androidDeviceHash: null }, action, 1, 90_000), null);
});

test('FCM is off by default and tests never send to Firebase', async () => {
  let calls = 0;
  const sender = createFcmSender({ projectId: () => 'fake-project', fetcher: (async () => { calls++; throw new Error('network must not be called'); }) as typeof fetch });
  assert.equal(sender.configured(), false);
  assert.deepEqual(await sender.send(row.androidToken!, { liveVersion: '1' }), { sent: false, reason: 'FCM_DISABLED' });
  assert.equal(calls, 0);
});

test('enabled sender uses an injected fake endpoint and never embeds credentials in payload', async () => {
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  const sender = createFcmSender({ enabled: () => true, projectId: () => 'fake-project', token: async () => 'fake-oauth', fetcher: (async (url: RequestInfo | URL, init?: RequestInit) => {
    requestUrl = String(url); requestInit = init;
    return new Response('{}', { status: 200 });
  }) as typeof fetch });
  const data = eventDayFcmData(row, action, 2, 90_000)!;
  assert.deepEqual(await sender.send(row.androidToken!, data), { sent: true });
  assert.equal(requestUrl, 'https://fcm.googleapis.com/v1/projects/fake-project/messages:send');
  assert.equal((requestInit?.headers as Record<string, string>).authorization, 'Bearer fake-oauth');
  assert.equal((requestInit?.body as string).includes('fake-oauth'), false);
});
