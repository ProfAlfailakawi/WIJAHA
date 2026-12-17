import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_EVENT, readiness } from '../shared/tools/event.ts';
import { eventGlanceMessage } from './eventGlance.ts';

const ev = { ...EMPTY_EVENT, name: 'حفل السفير فلان', templateId: 'dinner', start: '2027-02-10T19:30', venue: 'قصر الضيافة', hostName: 'سالم', hostTitle: 'الدكتور', rsvp: '99999999' };

test('the widget message never carries typed text', () => {
  const m = eventGlanceMessage(ev, readiness(ev, { guests: 0, clashes: [] }), true);
  const wire = JSON.stringify(m);
  for (const secret of [ev.name, ev.venue, ev.hostName, ev.hostTitle, ev.rsvp]) assert.ok(!wire.includes(secret), secret);
  assert.deepEqual(Object.keys(m).sort(), ['arabic', 'kind', 'missing', 'op', 'schedule', 'start', 'templateId', 'titles']);
  assert.deepEqual(m.missing, ['dress', 'guests']);
  assert.equal((m.titles as string[]).length, (m.schedule as string).split(',').length);
});

test('no date clears the template, an unknown template falls back to a known one', () => {
  assert.deepEqual(eventGlanceMessage({ ...ev, start: '' }, [], true), { kind: 'eventfile', op: 'clear', templateId: 'dinner' });
  assert.equal(eventGlanceMessage({ ...ev, templateId: 'x' }, [], false).templateId, 'official-reception');
});
