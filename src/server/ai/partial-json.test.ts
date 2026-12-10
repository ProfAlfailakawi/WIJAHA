import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractPartialAnswerPure } from './partial-json.ts';

test('returns only finished summary strings and closed block objects', () => {
  const full = '{"title":"t","summary":["أ \\"ب\\"","ج"],"blocks":[{"type":"answer","items":[{"x":"}"}]},{"type":"checklist","ite';
  const r = extractPartialAnswerPure(full);
  assert.deepEqual(r.summary, ['أ "ب"', 'ج']);
  assert.equal(r.blocks.length, 1);
  assert.equal((r.blocks[0] as { type: string }).type, 'answer');
});

test('an unfinished summary string is not returned', () => {
  assert.deepEqual(extractPartialAnswerPure('{"summary":["تم","نص لم يكت').summary, ['تم']);
  assert.deepEqual(extractPartialAnswerPure('{"title":"x"').blocks, []);
});

test('a complete answer gives every item', () => {
  const r = extractPartialAnswerPure(JSON.stringify({ summary: ['a'], blocks: [{ type: 'a' }, { type: 'b' }] }));
  assert.equal(r.blocks.length, 2);
});
