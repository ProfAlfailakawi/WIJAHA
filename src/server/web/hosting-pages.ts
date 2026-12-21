/**
 * The app pages Firebase Hosting serves by itself (CDN), so a first visit never waits for Cloud Run to start.
 * Cloud Run keeps /api, /internal and every address not listed here (including the real 404 status).
 *
 * `source` is the rewrite in firebase.json, `sample` the address its title and robots tags are taken from.
 * Keep in step with src/shared/page-titles.ts and firebase.json (checked by hosting-pages.test.ts).
 */
import crypto from 'node:crypto';
import { pageTitleFor } from '../../shared/page-titles.ts';
import { injectPageTags, isPrivatePath } from './delivery.ts';

export interface HostingPage {
  source: string;
  file: string;
  sample: string;
}

const fixed = (route: string): HostingPage => ({
  source: route,
  file: `/_pages/${route.slice(1).replace(/\//g, '-')}.html`,
  sample: route,
});
const dynamic = (source: string, name: string, sample: string): HostingPage => ({ source, file: `/_pages/${name}.html`, sample });

/** Order matters: the first matching rewrite wins. «/» itself is the static index.html. */
export const HOSTING_PAGES: HostingPage[] = [
  ...[
    '/explore', '/projects', '/visuals', '/seating', '/occasions', '/tools', '/showcase', '/posture', '/tent', '/event',
    '/review', '/live', '/voice', '/photo-check', '/org-protocol', '/learn', '/verify', '/practice', '/check', '/experts',
    '/pricing', '/account', '/org', '/auth/native', '/about', '/methodology', '/legal/terms', '/legal/privacy',
    '/legal/disclaimer', '/legal/delete-account', '/admin',
  ].map(fixed),
  dynamic('/admin/**', 'admin', '/admin'),
  dynamic('/r/*', 'result', '/r/x'),
  dynamic('/projects/*/book', 'project-book', '/projects/x/book'),
  dynamic('/projects/*', 'project', '/projects/x'),
  dynamic('/share/*', 'share', '/share/x'),
  dynamic('/invite/*', 'invite', '/invite/x'),
  dynamic('/request/*', 'request', '/request/x'),
  dynamic('/practice/report/*', 'practice-report', '/practice/report/x'),
  dynamic('/practice/*', 'practice-scenario', '/practice/x'),
  dynamic('/experts/*', 'expert', '/experts/x'),
  dynamic('/verify/*', 'verify-code', '/verify/x'),
];

/** The page file for one entry. A shared public page (one file, many addresses) carries no canonical address. */
export function renderHostingPage(indexHtml: string, page: HostingPage): string {
  if (page.source.includes('*') && !isPrivatePath(page.sample)) {
    return indexHtml.replace(/<title>[^<]*<\/title>/, `<title>${pageTitleFor(page.sample, 'ar')}</title>`);
  }
  return injectPageTags(indexHtml, page.sample);
}

/** CSP hashes of the inline scripts that run (JSON-LD is data, not a script). Static files cannot carry a nonce. */
export function inlineScriptHashes(html: string): string[] {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs, body]) => !/\bsrc=/.test(attrs) && !/application\/ld\+json/.test(attrs) && body.trim() !== '')
    .map(([, , body]) => `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`);
}
