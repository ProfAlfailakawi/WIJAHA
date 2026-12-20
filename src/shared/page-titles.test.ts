import assert from 'node:assert/strict';
import test from 'node:test';
import { isKnownRoute, pageTitleFor, DEFAULT_TITLE } from './page-titles.ts';
import { countAr, orgRoleLabel, planLabel, intentLabel } from './labels.ts';
import { pickClientIp } from '../server/security/client-ip.ts';

test('every page has its own title and unknown paths are not routes', () => {
  assert.equal(pageTitleFor('/'), DEFAULT_TITLE);
  assert.match(pageTitleFor('/tools'), /^الأدوات/);
  assert.match(pageTitleFor('/projects/prj_1/book'), /^سجل الضيوف/);
  assert.match(pageTitleFor('/admin/rules'), /^الإدارة/);
  assert.equal(isKnownRoute('/seating/'), true);
  assert.equal(isKnownRoute('/nope'), false);
  assert.equal(isKnownRoute('/practice/report/x'), true);
});

test('raw codes become words and counts agree with the noun', () => {
  assert.equal(orgRoleLabel('org_owner', 'ar'), 'مالك المؤسسة');
  assert.equal(planLabel('team', 'ar'), 'الفريق');
  assert.equal(intentLabel('gift_question', 'ar'), 'الهدايا الرسمية');
  const seats = { one: 'مقعد واحد', two: 'مقعدان', few: 'مقاعد', many: 'مقعدًا' };
  assert.equal(countAr(1, seats), 'مقعد واحد');
  assert.equal(countAr(2, seats), 'مقعدان');
  assert.equal(countAr(5, seats), '5 مقاعد');
  assert.equal(countAr(12, seats), '12 مقعدًا');
});

test('behind Firebase Hosting the visitor is the entry before the last one', () => {
  assert.equal(pickClientIp('203.0.113.9, 35.1.1.1', true, '35.1.1.1'), '203.0.113.9');
  assert.equal(pickClientIp('198.51.100.7', true, '198.51.100.7'), '198.51.100.7');
  assert.equal(pickClientIp('203.0.113.9, 35.1.1.1', false, '35.1.1.1'), '35.1.1.1');
});
