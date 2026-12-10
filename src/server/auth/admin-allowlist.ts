/**
 * Who becomes platform_admin from the server's own allowlist. Pure: no database, no Firebase.
 *
 * Two lists, both from the server environment only (never in git, never from the client):
 *  - PLATFORM_ADMIN_UIDS: Firebase uids, comma separated. Preferred: a uid cannot be asserted by any
 *    identity provider.
 *  - PLATFORM_ADMIN_EMAILS: emails, comma separated. Kept for the existing owner setup, but honoured ONLY
 *    when the Firebase ID token was minted by one of WIJAHA's primary sign-in methods (Google sign-in or
 *    the email link) and the email is verified. A token from any other Firebase provider (apple.com,
 *    a linked provider, a custom token, anonymous, phone…) never yields admin by email, whatever email it
 *    asserts. The linked Apple/Google sign-in («حسابٌ واحد», identity-links.ts) does not go through Firebase
 *    at all and never reads an email to pick an account or a role.
 */

/** Firebase `sign_in_provider` values of the sign-in methods WIJAHA offers to create an account. */
export const PRIMARY_SIGN_IN_PROVIDERS: ReadonlySet<string> = new Set(['google.com', 'password']);

export type AdminTokenFacts = {
  uid: string;
  email?: string;
  emailVerified: boolean;
  /** decoded.firebase.sign_in_provider */
  signInProvider?: string;
};

const list = (raw: string | undefined, lower: boolean) =>
  String(raw || '')
    .split(',')
    .map((item) => (lower ? item.trim().toLowerCase() : item.trim()))
    .filter(Boolean);

export function isPrimarySignIn(signInProvider: string | undefined): boolean {
  return typeof signInProvider === 'string' && PRIMARY_SIGN_IN_PROVIDERS.has(signInProvider);
}

export function isAllowlistedAdminToken(
  facts: AdminTokenFacts,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (facts.uid && list(env.PLATFORM_ADMIN_UIDS, false).includes(facts.uid)) return true;
  if (!facts.email || !facts.emailVerified || !isPrimarySignIn(facts.signInProvider)) return false;
  return list(env.PLATFORM_ADMIN_EMAILS, true).includes(facts.email.trim().toLowerCase());
}
