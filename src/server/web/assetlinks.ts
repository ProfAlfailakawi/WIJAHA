/**
 * Digital Asset Links for the Android app (a Trusted Web Activity, `kw.edu.wijahaos.app`).
 *
 * Android only hides the browser URL bar when https://wijaha.web.app/.well-known/assetlinks.json lists
 * the app's package and the SHA-256 of the key that signed the installed build. The same statement is
 * served twice so it never depends on one path: as a static file by Firebase Hosting
 * (deploy/hosting/.well-known/assetlinks.json, with `appAssociation: NONE` so Hosting stops generating
 * its own empty `[]`), and by the Express server for direct Cloud Run hits.
 *
 * To add a key (e.g. the Play App Signing key from Play Console → Test and release → App integrity):
 * append its SHA-256 to ANDROID_SHA256_FINGERPRINTS below AND to the static JSON file. The test
 * (assetlinks.test.ts) fails until both match. See docs/android-asset-links.md.
 */
import type { Express } from 'express';

export const ANDROID_PACKAGE = 'kw.edu.wijahaos.app';

/** Upper-case, colon-separated SHA-256 fingerprints. Keep every key that may sign an installed build. */
export const ANDROID_SHA256_FINGERPRINTS: readonly string[] = [
  // Upload key (builds installed straight from the upload, e.g. internal sharing).
  '3F:FD:00:15:5B:DC:3C:95:B4:DA:D9:28:BC:98:B1:D8:F1:EB:65:86:6C:18:DA:0C:82:B2:30:59:95:33:62:CE',
  // Play App Signing key: add here once Play Console shows it.
];

export const ASSET_LINKS_PATH = '/.well-known/assetlinks.json';

export type AssetLinkStatement = {
  relation: string[];
  target: { namespace: 'android_app'; package_name: string; sha256_cert_fingerprints: string[] };
};

export function assetLinks(): AssetLinkStatement[] {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: [...ANDROID_SHA256_FINGERPRINTS],
      },
    },
  ];
}

/** Serves the statement as application/json before the app's catch-all page or 404. */
export function registerAssetLinks(app: Express): void {
  const body = JSON.stringify(assetLinks(), null, 2) + '\n';
  app.get(ASSET_LINKS_PATH, (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(body);
  });
}
