import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isKnownRoute } from '../../shared/page-titles.ts';
import type { ValidatedServerEnv } from '../config/env.ts';
import { buildSecurityCsp } from '../security/headers.ts';
import { HOSTING_PAGES, inlineScriptHashes, renderHostingPage } from './hosting-pages.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const { hosting } = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const headersFor = (source: string): Record<string, string> =>
  Object.fromEntries(hosting.headers.find((h: { source: string }) => h.source === source).headers.map((h: { key: string; value: string }) => [h.key, h.value]));

test('firebase.json serves every listed page as a file and leaves the rest to Cloud Run', () => {
  const run = { serviceId: 'wijaha', region: 'europe-west1' };
  assert.deepEqual(hosting.rewrites, [
    ...HOSTING_PAGES.map((p) => ({ source: p.source, destination: p.file })),
    { source: '**', run },
  ]);
  for (const p of HOSTING_PAGES) {
    assert.ok(isKnownRoute(p.sample), p.sample);
    assert.doesNotMatch(p.source, /^\/(api|internal)/);
  }
});

test('every route of the app is served by Hosting (or is knowingly left to Cloud Run)', () => {
  const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const cloudRun = ['/', '/dev/components', '/ar/*', '/en/*', '*'];
  const covered = new Set(HOSTING_PAGES.map((p) => p.source));
  for (const [, route] of app.matchAll(/<Route path="([^"]+)"/g)) {
    if (cloudRun.includes(route)) continue;
    const source = route === '/admin/*' ? '/admin/**' : route.replace(/:[A-Za-z]+/g, '*');
    assert.ok(covered.has(source), `${route} is missing from HOSTING_PAGES`);
  }
});

test('static pages carry the server\'s security headers, with hashes in place of the nonce', () => {
  const headers = headersFor('**');
  const server = buildSecurityCsp('N', { isProduction: true, enforceFrameDeny: true } as ValidatedServerEnv);
  const hashes = inlineScriptHashes(indexHtml);
  assert.equal(hashes.length, 2);
  assert.equal(headers['Content-Security-Policy'], server.replace("'nonce-N'", hashes.join(' ')));
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin-allow-popups');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['Cache-Control'], 'no-cache');
  assert.equal(headersFor('/api/**')['Cache-Control'], 'no-store');
});

test('page files: titles, canonical only where one file is one address, private pages noindex', () => {
  const page = (source: string) => renderHostingPage(indexHtml, HOSTING_PAGES.find((p) => p.source === source)!);
  assert.match(page('/tools'), /<title>الأدوات \| وجاهة WIJAHA<\/title>/);
  assert.match(page('/tools'), /<link rel="canonical" href="https:\/\/wijaha\.web\.app\/tools" \/>/);
  assert.match(page('/share/*'), /noindex/);
  assert.match(page('/practice/report/*'), /noindex/);
  assert.match(page('/practice/*'), /<title>سيناريو محاكاة/);
  assert.doesNotMatch(page('/practice/*'), /canonical|noindex/);
});

test('the waiting page obeys the site policy, speaks Arabic first and is kept by the worker', () => {
  const page = fs.readFileSync(path.join(root, 'public/updating.html'), 'utf8');
  const script = fs.readFileSync(path.join(root, 'public/updating.js'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  assert.deepEqual(inlineScriptHashes(page), []); // the policy lists only the hashes of index.html
  assert.match(page, /<html[^>]+lang="ar"[^>]+dir="rtl"/);
  assert.doesNotMatch(page, /https?:\/\/(?!www\.w3\.org)/); // nothing from elsewhere: it is shown when nothing else answers
  for (const id of [...script.matchAll(/getElementById\("([a-z]+)"\)/g)].map((m) => m[1])) assert.match(page, new RegExp(`id="${id}"`), id);
  for (const file of [...page.matchAll(/(?:url\("|src=")(\/[^"]+)/g)].map((m) => m[1])) {
    assert.ok(worker.includes(`'${file}'`), `${file} is not kept by sw.js`);
    assert.ok(fs.existsSync(path.join(root, 'public', file)), file);
  }
  assert.match(worker, /'\/updating\.html'\)\.then/);
});
