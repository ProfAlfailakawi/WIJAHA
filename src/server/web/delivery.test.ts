import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  cacheControlFor,
  compressionMiddleware,
  injectPageTags,
  isHashedAsset,
  isMissingFileRequest,
  isPrivatePath,
} from './delivery.ts';

test('hashed build files are immutable; everything else revalidates', () => {
  assert.equal(isHashedAsset('/assets/index-CEG6Cmhx.js'), true);
  assert.equal(isHashedAsset('/assets/AppShell-CxHB9Vil.css'), true);
  assert.equal(isHashedAsset('/assets/man-CEG6Cmhx.dat'), true);
  assert.equal(isHashedAsset('/assets/skin-CEG6Cmhx.webp'), true);
  assert.equal(cacheControlFor('/assets/index-CEG6Cmhx.js'), 'public, max-age=31536000, immutable');
  // Copied from public/assets with their own (unhashed) names.
  assert.equal(isHashedAsset('/assets/images/vip_dining_protocol_1795048914726.jpg'), false);
  for (const p of ['/index.html', '/sw.js', '/manifest.webmanifest', '/icon-192.png']) {
    assert.equal(cacheControlFor(p), 'no-cache', p);
  }
});

test('missing files are 404s, app routes are not', () => {
  for (const p of ['/assets/index-OLDHASH1.js', '/robots.txt', '/favicon.ico', '/src/assets/x.png']) {
    assert.equal(isMissingFileRequest(p), true, p);
  }
  for (const p of ['/', '/tools', '/practice/abc-123', '/legal/terms', '/r/live']) {
    assert.equal(isMissingFileRequest(p), false, p);
  }
});

test('private pages get noindex, public pages a canonical address', () => {
  const html = '<html><head><title>x</title></head><body></body></html>';
  for (const p of ['/account', '/projects/42', '/share/tok', '/invite/tok', '/admin/rules', '/r/abc', '/pricing']) {
    assert.equal(isPrivatePath(p), true, p);
    const out = injectPageTags(html, p);
    assert.match(out, /<meta name="robots" content="noindex, nofollow" \/>/);
    assert.doesNotMatch(out, /canonical/);
  }
  assert.equal(isPrivatePath('/organisation-guide'), false);
  const home = injectPageTags(html, '/');
  assert.match(home, /<link rel="canonical" href="https:\/\/wijaha\.web\.app\/" \/>/);
  const tools = injectPageTags(html, '/tools/');
  assert.match(tools, /href="https:\/\/wijaha\.web\.app\/tools"/);
  assert.match(tools, /<meta property="og:url" content="https:\/\/wijaha\.web\.app\/tools" \/>/);
  assert.doesNotMatch(injectPageTags(html, '/learn"><script>'), /"><script>/);
});

test('responses are compressed, the live answer stream is not', async () => {
  const app = express();
  app.use(compressionMiddleware());
  app.get('/page', (_req, res) => res.type('text/html').send('<p>وجاهة</p>'.repeat(500)));
  app.get('/stream', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.write('data: ' + 'x'.repeat(4000) + '\n\n');
    res.end();
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as AddressInfo;
  try {
    const page = await fetch(`http://127.0.0.1:${port}/page`, { headers: { 'Accept-Encoding': 'gzip, br' } });
    assert.match(page.headers.get('content-encoding') || '', /^(gzip|br)$/);
    await page.text();
    const stream = await fetch(`http://127.0.0.1:${port}/stream`, { headers: { 'Accept-Encoding': 'gzip, br', Accept: 'text/event-stream' } });
    assert.equal(stream.headers.get('content-encoding'), null);
    await stream.text();
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});

test('Firebase Hosting serves real AASA, robots, sitemap and llms files (no prices)', () => {
  const dir = path.resolve(import.meta.dirname, '../../../deploy/hosting');
  const firebase = JSON.parse(fs.readFileSync(path.resolve(dir, '../../firebase.json'), 'utf8'));
  assert.equal(firebase.hosting.public, 'dist-hosting'); // built from deploy/hosting + dist by scripts/build-hosting.ts
  assert.deepEqual(firebase.hosting.predeploy, ['npm run build:hosting']);
  for (const f of ['.well-known/apple-app-site-association', 'apple-app-site-association']) {
    const aasa = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const detail = aasa.applinks.details[0];
    assert.deepEqual(detail.appIDs, ['55V8UB9X3H.com.dralfailakawi.wijaha']);
    const excluded = detail.components.filter((c: { exclude?: boolean }) => c.exclude).map((c: { '/': string }) => c['/']);
    for (const p of ['/api/*', '/auth/*', '/__/*']) assert.ok(excluded.includes(p), p);
  }
  const robots = fs.readFileSync(path.join(dir, 'robots.txt'), 'utf8');
  assert.match(robots, /^Sitemap: https:\/\/wijaha\.web\.app\/sitemap\.xml$/m);
  assert.match(robots, /^Disallow: \/account$/m);
  const sitemap = fs.readFileSync(path.join(dir, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /^<\?xml/);
  assert.doesNotMatch(sitemap, /pricing|\/account|\/admin/);
  const llms = fs.readFileSync(path.join(dir, 'llms.txt'), 'utf8');
  assert.match(llms, /^# وجاهة/);
  assert.doesNotMatch(llms, /KWD|د\.ك|price|سعر|أسعار|pricing/i);
});
