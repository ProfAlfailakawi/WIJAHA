import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayOfYear, tipOfDay, TODAY_TIPS } from './today.ts';

test('the tip holds for the whole local day', () => {
  assert.deepEqual(tipOfDay(new Date(2026, 11, 9, 0, 1)), tipOfDay(new Date(2026, 11, 9, 23, 59)));
});
test('the next day brings the next tip', () => {
  const i = TODAY_TIPS.indexOf(tipOfDay(new Date(2026, 11, 9)));
  assert.equal(TODAY_TIPS.indexOf(tipOfDay(new Date(2026, 11, 10))), (i + 1) % TODAY_TIPS.length);
  assert.equal(dayOfYear(new Date(2026, 0, 1)), 1);
});
test('every tip is a single short sentence in both languages', () => {
  for (const t of TODAY_TIPS) { assert.ok(t.ar.length < 90 && t.en.length < 110); }
});
