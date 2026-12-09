# Android app links (Digital Asset Links)

The Android app `kw.edu.wijahaos.app` is a Trusted Web Activity. It shows the site full-screen, with no browser URL bar, only when
`https://wijaha.web.app/.well-known/assetlinks.json` lists the package and the SHA-256 of the key that signed the installed build.

- Source of truth: `ANDROID_SHA256_FINGERPRINTS` in `src/server/web/assetlinks.ts` (an array).
- Served twice, as `application/json`:
  - by Firebase Hosting from `deploy/hosting/.well-known/assetlinks.json`. `firebase.json` sets `"appAssociation": "NONE"`, so Hosting stops generating its own empty `[]`;
  - by the Express server (`registerAssetLinks`) for direct Cloud Run hits.
- `src/server/web/assetlinks.test.ts` fails if the two differ.

## Adding the Play App Signing key

Builds installed from Google Play are re-signed by Google, so their key is different from the upload key.

1. Open Play Console → the app → Test and release → App integrity → App signing, and copy the **App signing key certificate** SHA-256.
2. Add it to the array in `src/server/web/assetlinks.ts`. Keep the upload key.
3. Regenerate the static file:
   `npx tsx -e "import {assetLinks} from './src/server/web/assetlinks.ts'; process.stdout.write(JSON.stringify(assetLinks(), null, 2)+'\n')" > deploy/hosting/.well-known/assetlinks.json`
4. Run `npm test`, then deploy through `cloudbuild.yaml`. Android re-checks the file when the app is installed or updated.
