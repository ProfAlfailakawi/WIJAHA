import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The native shell (DuoRail.attributeScript) sets data-duo-rail="1" when a web tab on iPhone Duo closed starts
// below the rail bar; the page must then drop its own top inset, and change nothing without the attribute.
const css = readFileSync(new URL('./duo.css', import.meta.url), 'utf8');

test('data-duo-rail="1" zeroes the Duo top inset and outranks the Duo root rule', () => {
  const rail = css.indexOf(':root[data-duo-rail="1"] { --duo-sa-t: 0px; }');
  const root = css.indexOf(':root[data-device="duo"] {');
  assert.ok(rail > 0, 'the data-duo-rail rule is missing');
  assert.ok(root > 0 && rail > root, 'same specificity: the rail rule must come after the root rule');
});

test('portrait widget clearance is disabled when the native rail is visible', () => {
  const portrait = css.slice(css.indexOf('/* Outer portrait: reserve'), css.indexOf('@media screen and (orientation: landscape) and (min-width: 800px)', css.indexOf('/* Outer portrait: reserve')));
  const rules = portrait.match(/html\[data-device="duo"\][^{]+\{/g) ?? [];
  assert.equal(rules.length, 3);
  assert.ok(rules.every(rule => rule.includes(':not([data-duo-rail="1"])')));
});

// iPad and Duo open: while the native sidebar is on screen it lists the destinations and the account, so the
// header's desktop links and account button step aside (and only then): no control twice on one screen. With the
// split view detail-only (iPad portrait under 900 pt) the sidebar is away and the header keeps them.
test('split shell hides the header copies only while the sidebar shows', () => {
  const sig = readFileSync(new URL('../design/signature.css', import.meta.url), 'utf8');
  assert.match(sig, /html\[data-native-shell="split"\]\[data-split-sidebar\] \.wj-desk-nav,\nhtml\[data-native-shell="split"\]\[data-split-sidebar\] \.wj-desk-account\{display:none!important\}/);
  assert.doesNotMatch(sig, /html\[data-native-shell="split"\] \.wj-desk-(nav|account)/);
  const shell = readFileSync(new URL('../../apple/ios/App/App/NativeShell.swift', import.meta.url), 'utf8');
  assert.match(shell, /\.onChange\(of: visibility\) \{ v in model\.setSplitSidebar\(v != \.detailOnly\) \}/);
  assert.match(shell, /\.onDisappear \{ model\.setSplitSidebar\(false\) \}/);
  assert.match(shell, /if force && splitSidebarShown \{ runPage\(Self\.splitSidebarScript\(true\)\) \}/);
});
