/**
 * How the built web app is delivered by the Express server (Cloud Run, behind Firebase Hosting).
 *
 * - Compression: every compressible response except the live answer stream (text/event-stream).
 * - Caching: Vite's hashed files under /assets/ never change, so they are cached for a year;
 *   everything else (index.html, sw.js, manifest, icons) is revalidated on every load.
 * - Missing files: a path that names a file (has an extension) or sits under /assets/ gets a real 404,
 *   never the app's HTML with 200 (that HTML, cached as a script, is what leaves a white page after a deploy).
 * - Page tags: a canonical address for public pages, and noindex for private ones (accounts, projects, admin).
 */
import type { Request, Response } from 'express';
import compression from 'compression';
import { pageTitleFor } from '../../shared/page-titles.ts';

export const SITE_ORIGIN = 'https://wijaha.web.app';

/** Vite names built files «name-<8 char hash>.ext». Files copied from public/assets keep their own names. */
const HASHED_ASSET = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|mjs|css|woff2?|ttf|svg|png|jpe?g|webp|avif|gif|wasm|dat)$/;

export function isHashedAsset(urlPath: string): boolean {
  return HASHED_ASSET.test(urlPath);
}

export function cacheControlFor(urlPath: string): string {
  return isHashedAsset(urlPath) ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** True for a request that must not fall back to the app page: a missing built file or any path with a file extension. */
export function isMissingFileRequest(urlPath: string): boolean {
  if (urlPath.startsWith('/assets/') || urlPath.startsWith('/src/assets/')) return true;
  const last = urlPath.split('/').pop() || '';
  return /\.[A-Za-z0-9]{1,8}$/.test(last);
}

export function shouldCompress(req: Request, res: Response): boolean {
  const type = String(res.getHeader('Content-Type') || '');
  if (type.includes('text/event-stream')) return false;
  if (String(req.headers.accept || '').includes('text/event-stream')) return false;
  return compression.filter(req, res);
}

export function compressionMiddleware() {
  return compression({ filter: shouldCompress, threshold: 1024 });
}

/** Pages that are the account's own or one-off links: never indexed. */
const PRIVATE_PREFIXES = [
  '/account', '/projects', '/org', '/invite', '/share', '/auth', '/admin', '/dev', '/r/', '/request/',
  '/practice/report', '/legal/delete-account', '/pricing',
];

export function isPrivatePath(urlPath: string): boolean {
  return PRIVATE_PREFIXES.some((p) => (p.endsWith('/') ? urlPath.startsWith(p) : urlPath === p || urlPath.startsWith(`${p}/`)));
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Adds the per-page tags to index.html: canonical + og:url for public pages, robots noindex for private ones. */
export function injectPageTags(html: string, urlPath: string): string {
  const clean = (urlPath.split(/[?#]/)[0] || '/').replace(/\/{2,}/g, '/');
  let tags: string;
  if (isPrivatePath(clean)) {
    tags = '<meta name="robots" content="noindex, nofollow" />';
  } else {
    const path = clean.length > 1 ? clean.replace(/\/+$/, '') : '/';
    const href = escapeAttr(`${SITE_ORIGIN}${path}`);
    tags = `<link rel="canonical" href="${href}" />\n    <meta property="og:url" content="${href}" />`;
  }
  const title = escapeAttr(pageTitleFor(clean, 'ar'));
  const withTitle = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  return withTitle.includes('</head>') ? withTitle.replace('</head>', `    ${tags}\n  </head>`) : withTitle;
}
