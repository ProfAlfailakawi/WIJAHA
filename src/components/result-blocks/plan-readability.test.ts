import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { inflateRawSync } from 'node:zlib';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nProvider } from '../../lib/i18n';
import { generateProjectDocx, generateProjectPdfOrHtml } from '../../server/export/exporter';
import type { ResultBlock, WijahaResult } from '../../shared/types';

// Stylesheets and import.meta.env only exist under Vite: an empty module and an empty environment stand in for them here.
registerHooks({
  load: (url, context, next) => {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    const loaded = next(url, context);
    return url.includes('/src/') && loaded.source ? { ...loaded, source: String(loaded.source).replaceAll('import.meta.env', '({})') } : loaded;
  },
});
const { ResultBlockRenderer } = await import('./ResultBlocks');

const LONG = 'تجهيز صالة كبار الضيوف وتوزيع بطاقات الأسماء على المقاعد ومراجعة الترتيب مع مكتب المراسم قبل وصول الوفد بساعة';
const RULE = 'R-DEMO-0019';
const blocks: ResultBlock[] = [
  { type: 'answer', points: [{ text: 'استقبل الضيف عند الباب.', ruleId: RULE, level: 'official' }] },
  { type: 'checklist', groups: [{ title: 'قبل الوصول', items: [{ id: 'c1', text: LONG, ruleId: RULE }] }] },
  { type: 'timeline', days: [{ label: 'اليوم الأول', items: [{ time: '09:30', title: LONG, ruleId: RULE }] }] },
] as ResultBlock[];
const noop = () => undefined;
const render = (block: ResultBlock, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(I18nProvider, null, createElement(ResultBlockRenderer, { block, blockIndex: 0, ...props } as never)));

test('readers see a plain source link, never the internal rule code', () => {
  for (const block of blocks) {
    const html = render(block, { onInspectRule: noop });
    assert.doesNotMatch(html, /R-DEMO|R-ARAB/, block.type);
    assert.match(html, />المصدر</, block.type);
  }
});

test('a view that cannot open the source shows no dead source link', () => {
  for (const block of blocks) assert.doesNotMatch(render(block), /R-DEMO|>المصدر</, block.type);
});

test('a plan item and a programme title are edited in a field that wraps and grows', () => {
  for (const block of blocks.slice(1)) {
    const html = render(block, { editable: true, onUpdateBlock: noop });
    assert.match(html, new RegExp(`<span class="wj-grow [^"]*" data-value="${LONG}"><textarea rows="1">${LONG}</textarea>`), block.type);
    assert.doesNotMatch(html, new RegExp(`<input[^>]*value="${LONG}"`), block.type);
  }
  const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
  assert.match(css, /\.wj-grow::after \{ content: attr\(data-value\)/);
});

/** word/document.xml out of the docx, read with the platform's own inflate. */
function documentXml(docx: Buffer): string {
  const end = docx.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = docx.readUInt32LE(end + 16);
  for (let i = docx.readUInt16LE(end + 10); i > 0; i -= 1) {
    const nameLen = docx.readUInt16LE(at + 28);
    const name = docx.toString('utf8', at + 46, at + 46 + nameLen);
    if (name === 'word/document.xml') {
      const local = docx.readUInt32LE(at + 42);
      const start = local + 30 + docx.readUInt16LE(local + 26) + docx.readUInt16LE(local + 28);
      const body = docx.subarray(start, start + docx.readUInt32LE(at + 20));
      return (docx.readUInt16LE(at + 10) === 8 ? inflateRawSync(body) : body).toString('utf8');
    }
    at += 46 + nameLen + docx.readUInt16LE(at + 30) + docx.readUInt16LE(at + 32);
  }
  throw new Error('no document.xml');
}

test('the Word file and the printable page carry the guidance without the rule code', async () => {
  const result = {
    id: 'res_t', title: 'خطة زيارة', locale: 'ar', intent: 'official_visit', context: [], assumptions: [], summary: ['نقطة'], blocks,
    primaryAction: { id: 'export_pdf', label: 'تصدير' }, secondaryActions: [],
    trust: { sensitivity: 'low', ruleIds: [RULE], reviewedCount: 0, demoCount: 1, unreviewedClaims: 0 },
  } as unknown as WijahaResult;
  const xml = documentXml(await generateProjectDocx({ result, versionNumber: 1, watermarked: false }));
  assert.match(xml, /استقبل الضيف عند الباب\./);
  assert.doesNotMatch(xml, /R-DEMO/);
  const page = await generateProjectPdfOrHtml({ result, versionNumber: 1, watermarked: false });
  assert.doesNotMatch(page.buffer.toString('utf8'), /R-DEMO/);
});

test('the other screens people read print no rule code either', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.doesNotMatch(read('../../pages/CheckPlanPage.tsx'), /\{f\.ruleId\}/);
  assert.doesNotMatch(read('../../pages/PracticePage.tsx'), /ruleIds\.join/);
  assert.doesNotMatch(read('../../pages/ResultPage.tsx'), />\{src\.ruleId\}</);
  assert.doesNotMatch(read('../visuals/RuleDialog.tsx'), /subtitle=\{ruleId/);
  for (const v of ['VisualTimeline', 'ReceptionPath', 'PlaceSetting', 'PodiumFlags'])
    assert.doesNotMatch(read(`../visuals/${v}.tsx`), /^\s*\{(?:r|cur\.rule|copy\.rule|item\.ruleId)\}$/m, v);
  assert.match(read('../../pages/AdminPage.tsx'), /\{r\.id\}/); // reviewers keep the code
});
