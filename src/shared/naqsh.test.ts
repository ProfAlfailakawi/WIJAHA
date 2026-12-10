import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNaqsh, eventSeed } from './naqsh.ts';
import { toneFor } from './design/country-tone.ts';

test('naqsh is deterministic and mirrored', () => {
  const a = buildNaqsh('x|y', { rows: 10 });
  const b = buildNaqsh('x|y', { rows: 10 });
  assert.deepEqual(a, b);
  for (const row of a.cells) for (let c = 0; c < a.cols; c++) assert.equal(row[c], row[a.cols - 1 - c]);
});
test('different events weave different cloth', () => {
  const seeds = ['a', 'b', 'c', 'd', 'e', 'f'].map((s) => JSON.stringify(buildNaqsh(eventSeed({ id: s, guests: 4 })).cells));
  assert.ok(new Set(seeds).size >= 5);
});
test('country tone falls back to neutral gold', () => {
  assert.equal(toneFor('ZZ').iso, '');
  assert.equal(toneFor('eg').iso, 'EG');
});
