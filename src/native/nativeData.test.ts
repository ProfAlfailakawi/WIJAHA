import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildNativeData, isSafeNativePath, nativeDraftPrefill } from './nativeData.ts';

test('visitor: no account, no recent projects, even if some were passed', () => {
  const d = buildNativeData({ authenticated: false, locale: 'ar', recentProjects: [{ id: 'p1', title: 'x' }] });
  assert.equal(d.account, null);
  assert.equal(d.authenticated, false);
  assert.deepEqual(d.recentProjects, []);
});

test('signed in: account id and at most five recent projects, titles clipped', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, title: 'ع'.repeat(300) }));
  const d = buildNativeData({ authenticated: true, actorUid: 'u1', locale: 'en', recentProjects: many });
  assert.equal(d.account, 'u1');
  assert.equal(d.locale, 'en');
  assert.equal(d.recentProjects.length, 5);
  assert.equal(d.recentProjects[0].title.length, 200);
});

test('authenticated without a uid is treated as a visitor', () => {
  assert.equal(buildNativeData({ authenticated: true, locale: 'ar' }).authenticated, false);
});

test('unknown locale falls back to Arabic', () => {
  assert.equal(buildNativeData({ authenticated: false, locale: 'fr' }).locale, 'ar');
});

test('native paths: internal only', () => {
  assert.equal(isSafeNativePath('/projects/abc'), true);
  assert.equal(isSafeNativePath('/r/live?q=%D8%B9'), true);
  assert.equal(isSafeNativePath('//evil.example'), false);
  assert.equal(isSafeNativePath('https://evil.example'), false);
  assert.equal(isSafeNativePath('/\\evil'), false);
  assert.equal(isSafeNativePath('javascript:alert(1)'), false);
  assert.equal(isSafeNativePath(42), false);
});

test('native draft prefill: trimmed text, blank opens the box, too long or non-text refused', () => {
  assert.equal(nativeDraftPrefill('  عشاء لوفد ياباني  '), 'عشاء لوفد ياباني');
  assert.equal(nativeDraftPrefill(''), '');
  assert.equal(nativeDraftPrefill(undefined), '');
  assert.equal(nativeDraftPrefill(null), '');
  assert.equal(nativeDraftPrefill('a'.repeat(2000)), 'a'.repeat(2000));
  assert.equal(nativeDraftPrefill('a'.repeat(2001)), null);
  assert.equal(nativeDraftPrefill(42), null);
  assert.equal(nativeDraftPrefill({ q: 'x' }), null);
});
