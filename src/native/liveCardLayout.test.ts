/**
 * The Live Activity card has no renderer in CI (the widget target is never built there), so its layout rules are checked
 * on the source: what the card may read, what it must hide on a locked phone, and what it must drop at large type sizes
 * and on the Always-On display. A change that breaks one of these fails here before it reaches a phone.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

const widget = fs.readFileSync('apple/ios/App/WijahaWidgets/WijahaLiveActivity.swift', 'utf8');
const model = fs.readFileSync('apple/ios/App/Shared/WijahaLive.swift', 'utf8');
const lines = widget.split('\n');
const code = lines.filter((l) => !l.trim().startsWith('//')).join('\n');

test('the card reads only the five fields the server also knows (no score, result, name or answer)', () => {
  const struct = model.slice(model.indexOf('struct WijahaLiveState'), model.indexOf('enum WijahaLiveRules'));
  const fields = [...struct.matchAll(/^\s+var (\w+): \w+\s*$/gm)].map((m) => m[1]).sort();
  assert.deepEqual(fields, ['arabic', 'phase', 'position', 'startedAt', 'total']);
  assert.doesNotMatch(code, /\b(score|result|grade|guest|email|answer|feedback)\b/i, 'nothing about a result or a person is drawn');
  const used = new Set([...widget.matchAll(/\b(?:state|s)\.(\w+)\b/g)].map((m) => m[1]));
  for (const name of used) assert.ok(['phase', 'position', 'total', 'startedAt', 'arabic', 'percent'].includes(name), `the card reads state.${name}`);
});

test('the scenario title is drawn only as privacy-sensitive text', () => {
  const at = lines.map((l, i) => (/Text\((?:title|context\.attributes\.scenarioTitle)\)/.test(l) ? i : -1)).filter((i) => i >= 0);
  assert.ok(at.length >= 2, 'the Lock Screen card and the expanded island both show the title');
  for (const i of at) assert.match(lines.slice(i, i + 3).join('\n'), /\.privacySensitive\(\)/, `line ${i + 1} must be privacySensitive`);
});

test('the running timer is dropped on the Always-On display and at accessibility type sizes', () => {
  const i = lines.findIndex((l) => l.includes('} else if !big && !dim {'));
  assert.ok(i > 0, 'the card guards its timer with !big && !dim');
  assert.match(lines.slice(i, i + 6).join('\n'), /Elapsed\(since: state\.startedAt\)/);
  assert.equal(lines.filter((l) => l.includes('Elapsed(since:')).length, 2, 'only the card and the expanded island run a timer');
  assert.match(widget, /if !finished && !stale \{\s*\n\s*Link\(destination: url\) \{\s*\n\s*Elapsed/, 'the island timer stops when the card is finished or stale');
  assert.match(widget, /if !big \{ LiveButtons/, 'the buttons drop out at the biggest sizes');
});

test('every region caps its type size and follows the language direction; a stale count is not drawn as a live one', () => {
  assert.ok((widget.match(/\.liveTypeCap\(\)/g) ?? []).length >= 6, 'card, island regions and compact trailing are capped');
  assert.ok((widget.match(/\.liveDirection\(/g) ?? []).length >= 4);
  assert.match(widget, /finished \? "✓" : stale \? "–" : "\\\(s\.position\)\/\\\(s\.total\)"/, 'compact trailing: tick, dash or the count');
  assert.match(widget, /\.lineLimit\(2\)\.minimumScaleFactor\(0\.8\)/, 'the title cannot grow the card past two lines');
});

test('the spoken sentence and the report link carry no title', () => {
  const spoken = model.slice(model.indexOf('static func spoken'), model.indexOf('#if canImport(ActivityKit) && os(iOS)'));
  assert.doesNotMatch(spoken, /title|scenario/i);
});
