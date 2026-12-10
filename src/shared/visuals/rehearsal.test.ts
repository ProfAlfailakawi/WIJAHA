import assert from 'node:assert/strict';
import { test } from 'node:test';
import { along, isSensitive, phaseAt, sceneAt, sensitiveTicks, stepIndexAt } from './rehearsal.ts';

test('phaseAt walks through the five phases', () => {
  assert.equal(phaseAt(0).id, 'cars');
  assert.equal(phaseAt(0.5).id, 'enter');
  assert.equal(phaseAt(1).id, 'farewell');
});

test('along interpolates on a polyline', () => {
  const p = along([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 0.75);
  assert.deepEqual(p, { x: 10, y: 5 });
});

test('scene: cars parked, guests hidden at start; everyone placed at the end', () => {
  const s0 = sceneAt(0);
  assert.equal(s0.guests.every((g) => !g.visible), true);
  const s1 = sceneAt(0.2);
  assert.equal(Math.round(s1.cars[0]), 100);
  const end = sceneAt(1);
  assert.ok(Math.abs(end.host.x - 118) < 1);
});

test('step lookup and sensitive ticks', () => {
  const steps = [{ at: -10, mins: 10 }, { at: 0, mins: 10 }, { at: 10, mins: 10 }];
  assert.equal(stepIndexAt(steps, 0), 0);
  assert.equal(stepIndexAt(steps, 1), 2);
  assert.equal(isSensitive('وصول الضيف الرئيسي'), true);
  assert.equal(isSensitive('Coffee'), false);
  const t = sensitiveTicks([{ at: 0, mins: 10, title: 'x', sensitive: true }, { at: 10, mins: 10, title: 'y', sensitive: false }]);
  assert.deepEqual(t, [0]);
});
