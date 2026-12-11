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

test('the attribute is used for nothing else', () => {
  assert.equal(css.match(/data-duo-rail/g)?.length, 2);
});

// iPad, Mac and Duo open: the native sidebar lists the destinations and the account, so the header's
// desktop links and account button step aside there (and only there): no control twice on one screen.
test('split shell hides the header copies of the sidebar', () => {
  const sig = readFileSync(new URL('../design/signature.css', import.meta.url), 'utf8');
  assert.match(sig, /html\[data-native-shell="split"\] \.wj-desk-nav,\nhtml\[data-native-shell="split"\] \.wj-desk-account\{display:none!important\}/);
});
