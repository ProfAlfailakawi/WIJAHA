/**
 * Who may wake the Live Activity clean-up. Cloud Tasks signs the call with the trigger service account's Google ID token;
 * nobody else is let in. Fails closed: no configured account, no accepted audience host, a token that does not verify,
 * or a verifier that throws all end in a refusal. Pure apart from what is injected.
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';

export type TriggerClaims = { email?: string; email_verified?: boolean; aud?: string | string[] };

export type TriggerAuthOptions = {
  /** The one service account Cloud Tasks signs with. Empty: nobody is let in. */
  serviceAccount: () => string;
  /** Host names this service answers on (comma or space separated); the token's audience must be a URL on one of them. */
  audienceHosts: () => string;
  /** Checks signature, issuer and expiry; throws on a token Google did not sign. */
  verify: (idToken: string) => Promise<TriggerClaims | undefined>;
  /** Answers a refused request: the place for a limiter on strangers (a verified call never meets it). */
  refused?: (req: unknown, res: unknown, status: 401 | 403) => unknown;
};

const audienceHost = (aud: string) => {
  try {
    const url = new URL(aud);
    return url.protocol === 'https:' ? url.host.toLowerCase() : '';
  } catch {
    return '';
  }
};

export function triggerClaimsAllowed(claims: TriggerClaims | undefined, serviceAccount: string, hosts: string): boolean {
  if (!claims || !serviceAccount || claims.email_verified !== true || claims.email !== serviceAccount) return false;
  const allowed = new Set(hosts.toLowerCase().split(/[,\s]+/).filter(Boolean));
  if (allowed.size === 0) return false;
  return [claims.aud ?? []].flat().some((aud) => allowed.has(audienceHost(aud)));
}

type Req = { headers: { authorization?: string } };
type Res = { status: (code: number) => { end: () => unknown } };

export function liveWakeAuth(options: TriggerAuthOptions) {
  return async (req: Req, res: Res, next: () => void) => {
    const refuse = (status: 401 | 403) => void (options.refused ? options.refused(req, res, status) : res.status(status).end());
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) return refuse(401);
    let claims: TriggerClaims | undefined;
    try {
      claims = await options.verify(token);
    } catch {
      return refuse(401);
    }
    if (!triggerClaimsAllowed(claims, options.serviceAccount(), options.audienceHosts())) return refuse(403);
    next();
  };
}

const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';

/**
 * Verifies a Google-signed ID token (signature, issuer, expiry). The signing keys are cached for six hours; a token
 * signed by a key not in the cache makes one forced refetch, and no more than one a minute (`cooldownDuration`), so a
 * stranger's garbage cannot turn this route into a request flood towards Google.
 */
export function googleIdTokenVerifier(keys = createRemoteJWKSet(new URL(GOOGLE_CERTS), { cooldownDuration: 60_000, cacheMaxAge: 6 * 60 * 60 * 1000 })) {
  return async (idToken: string): Promise<TriggerClaims> => {
    const { payload } = await jwtVerify(idToken, keys, { issuer: ['https://accounts.google.com', 'accounts.google.com'] });
    return payload as TriggerClaims;
  };
}
