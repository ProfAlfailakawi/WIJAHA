import test from 'node:test';
import assert from 'node:assert/strict';
import { isoFromLabel, sampleEvent, addressFor, tentUrl } from './kit-data.ts';
import { naqshSvgString, naqshFrameSvg, PAPER_PALETTE } from './naqsh-svg.ts';

test('isoFromLabel resolves Arabic and English labels', () => {
  assert.equal(isoFromLabel('السعودية'), 'SA');
  assert.equal(isoFromLabel('Egypt'), 'EG');
  assert.equal(isoFromLabel('وفد مصر'), 'EG');
  assert.equal(isoFromLabel('كوكب آخر'), null);
  assert.equal(isoFromLabel(''), null);
});
test('sample event is complete and ranked', () => {
  const e = sampleEvent(true);
  assert.ok(e.guests.length >= 4 && e.programme.length >= 4 && e.menu.length >= 3);
  assert.deepEqual(e.guests.map((g) => g.rank), [1, 2, 3, 4, 5]);
});
test('address form is calm and non-empty', () => {
  assert.ok(addressFor('معالي الوزير', true).form.includes('معالي'));
  assert.ok(addressFor('', false).etiquette.length > 10);
});
test('tent url carries name, title, event', () => {
  const u = tentUrl({ name: 'أحمد', title: 'سفير' }, 'مأدبة', 'KW');
  assert.ok(u.startsWith('/tent?') && u.includes('c=KW'));
});
test('naqsh svg uses literal colours only and is deterministic', () => {
  const a = naqshSvgString('seed', { cols: 21, rows: 6 }), b = naqshSvgString('seed', { cols: 21, rows: 6 });
  assert.equal(a.replace(/wjfoil\d+/g, 'X'), b.replace(/wjfoil\d+/g, 'X'));
  assert.ok(!a.includes('var('));
  assert.ok(!naqshFrameSvg('x', 148, 210, { iso: 'EG' }).includes('var('));
  assert.ok(PAPER_PALETTE('EG').b.startsWith('#'));
});
test('progress weaves fewer rects', () => {
  const full = naqshSvgString('p', { cols: 13, rows: 8, progress: 1 }).length;
  const half = naqshSvgString('p', { cols: 13, rows: 8, progress: 0.4 }).length;
  assert.ok(half < full);
});
