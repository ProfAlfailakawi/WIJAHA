import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_KNOWLEDGE_RULES } from '../../db/seed-data';
import { approvedRuleText, GENERAL_EXCEPTION, sectionWording } from './rule-text';
import { verifyAndHardenResultPure } from './pipeline';
import { scoreRulesPure } from '../knowledge/retrieval';

const retrieved = scoreRulesPure(SEED_KNOWLEDGE_RULES, { query: 'عشاء رسمي', locale: 'ar', intent: 'dining_etiquette' });

test('text shown under a rule id is the approved wording with its exception, once per section', () => {
  const rule = retrieved[0];
  const result = verifyAndHardenResultPure(
    {
      id: 'res_t',
      locale: 'ar',
      title: 'اختبار',
      intent: 'dining_etiquette',
      context: [],
      assumptions: [],
      summary: ['س'],
      blocks: [
        {
          type: 'answer',
          points: [
            { text: 'ادعاء محرَّف', ruleId: rule.id, level: 'official' },
            { text: 'تكرار', ruleId: rule.id, level: 'official' },
          ],
        },
      ],
      primaryAction: { id: 'export_pdf', label: 'x' },
      secondaryActions: [],
      trust: { ruleIds: [], reviewedCount: 0, demoCount: 0, unreviewedClaims: 0, sensitivity: 'low' },
    },
    retrieved,
  );
  const block = result.blocks[0];
  assert.equal(block.type, 'answer');
  if (block.type !== 'answer') return;
  assert.deepEqual(block.points, [{ ruleId: rule.id, text: approvedRuleText(rule, 'ar'), level: rule.level }]);
  assert.ok(block.points[0].text.includes(rule.exceptions!));
});

test('every seeded exception has English wording', () => {
  for (const r of SEED_KNOWLEDGE_RULES) {
    assert.doesNotMatch(approvedRuleText(r, 'en').split(' — Exception: ')[1] ?? '', /[\u0621-\u064A]{12}/);
  }
});

test('the general exception is said once per section; a rule keeps its own exception every time', () => {
  const general = SEED_KNOWLEDGE_RULES.filter((r) => r.exceptions === GENERAL_EXCEPTION);
  assert.ok(general.length > 1, 'the seeded default exception matches GENERAL_EXCEPTION');
  const wording = sectionWording('ar');
  assert.equal(wording(general[0]), approvedRuleText(general[0], 'ar'));
  assert.equal(wording(general[1]), general[1].bodyAr);
  const own = { bodyAr: 'نص', bodyEn: 'Text', exceptions: 'تتغير الأنظمة؛ يُتحقق قبل الفعالية.' };
  assert.equal(wording(own), approvedRuleText(own, 'ar'));
  assert.equal(wording(own), approvedRuleText(own, 'ar'));
  assert.match(sectionWording('en')(general[0]), / — Exception: Check the host/);
});
