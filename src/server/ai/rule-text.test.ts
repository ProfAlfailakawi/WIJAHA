import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_KNOWLEDGE_RULES } from '../../db/seed-data';
import { approvedRuleText } from './rule-text';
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
