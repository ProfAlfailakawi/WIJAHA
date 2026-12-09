import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { ANDROID_PACKAGE, ANDROID_SHA256_FINGERPRINTS, ASSET_LINKS_PATH, assetLinks, registerAssetLinks } from './assetlinks.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const UPLOAD_KEY = '3F:FD:00:15:5B:DC:3C:95:B4:DA:D9:28:BC:98:B1:D8:F1:EB:65:86:6C:18:DA:0C:82:B2:30:59:95:33:62:CE';

test('the statement delegates all URLs to the Android app with valid fingerprints', () => {
  const [s] = assetLinks();
  assert.deepEqual(s.relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(s.target.namespace, 'android_app');
  assert.equal(s.target.package_name, 'kw.edu.wijahaos.app');
  assert.equal(ANDROID_PACKAGE, 'kw.edu.wijahaos.app');
  assert.ok(s.target.sha256_cert_fingerprints.includes(UPLOAD_KEY), 'upload key listed');
  assert.ok(s.target.sha256_cert_fingerprints.length >= 1);
  for (const f of ANDROID_SHA256_FINGERPRINTS) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, f);
  assert.equal(new Set(ANDROID_SHA256_FINGERPRINTS).size, ANDROID_SHA256_FINGERPRINTS.length, 'no duplicates');
});

test('Firebase Hosting serves the same file as JSON and no longer generates its own []', () => {
  const file = JSON.parse(fs.readFileSync(path.join(root, 'deploy/hosting/.well-known/assetlinks.json'), 'utf8'));
  assert.deepEqual(file, assetLinks(), 'static file must match src/server/web/assetlinks.ts');
  const firebase = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
  assert.equal(firebase.hosting.appAssociation, 'NONE');
  const rule = firebase.hosting.headers.find((h: { source: string }) => h.source === ASSET_LINKS_PATH);
  assert.ok(rule, 'header rule for assetlinks.json');
  assert.ok(rule.headers.some((h: { key: string; value: string }) => h.key === 'Content-Type' && h.value === 'application/json'));
});

test('the server answers the statement as application/json', async () => {
  const app = express();
  registerAssetLinks(app);
  app.use((_req, res) => res.status(404).send('Not found'));
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}${ASSET_LINKS_PATH}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /^application\/json/);
    assert.deepEqual(await res.json(), assetLinks());
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
});
