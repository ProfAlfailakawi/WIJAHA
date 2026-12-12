import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// The home is the search engine and nothing else (owner, Dec 2026; same as Tebyan's home).
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const home = read('./HomePage.tsx');

test('the home renders the logo, the title, the tagline and the search box', () => {
  assert.match(home, /WijahaEmblem/);
  assert.match(home, /BRAND\.nameAr/);
  assert.match(home, /t\.home\.promise/);
  assert.match(home, /id="wijaha-home-search"/);
  assert.match(home, /submitSearch\(query\)/);
  assert.match(home, /previewUnderstanding/); // the «فهمنا» chips only appear while typing
});

test('the home renders none of the removed blocks', () => {
  for (const gone of [
    /LiveMajlis/, /HomeDoors/, /wj-home-majlis/, /wj-today/, /home-today/, /tipOfDay/, /wj-home-how/,
    /to="\/about"/, /to="\/seating"/, /t\.home\.examples/, /wj-chip-btn/, /wj-recent/, /recentProjects/,
  ]) assert.doesNotMatch(home, gone, String(gone));
});

test('every removed feature is still reachable from a non-home page', () => {
  const house = read('../components/ui/DarHouse.tsx');
  for (const to of ['/live', '/seating', '/showcase', '/occasions', '/visuals', '/projects']) {
    assert.ok(house.includes(`to: '${to}'`), `${to} is not a room of «الدار» (tools tab)`);
  }
  assert.match(read('./SeatingStudioPage.tsx'), /<LiveMajlis/);
  assert.match(read('./PricingAndAccountPages.tsx'), /to: '\/about'/);
  assert.match(read('../components/layout/AppShell.tsx'), /to="\/about"/);
});
