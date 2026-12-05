/*
 * Interface budget guard (phase 5). Run against a running site:
 *   BASE=http://localhost:5173 node scripts/e2e/budget.cjs
 * Every route is opened at 390x844 and 1440x900 in light and dark. The run fails when a page:
 *   - is taller than 2 screens, or shows more than 120 words (except /legal/* and /methodology);
 *   - paints a colour that is not one of the design tokens (alpha is ignored, so tints of a token pass);
 *   - uses a font size outside the scale 13 15 17 19 25 32 51 (so nothing under 13px);
 *   - shows more than one primary (navy) action in the first screen.
 * Light and dark screenshots of every page go to $SHOTS (default: the OS temp folder).
 * Optional: ROUTES=/,/tools to check a subset. SELFTEST=1 injects violations to prove the guard fails.
 */
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');

const BASE = process.env.BASE || 'http://localhost:5173';
const SHOTS = path.join(process.env.SHOTS || os.tmpdir(), 'wijaha-budget');
const ROUTES = (process.env.ROUTES || [
  '/', '/tools', '/projects', '/visuals', '/seating', '/occasions', '/showcase', '/posture', '/event', '/review',
  '/live', '/voice', '/photo-check', '/org-protocol', '/learn', '/verify', '/practice', '/check', '/experts',
  '/pricing', '/account', '/org', '/about', '/methodology', '/legal/terms', '/legal/privacy', '/legal/disclaimer',
  '/legal/delete-account', '/no-such-page',
].join(',')).split(',');
const SCALE = [13, 15, 17, 19, 25, 32, 51];
const MAX_SCREENS = 2;
const MAX_WORDS = 120;
const LONG_READS = (r) => r.startsWith('/legal/') || r === '/methodology';
const VIEWPORTS = [['phone', 390, 844], ['desktop', 1440, 900]];

let failures = 0;
const fail = (msg) => { failures++; console.log(`FAIL  ${msg}`); };
const pass = (msg) => console.log(`PASS  ${msg}`);

async function audit(page) {
  return page.evaluate(({ SCALE }) => {
    const rgb = (c) => { const m = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/.exec(c); return m ? { k: `${Math.round(+m[1])},${Math.round(+m[2])},${Math.round(+m[3])}`, a: m[4] === undefined ? 1 : +m[4] } : null; };
    // Every token the theme defines, resolved to rgb.
    // Resolve each custom property on <html> (where the theme sets them), then read it as a background.
    const probe = document.createElement('div'); probe.style.display = 'none'; document.body.appendChild(probe);
    const tokens = new Set(['0,0,0', '255,255,255']);
    const rootStyle = getComputedStyle(document.documentElement);
    const names = new Set();
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list) => { for (const r of list) { if (r.cssRules) walk(r.cssRules); if (!r.style) continue;
        for (let i = 0; i < r.style.length; i++) if (r.style[i].startsWith('--')) names.add(r.style[i]); } };
      walk(rules);
    }
    for (const n of names) {
      const raw = rootStyle.getPropertyValue(n).trim(); if (!raw) continue;
      probe.style.backgroundColor = ''; probe.style.backgroundColor = raw;
      if (!probe.style.backgroundColor) continue;
      const v = rgb(getComputedStyle(probe).backgroundColor); if (v && v.a > 0) tokens.add(v.k);
    }
    probe.remove();
    const root = document.querySelector('#main-content') || document.body;
    const words = root.innerText.trim().split(/\s+/).filter(Boolean).length;
    const offColours = new Map(); const offSizes = new Map();
    const visible = (el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0; };
    const label = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('svg, canvas, script, style, .sr-only, [hidden], [data-budget-ignore]') && el.tagName !== 'svg') continue;
      if (!visible(el)) continue;
      const cs = getComputedStyle(el);
      const check = (prop, val) => { const v = rgb(val); if (!v || v.a === 0) return; if (!tokens.has(v.k)) offColours.set(`${prop} rgb(${v.k}) on ${label(el)}`, 1); };
      check('background', cs.backgroundColor);
      if (parseFloat(cs.borderTopWidth) > 0) check('border', cs.borderTopColor);
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (hasText) {
        check('color', cs.color);
        const fs = Math.round(parseFloat(cs.fontSize));
        if (!SCALE.includes(fs)) offSizes.set(`${fs}px on ${label(el)} «${el.textContent.trim().slice(0, 24)}»`, 1);
      }
    }
    // Primary actions in the first screen: filled with --primary.
    probe.style.backgroundColor = rootStyle.getPropertyValue('--primary').trim(); document.body.appendChild(probe);
    const primary = rgb(getComputedStyle(probe).backgroundColor).k; probe.remove();
    const primaries = [...document.querySelectorAll('button, a, [role="button"]')].filter((el) => {
      if (!visible(el) || el.disabled || el.closest('nav, header, [role="tablist"], [role="dialog"], .wj-sheet-layer')) return false;
      const r = el.getBoundingClientRect(); if (r.top >= innerHeight || r.bottom <= 0) return false;
      if (el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true') return false;
      const v = rgb(getComputedStyle(el).backgroundColor); return v && v.a > 0.5 && v.k === primary;
    }).map((el) => (el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30));
    return { ntok: tokens.size, h: document.documentElement.scrollHeight, vh: innerHeight, words, offColours: [...offColours.keys()], offSizes: [...offSizes.keys()], primaries };
  }, { SCALE });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  for (const [tag, w, h] of VIEWPORTS) {
    for (const mode of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar-KW', reducedMotion: 'reduce' });
      await ctx.addInitScript((m) => { try { localStorage.setItem('wijaha_locale', 'ar'); localStorage.setItem('wijaha_theme', m); } catch { /* ignore */ } }, mode);
      const page = await ctx.newPage();
      for (const route of ROUTES) {
        await page.goto(BASE + route, { waitUntil: 'load', timeout: 45000 }).catch(() => {});
        await page.waitForSelector('h1', { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(500);
        if (process.env.SELFTEST) {
          // Proves the guard bites: one off-palette colour, one 12px line, two primary buttons.
          await page.evaluate(() => {
            const m = document.querySelector('#main-content') || document.body;
            m.insertAdjacentHTML('afterbegin', '<p style="color:#123456;font-size:12px">off budget</p><button style="background:var(--primary)">a</button><button style="background:var(--primary)">b</button>');
          });
        }
        const a = await audit(page);
        const id = `${tag} ${mode} ${route}`;
        await page.screenshot({ path: path.join(SHOTS, `${tag}-${mode}-${route === '/' ? 'home' : route.slice(1).replace(/\//g, '_')}.png`) });
        if (mode === 'light') {
          const screens = a.h / a.vh;
          if (!LONG_READS(route) && screens > MAX_SCREENS + 0.02) fail(`${id}: ${screens.toFixed(2)} screens (max ${MAX_SCREENS})`);
          else if (!LONG_READS(route) && a.words > MAX_WORDS) fail(`${id}: ${a.words} words (max ${MAX_WORDS})`);
          else pass(`${id}: ${screens.toFixed(2)} screens, ${a.words} words`);
          if (a.primaries.length > 1) fail(`${id}: ${a.primaries.length} primary actions in the first screen (${a.primaries.join(' | ')})`);
        }
        if (a.offSizes.length) fail(`${id}: font sizes off the scale: ${a.offSizes.slice(0, 4).join('; ')}`);
        if (a.offColours.length) fail(`${id}: colours outside the tokens: ${a.offColours.slice(0, 4).join('; ')}`);
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(`\nscreenshots: ${SHOTS}`);
  console.log(failures ? `BUDGET: ${failures} problem(s)` : 'BUDGET: all routes within the interface budget');
  process.exit(failures ? 1 : 0);
})();
