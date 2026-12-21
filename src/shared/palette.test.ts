import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FX, THEME_COLORS } from '../config/palette.ts';

const SRC = new URL('..', import.meta.url).pathname;
const css = fs.readFileSync(path.join(SRC, 'index.css'), 'utf8');

const rgb = (hex: string): number[] => [0, 2, 4].map((i) => parseInt(hex.replace('#', '').slice(i, i + 2), 16));
const channel = (c: number): number => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (c: number[]): number => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
const ratio = (a: number[], b: number[]): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mix = (a: number[], b: number[], pa: number): number[] => a.map((v, i) => Math.round(v * pa + b[i] * (1 - pa)));

const block = (start: string): Record<string, string> => {
  const at = css.indexOf(start);
  assert.ok(at >= 0, `missing ${start}`);
  const body = css.slice(at, css.indexOf('\n}', at));
  return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
};
const light = block(':root {\n  --bg:');
const dark = block('.dark {\n  --bg:');

test('theme-color of each appearance is that mode\'s --bg, in palette.ts and in index.html', () => {
  assert.equal(THEME_COLORS.light.toUpperCase(), light.bg.toUpperCase());
  assert.equal(THEME_COLORS.dark.toUpperCase(), dark.bg.toUpperCase());
  const html = fs.readFileSync(path.join(SRC, '..', 'index.html'), 'utf8');
  // Without "only", Safari's Adaptive Dark Mode recolours the light appearance on a dark device.
  assert.ok(html.includes("'dark' : 'only light'"), 'index.html declares light as "only light"');
  for (const [mode, hex] of Object.entries(THEME_COLORS)) {
    assert.ok(html.includes(`media="(prefers-color-scheme: ${mode})" content="${hex}"`), `index.html theme-color ${mode}`);
    assert.ok(html.split(hex).length >= 3, `index.html pre-paint script uses ${hex}`);
  }
});

test('the CSS fixed palette and src/config/palette.ts are identical', () => {
  for (const [k, v] of Object.entries(FX)) assert.equal(light[`fx-${k}`]?.toUpperCase(), v, `--fx-${k}`);
});

for (const [mode, t, tint] of [['light', light, 0.12], ['dark', dark, 0.16]] as const) {
  const c = (k: string) => rgb(t[k]);
  const goldTint = mix(c('gold'), c('surface'), tint);
  const pairs: Array<[string, number[], number[]]> = [
    ['ink / bg', c('ink'), c('bg')],
    ['ink-2 / surface', c('ink-2'), c('surface')],
    ['ink-3 / bg', c('ink-3'), c('bg')],
    ['ink-3 / surface-2', c('ink-3'), c('surface-2')],
    ['gold-ink / surface', c('gold-ink'), c('surface')],
    ['gold-ink / gold-tint', c('gold-ink'), goldTint],
    ['success / surface', c('success'), c('surface')],
    ['warning / surface', c('warning'), c('surface')],
    ['danger / surface', c('danger'), c('surface')],
    ['primary-fg (bg) / primary (ink)', c('bg'), c('ink')],
  ];
  for (const [name, fg, bg] of pairs) {
    test(`contrast AA (${mode}): ${name}`, () => {
      assert.ok(ratio(fg, bg) >= 4.5, `${name} = ${ratio(fg, bg).toFixed(2)}`);
    });
  }
}

test('no colour is written outside the token blocks and the palette file', () => {
  const offenders: string[] = [];
  // Literal colours are unavoidable in three places: print/export (no CSS variables in a PDF or SVG file),
  // 3D/canvas materials, and the per-country accent table. Each file is named here on purpose.
  const allowed = /(^|\/)(config\/(palette|brand)\.ts|server\/|db\/|shared\/design\/country-tone\.ts|shared\/kit\/naqsh-svg\.ts|components\/KitPrint\.tsx|components\/three\/(studio|showcase|figure)\.ts|design\/kit\.css)|\.test\.ts$/;
  const walk = (dir: string): void => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const rel = path.relative(SRC, p);
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!/\.(tsx?|css)$/.test(name) || allowed.test(rel)) continue;
      fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
        if (name.endsWith('.css') && /--[a-z0-9-]+\s*:\s*#[0-9A-Fa-f]{6}/.test(line)) return; // token definitions
        if (/(?<![A-Za-z0-9])#[0-9A-Fa-f]{6}\b|(?<![A-Za-z0-9])#[0-9A-Fa-f]{3}\b(?![0-9A-Za-z_-])|\brgba?\(|\b0x(?!000000)[0-9A-Fa-f]{6}\b/.test(line.replace(/url\([^)]*\)/g, ''))) {
          offenders.push(`${rel}:${i + 1}`);
        }
      });
    }
  };
  walk(SRC);
  assert.deepEqual(offenders, []);
});
