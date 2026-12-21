/**
 * Builds dist-hosting/, what Firebase Hosting serves (runs by itself before `firebase deploy`, see firebase.json):
 * the Vite build, one HTML file per page (src/server/web/hosting-pages.ts) and the files of deploy/hosting.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { injectPageTags } from '../src/server/web/delivery.ts';
import { HOSTING_PAGES, inlineScriptHashes, renderHostingPage } from '../src/server/web/hosting-pages.ts';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'dist-hosting');

// The public Firebase web config has one home: the Dockerfile. Both builds must sign in to the same project.
const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
const viteEnv = Object.fromEntries([...dockerfile.matchAll(/\b(VITE_[A-Z0-9_]+)=(\S+)/g)].map((m) => [m[1], m[2]]));
for (const key of ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID']) {
  if (!viteEnv[key]) throw new Error(`${key} not found in Dockerfile`);
}
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...viteEnv } });

const index = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const config = JSON.parse(fs.readFileSync(path.join(root, 'firebase.json'), 'utf8'));
const csp = JSON.stringify(config.hosting.headers);
for (const hash of inlineScriptHashes(index)) {
  if (!csp.includes(hash)) throw new Error(`firebase.json: the Content-Security-Policy lacks ${hash} (an inline script in index.html changed)`);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(dist, out, { recursive: true });
fs.cpSync(path.join(root, 'deploy/hosting'), out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), injectPageTags(index, '/'));
fs.mkdirSync(path.join(out, '_pages'), { recursive: true });
for (const page of HOSTING_PAGES) fs.writeFileSync(path.join(out, page.file), renderHostingPage(index, page));
console.log(`dist-hosting: ${HOSTING_PAGES.length + 1} pages`);
