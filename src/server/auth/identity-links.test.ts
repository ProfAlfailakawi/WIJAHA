/**
 * «حسابٌ واحد» — مسارات الربط والدخول بحساب أبل أو قوقل (identity-links.ts) على تطبيق Express حقيقي،
 * بمفاتيح RSA محلية بدل مفاتيح المزوّد، وبحساباتٍ ومخزنٍ في الذاكرة. لا شبكة ولا قاعدة بيانات.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWK } from 'jose';
import {
  accountNotLinkable,
  IDENTITY_FRESH_LOGIN_MS,
  IDENTITY_RATE_LIMITS,
  IDENTITY_ROUTES,
  identityOriginFor,
  linkId,
  providersFromEnv,
  registerIdentityLinkRoutes,
  revokeIdentityLinks,
  subjectHash,
  type AuditEntry,
  type IdentityAccount,
  type IdentityLinkRecord,
  type IdentityRateLimits,
  type IdentityStore,
  type ProviderSet,
} from './identity-links.ts';
import { isAllowlistedAdminAccount, isAllowlistedAdminToken } from './admin-allowlist.ts';
import { IDENTITY_OUTCOMES, identityMessage } from '../../shared/linked-sign-in.ts';

/* ── ما يُرصد في السجلات: لا يظهر فيه رمزٌ ولا معرّف ── */
const logged: string[] = [];
for (const level of ['log', 'warn', 'error', 'info'] as const) {
  (console as unknown as Record<string, unknown>)[level] = (...args: unknown[]) => {
    logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  };
}

const GOOGLE_ID = '123456789-abcdefg.apps.googleusercontent.com';
const APPLE_ID = 'com.dralfailakawi.wijaha.signin';
const ADMIN_EMAIL = 'owner@example.test';
const HOST = { 'x-forwarded-host': 'wijaha.web.app' };

const { privateKey, publicKey } = await generateKeyPair('RS256');
const jwk: JWK = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const keys = createLocalJWKSet({ keys: [jwk] });
const other = await generateKeyPair('RS256');

const baseProviders = (): ProviderSet => {
  const set = providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: GOOGLE_ID, IDENTITY_APPLE_SERVICES_ID: APPLE_ID });
  set.google!.keys = keys;
  set.apple!.keys = keys;
  return set;
};
const unlimited = (): IdentityRateLimits =>
  Object.fromEntries(Object.keys(IDENTITY_RATE_LIMITS).map((k) => [k, 100_000])) as IdentityRateLimits;

type Harness = Awaited<ReturnType<typeof harness>>;
async function harness(
  options: {
    production?: boolean;
    providers?: ProviderSet;
    limits?: Partial<IdentityRateLimits> | null;
    env?: Record<string, string>;
  } = {},
) {
  const links = new Map<string, IdentityLinkRecord>();
  const accounts = new Map<string, IdentityAccount & { platformRole: string; email: string }>();
  const audits: AuditEntry[] = [];
  const signIns: string[] = [];
  const addAccount = (uid: string, extra: Partial<IdentityAccount & { platformRole: string; email: string }> = {}) => {
    accounts.set(uid, { uid, active: true, notLinkable: null, platformRole: 'user', email: `${uid}@test.local`, ...extra });
  };
  const store: IdentityStore = {
    getLink: async (id) => (links.has(id) ? { ...links.get(id)! } : null),
    linksFor: async (uid) => [...links.values()].filter((row) => row.userUid === uid).map((row) => ({ ...row })),
    insertLink: async (row) => {
      if (links.has(row.id)) return 'conflict';
      if ([...links.values()].some((r) => r.userUid === row.userUid && r.provider === row.provider)) return 'conflict';
      links.set(row.id, { ...row });
      return 'inserted';
    },
    deleteLink: async (id) => links.delete(id),
    deleteLinksFor: async (uid, provider) => {
      let n = 0;
      for (const [id, row] of links) if (row.userUid === uid && (!provider || row.provider === provider)) {
        links.delete(id);
        n += 1;
      }
      return n;
    },
    touch: async (id, at) => {
      const row = links.get(id);
      if (row) row.lastUsedAt = at;
    },
  };
  const app = express();
  app.use(express.json());
  const runtime = registerIdentityLinkRoutes(app, {
    store,
    production: options.production ?? false,
    /* الجلسة في ترويسة الاختبار: x-test-session = JSON {uid, issuedAtMs} */
    sessionOf: async (req) => {
      const raw = String(req.headers['x-test-session'] || '');
      return raw ? JSON.parse(raw) : null;
    },
    findAccount: async (uid) => {
      const a = accounts.get(uid);
      if (!a) return null;
      /* كما في server.ts: الدور المميّز وحسابات العرض ومشرف المنصّة من قائمة الخادم لا تُربط */
      return { uid: a.uid, active: a.active, notLinkable: accountNotLinkable(a, options.env ?? {}) };
    },
    signIn: async (_req, _res, uid) => {
      signIns.push(uid);
      return { session: `session-for-${uid}` };
    },
    audit: (_req, entry) => void audits.push(entry),
    providers: options.providers ?? baseProviders(),
    env: options.env ?? {},
    limits: options.limits === null ? undefined : options.limits ?? unlimited(),
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, headers: res.headers };
  };
  return {
    app,
    call,
    store,
    links,
    accounts,
    audits,
    signIns,
    runtime,
    addAccount,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const session = (uid: string, ageMs = 0) => ({ 'x-test-session': JSON.stringify({ uid, issuedAtMs: Date.now() - ageMs }) });

async function idToken(
  claims: Record<string, unknown>,
  opts: { key?: CryptoKey | Uint8Array; alg?: string; aud?: string | string[]; iss?: string; iat?: number } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: opts.alg || 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? 'https://accounts.google.com')
    .setAudience(opts.aud ?? GOOGLE_ID)
    .setIssuedAt(opts.iat ?? now)
    .setExpirationTime((opts.iat ?? now) + 3600)
    .sign((opts.key || privateKey) as CryptoKey);
}

async function startWeb(h: Harness, kind: 'signin' | 'link', provider = 'google', headers: Record<string, string> = {}) {
  const res = await h.call('POST', `/api/auth/identity/${kind}/start`, { provider }, headers);
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const url = new URL(res.json.url);
  return { url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, bind: res.json.bind as string };
}
const complete = (h: Harness, provider: string, body: Record<string, unknown>) =>
  h.call('POST', `/api/auth/identity/${provider}/complete`, body);

async function linkViaWeb(h: Harness, uid: string, sub: string, email?: string) {
  const flow = await startWeb(h, 'link', 'google', session(uid));
  const token = await idToken({ sub, nonce: flow.nonce, ...(email ? { email, email_verified: true } : {}) });
  const done = await complete(h, 'google', { state: flow.state, id_token: token, bind: flow.bind });
  assert.equal(done.status, 200);
  assert.equal(done.json.kind, 'link', JSON.stringify(done.json));
  assert.equal(done.json.redirect, '/account?idp=continue&provider=google&kind=link');
  return h.call('POST', '/api/auth/identity/link/confirm', { ticket: done.json.ticket }, session(uid));
}
async function signInViaWeb(h: Harness, sub: string, extraClaims: Record<string, unknown> = {}) {
  const flow = await startWeb(h, 'signin');
  const token = await idToken({ sub, nonce: flow.nonce, ...extraClaims });
  return complete(h, 'google', { state: flow.state, id_token: token, bind: flow.bind });
}

const ALICE = 'fb_alice';
const BOB = 'fb_bob';
const OWNER = 'fb_owner';

test('messages: every outcome has Arabic and English text; not-linked says «غير مربوط»; no English terms in Arabic', () => {
  for (const outcome of IDENTITY_OUTCOMES) {
    const ar = identityMessage(outcome, 'google', 'ar');
    assert.ok(ar.length > 5, outcome);
    assert.doesNotMatch(ar, /[A-Za-z]/, `Arabic copy has Latin letters: ${outcome}`);
    assert.ok(identityMessage(outcome, 'apple', 'en').length > 5, outcome);
  }
  assert.match(identityMessage('not-linked', 'google'), /غير مربوط/);
  assert.match(identityMessage('not-linked', 'apple'), /غير مربوط/);
});

test('providers: off until configured; malformed IDs are refused', () => {
  assert.deepEqual(providersFromEnv({}), {});
  assert.deepEqual(providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: 'not-a-client', IDENTITY_APPLE_SERVICES_ID: 'nodots' }), {});
  const set = providersFromEnv({ IDENTITY_GOOGLE_CLIENT_ID: GOOGLE_ID, IDENTITY_APPLE_SERVICES_ID: APPLE_ID });
  assert.equal(set.google?.responseType, 'id_token');
  assert.equal(set.apple?.responseType, 'code id_token');
  assert.equal(set.apple?.scope, '');
  assert.equal(set.apple?.extraParams.response_mode, 'fragment');
});

test('origins: exact allowlist; localhost only outside production', () => {
  assert.equal(identityOriginFor('wijaha.web.app', { production: true, env: {} }), 'https://wijaha.web.app');
  assert.equal(identityOriginFor('evil.example', { production: true, env: {} }), null);
  assert.equal(identityOriginFor('wijaha.web.app.evil.example', { production: true, env: {} }), null);
  assert.equal(identityOriginFor('localhost:3000', { production: true, env: {} }), null);
  assert.equal(identityOriginFor('localhost:3000', { production: false, env: {} }), 'http://localhost:3000');
  assert.equal(identityOriginFor('wijaha.firebaseapp.com', { production: true, env: {} }), null);
  assert.equal(
    identityOriginFor('wijaha.firebaseapp.com', { production: true, env: { IDENTITY_EXTRA_ORIGINS: 'https://wijaha.firebaseapp.com' } }),
    'https://wijaha.firebaseapp.com',
  );
});

test('route list is exact: nothing registered beyond IDENTITY_ROUTES', async () => {
  const h = await harness();
  try {
    const registered = new Set<string>();
    const stack = ((h.app as any).router ?? (h.app as any)._router).stack;
    for (const layer of stack) {
      if (!layer.route) continue;
      for (const method of Object.keys(layer.route.methods)) registered.add(`${method.toUpperCase()} ${layer.route.path}`);
    }
    assert.deepEqual([...registered].sort(), IDENTITY_ROUTES.map(([m, p]) => `${m} ${p}`).sort());
    for (const [method, path] of [
      ['POST', '/api/auth/identity/link'],
      ['GET', '/api/auth/identity/evil/return'],
      ['POST', '/api/auth/identity/evil/complete'],
      ['DELETE', '/api/auth/identity/links/evil'],
      ['POST', '/api/auth/identity/links/google'],
    ] as const) {
      const res = await h.call(method, path, method === 'GET' ? undefined : {});
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  } finally {
    await h.close();
  }
});

test('providers endpoint: on for configured providers on an allowed host; off on a foreign host and when unset', async () => {
  const h = await harness();
  try {
    assert.deepEqual((await h.call('GET', '/api/auth/identity/providers')).json, { apple: true, google: true });
    assert.deepEqual((await h.call('GET', '/api/auth/identity/providers', undefined, { 'x-forwarded-host': 'evil.example' })).json, {
      apple: false,
      google: false,
    });
  } finally {
    await h.close();
  }
  const prod = await harness({ production: true });
  try {
    assert.deepEqual((await prod.call('GET', '/api/auth/identity/providers')).json, { apple: false, google: false });
    assert.deepEqual((await prod.call('GET', '/api/auth/identity/providers', undefined, HOST)).json, { apple: true, google: true });
  } finally {
    await prod.close();
  }
  const none = await harness({ providers: {} });
  try {
    assert.deepEqual((await none.call('GET', '/api/auth/identity/providers')).json, { apple: false, google: false });
    const res = await none.call('POST', '/api/auth/identity/signin/start', { provider: 'google' });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'unavailable');
  } finally {
    await none.close();
  }
});

test('authorize URLs: Google id_token fragment; Apple code id_token fragment without scopes; exact return URL', async () => {
  const h = await harness();
  try {
    const g = await startWeb(h, 'signin', 'google', HOST);
    assert.equal(g.url.origin + g.url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
    assert.equal(g.url.searchParams.get('response_type'), 'id_token');
    assert.equal(g.url.searchParams.get('response_mode'), 'fragment');
    assert.equal(g.url.searchParams.get('client_id'), GOOGLE_ID);
    assert.equal(g.url.searchParams.get('redirect_uri'), 'https://wijaha.web.app/api/auth/identity/google/return');
    assert.match(g.state, /^[A-Za-z0-9_-]{43}$/);
    const a = await startWeb(h, 'signin', 'apple', HOST);
    assert.equal(a.url.origin + a.url.pathname, 'https://appleid.apple.com/auth/authorize');
    assert.equal(a.url.searchParams.get('response_type'), 'code id_token');
    assert.equal(a.url.searchParams.has('scope'), false);
    assert.equal(a.url.searchParams.get('redirect_uri'), 'https://wijaha.web.app/api/auth/identity/apple/return');
  } finally {
    await h.close();
  }
});

test('an identity that is not linked is refused as «غير مربوط» and creates nothing — even carrying the admin email', async () => {
  const h = await harness();
  h.addAccount(OWNER, { platformRole: 'platform_admin', email: ADMIN_EMAIL });
  try {
    const before = h.accounts.size;
    const res = await signInViaWeb(h, 'google-sub-stranger', { email: ADMIN_EMAIL, email_verified: true });
    assert.equal(res.status, 200);
    assert.equal(res.json.redirect, '/?idp=not-linked&provider=google');
    assert.equal(res.json.ticket, undefined);
    assert.equal(h.accounts.size, before);
    assert.equal(h.links.size, 0);
    assert.deepEqual(h.signIns, []);
    assert.equal(h.audits.at(-1)?.action, 'identity.signin_refused');
  } finally {
    await h.close();
  }
});

test('an IdP email equal to an admin address grants nothing: a linked regular account stays regular, and the allowlist ignores non-primary providers', async () => {
  const env = { PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL };
  /* the server allowlist: the admin email from any provider other than Google sign-in / the email link is ignored */
  assert.equal(isAllowlistedAdminToken({ uid: 'x', email: ADMIN_EMAIL, emailVerified: true, signInProvider: 'google.com' }, env), true);
  for (const provider of ['apple.com', 'oidc.apple', 'custom', 'anonymous', undefined])
    assert.equal(
      isAllowlistedAdminToken({ uid: 'x', email: ADMIN_EMAIL, emailVerified: true, signInProvider: provider }, env),
      false,
      String(provider),
    );
  const h = await harness();
  h.addAccount(ALICE);
  try {
    /* Alice links a Google identity whose verified email is the admin's address. */
    assert.equal((await linkViaWeb(h, ALICE, 'sub-alice', ADMIN_EMAIL)).json.outcome, 'linked');
    const done = await signInViaWeb(h, 'sub-alice', { email: ADMIN_EMAIL, email_verified: true });
    const redeemed = await h.call('POST', '/api/auth/identity/redeem', { ticket: done.json.ticket });
    assert.equal(redeemed.status, 200);
    /* The session is Alice's own; her role is read from her account and is unchanged. */
    assert.deepEqual(h.signIns, [ALICE]);
    assert.equal(h.accounts.get(ALICE)?.platformRole, 'user');
    assert.equal(h.accounts.get(OWNER), undefined);
    /* The stored label is masked; the raw email is never kept. */
    assert.equal(JSON.stringify([...h.links.values()]).includes(ADMIN_EMAIL), false);
  } finally {
    await h.close();
  }
});

test('token checks: foreign key, audience, issuer, nonce, HS256, stale, azp, alg:none are all refused', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    assert.equal((await linkViaWeb(h, ALICE, 'sub-a')).json.outcome, 'linked');
    const cases: Array<[string, (nonce: string) => Promise<string>]> = [
      ['foreign key', (nonce) => idToken({ sub: 'sub-a', nonce }, { key: other.privateKey })],
      ['audience', (nonce) => idToken({ sub: 'sub-a', nonce }, { aud: '999999-x.apps.googleusercontent.com' })],
      ['issuer', (nonce) => idToken({ sub: 'sub-a', nonce }, { iss: 'https://evil.example' })],
      ['nonce', () => idToken({ sub: 'sub-a', nonce: 'A'.repeat(43) })],
      [
        'hs256',
        (nonce) =>
          new SignJWT({ sub: 'sub-a', nonce })
            .setProtectedHeader({ alg: 'HS256' })
            .setIssuer('https://accounts.google.com')
            .setAudience(GOOGLE_ID)
            .setIssuedAt()
            .setExpirationTime('1h')
            .sign(randomBytes(32)),
      ],
      ['stale', (nonce) => idToken({ sub: 'sub-a', nonce }, { iat: Math.floor(Date.now() / 1000) - 3600 })],
      ['azp', (nonce) => idToken({ sub: 'sub-a', nonce, azp: 'other-client' })],
      ['multi-aud without azp', (nonce) => idToken({ sub: 'sub-a', nonce }, { aud: [GOOGLE_ID, 'other'] })],
    ];
    for (const [name, make] of cases) {
      const flow = await startWeb(h, 'signin');
      const res = await complete(h, 'google', { state: flow.state, id_token: await make(flow.nonce), bind: flow.bind });
      assert.equal(res.json.redirect, '/?idp=failed&provider=google', name);
      assert.equal(res.json.ticket, undefined, name);
    }
    const flow = await startWeb(h, 'signin');
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'sub-a', nonce: flow.nonce })).toString('base64url')}.`;
    assert.equal((await complete(h, 'google', { state: flow.state, id_token: unsigned, bind: flow.bind })).json.redirect, '/?idp=failed&provider=google');
    assert.deepEqual(h.signIns, []);
  } finally {
    await h.close();
  }
});

test('state is single-use and bound to the starting tab; cancelled and cross-provider returns complete nothing', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    await linkViaWeb(h, ALICE, 'sub-a');
    const flow = await startWeb(h, 'signin');
    const token = await idToken({ sub: 'sub-a', nonce: flow.nonce });
    assert.equal((await complete(h, 'google', { state: flow.state, id_token: token })).json.redirect, '/?idp=expired&provider=google');
    assert.equal((await complete(h, 'google', { state: flow.state, id_token: token, bind: flow.bind })).json.redirect, '/?idp=expired&provider=google');
    const flow2 = await startWeb(h, 'signin');
    const wrongBind = await complete(h, 'google', {
      state: flow2.state,
      id_token: await idToken({ sub: 'sub-a', nonce: flow2.nonce }),
      bind: 'B'.repeat(43),
    });
    assert.equal(wrongBind.json.redirect, '/?idp=expired&provider=google');
    const flow3 = await startWeb(h, 'signin', 'apple');
    assert.equal((await complete(h, 'google', { state: flow3.state, id_token: token, bind: flow3.bind })).json.redirect, '/?idp=expired&provider=google');
    const c = await startWeb(h, 'signin');
    assert.equal((await complete(h, 'google', { state: c.state, error: 'access_denied', bind: c.bind })).json.redirect, '/?idp=cancelled&provider=google');
    assert.deepEqual(h.signIns, []);
  } finally {
    await h.close();
  }
});

test('linked sign-in: the ticket redeems once into the normal WIJAHA session of the linked account', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    assert.equal((await linkViaWeb(h, ALICE, 'sub-a', 'aa.person@gmail.com')).json.outcome, 'linked');
    const done = await signInViaWeb(h, 'sub-a');
    assert.equal(done.json.redirect, '/?idp=continue&provider=google');
    const redeemed = await h.call('POST', '/api/auth/identity/redeem', { ticket: done.json.ticket });
    assert.equal(redeemed.status, 200);
    assert.equal(redeemed.json.session, `session-for-${ALICE}`);
    const replay = await h.call('POST', '/api/auth/identity/redeem', { ticket: done.json.ticket });
    assert.equal(replay.status, 400);
    assert.equal(replay.json.code, 'expired');
    const another = await signInViaWeb(h, 'sub-a');
    assert.equal((await h.call('POST', '/api/auth/identity/link/confirm', { ticket: another.json.ticket }, session(ALICE))).json.code, 'expired');
    const list = await h.call('GET', '/api/auth/identity/links', undefined, session(ALICE));
    assert.equal(list.json.links.length, 1);
    assert.equal(list.json.links[0].label, 'aa•••@gmail.com');
    assert.ok(list.json.links[0].lastUsedAt);
  } finally {
    await h.close();
  }
});

test('linking needs a fresh session of the owner; demo and privileged accounts cannot link', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  h.addAccount('demo:owner');
  h.addAccount(OWNER, { platformRole: 'platform_admin' });
  h.addAccount('fb_reviewer', { platformRole: 'senior_reviewer' });
  try {
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' })).json.code, 'session-ended');
    const stale = await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session(ALICE, IDENTITY_FRESH_LOGIN_MS + 1000));
    assert.equal(stale.status, 403);
    assert.equal(stale.json.code, 'reauth-required');
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session('demo:owner'))).json.code, 'demo');
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session(OWNER))).json.code, 'admin-excluded');
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session('fb_reviewer'))).json.code, 'admin-excluded');
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session('fb_missing'))).json.code, 'session-ended');
    const ok = await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session(ALICE));
    assert.equal(ok.status, 200);
    assert.ok(ok.json.url && ok.json.bind);
    const listStale = await h.call('GET', '/api/auth/identity/links', undefined, session(ALICE, IDENTITY_FRESH_LOGIN_MS + 1000));
    assert.equal(listStale.json.fresh, false);
    const listAdmin = await h.call('GET', '/api/auth/identity/links', undefined, session(OWNER));
    assert.equal(listAdmin.json.reason, 'admin-excluded');
    assert.equal(listAdmin.json.linkable, false);
    assert.equal((await h.call('GET', '/api/auth/identity/links', undefined, session('demo:owner'))).json.linkable, false);
    assert.equal((await h.call('GET', '/api/auth/identity/links', undefined, session('fb_reviewer'))).json.linkable, false);
    assert.equal((await h.call('GET', '/api/auth/identity/links', undefined, session(ALICE))).json.linkable, true);
  } finally {
    await h.close();
  }
});

test('link confirm: only the same account session; one identity → one account; one identity per provider', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  h.addAccount(BOB);
  try {
    const flow = await startWeb(h, 'link', 'google', session(ALICE));
    const done = await complete(h, 'google', { state: flow.state, id_token: await idToken({ sub: 'sub-1', nonce: flow.nonce }), bind: flow.bind });
    const hijack = await h.call('POST', '/api/auth/identity/link/confirm', { ticket: done.json.ticket }, session(BOB));
    assert.equal(hijack.status, 401);
    assert.equal(h.links.size, 0);
    assert.equal((await linkViaWeb(h, ALICE, 'sub-1')).json.outcome, 'linked');
    assert.equal((await linkViaWeb(h, ALICE, 'sub-1')).json.outcome, 'already-linked');
    const elsewhere = await linkViaWeb(h, BOB, 'sub-1');
    assert.equal(elsewhere.status, 409);
    assert.equal(elsewhere.json.outcome, 'linked-elsewhere');
    assert.equal((await linkViaWeb(h, ALICE, 'sub-2')).json.outcome, 'provider-taken');
    assert.equal(h.links.size, 1);
    assert.equal(h.links.get(linkId('google', subjectHash('google', 'sub-1')))!.userUid, ALICE);
  } finally {
    await h.close();
  }
});

test('revocation: account deletion drops links; pending tickets die; promotion to admin kills an old link', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    await linkViaWeb(h, ALICE, 'sub-1');
    const pending = await signInViaWeb(h, 'sub-1');
    assert.equal(await revokeIdentityLinks(h.store, ALICE), 1);
    h.accounts.get(ALICE)!.active = false;
    assert.equal((await h.call('POST', '/api/auth/identity/redeem', { ticket: pending.json.ticket })).json.code, 'not-linked');
    assert.equal((await signInViaWeb(h, 'sub-1')).json.redirect, '/?idp=not-linked&provider=google');
    /* a soft-deleted account cannot start a link either */
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session(ALICE))).json.code, 'inactive');
    h.accounts.get(ALICE)!.active = true;
    assert.equal((await linkViaWeb(h, ALICE, 'sub-1')).json.outcome, 'linked');
    /* the account becomes privileged later: its old link no longer signs in */
    h.accounts.get(ALICE)!.platformRole = 'platform_admin';
    assert.equal((await signInViaWeb(h, 'sub-1')).json.redirect, '/?idp=not-linked&provider=google');
    assert.deepEqual(h.signIns, []);
  } finally {
    await h.close();
  }
});

test('unlink removes the door', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    await linkViaWeb(h, ALICE, 'sub-1');
    assert.equal((await h.call('DELETE', '/api/auth/identity/links/google', undefined, session(ALICE))).json.outcome, 'unlinked');
    assert.equal((await h.call('DELETE', '/api/auth/identity/links/google', undefined, session(ALICE))).status, 404);
    assert.equal((await signInViaWeb(h, 'sub-1')).json.redirect, '/?idp=not-linked&provider=google');
    assert.equal((await h.call('DELETE', '/api/auth/identity/links/google')).status, 401);
  } finally {
    await h.close();
  }
});

test('iPhone app sheet: PKCE-bound tickets in the fragment of our https done URL', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    await linkViaWeb(h, ALICE, 'sub-1');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const sheetRun = async (sub = 'sub-1') => {
      assert.deepEqual((await h.call('POST', '/api/auth/identity/signin/start', { provider: 'google', native: { challenge } }, HOST)).json, { native: true });
      const s = await h.call('GET', `/api/auth/identity/app/start?challenge=${challenge}`, undefined, HOST);
      assert.equal(s.status, 200);
      assert.match(s.headers.get('content-security-policy') || '', /script-src 'self'/);
      assert.doesNotMatch(s.text, /<script>/);
      const b = /data-bind="([A-Za-z0-9_-]{43})"/.exec(s.text)![1];
      const u = new URL(/data-url="([^"]+)"/.exec(s.text)![1].replace(/&amp;/g, '&'));
      assert.equal(u.searchParams.get('redirect_uri'), 'https://wijaha.web.app/api/auth/identity/google/return');
      return complete(h, 'google', { state: u.searchParams.get('state'), id_token: await idToken({ sub, nonce: u.searchParams.get('nonce') }), bind: b });
    };
    assert.equal((await h.call('POST', '/api/auth/identity/signin/start', { provider: 'google', native: { challenge: 'short' } }, HOST)).json.code, 'expired');
    const done = await sheetRun();
    const m = /^https:\/\/wijaha\.web\.app\/app-handoff\/done#code=([A-Za-z0-9_-]{43})$/.exec(done.json.redirect);
    assert.ok(m, done.json.redirect);
    assert.equal(done.json.ticket, undefined);
    /* the intent is single-use */
    const again = await h.call('GET', `/api/auth/identity/app/start?challenge=${challenge}`, undefined, HOST);
    assert.equal(again.status, 302);
    assert.equal(again.headers.get('location'), 'https://wijaha.web.app/app-handoff/done#error=expired');
    /* without the verifier the code is useless (and is spent) */
    assert.equal((await h.call('POST', '/api/auth/identity/redeem', { ticket: m![1] })).json.code, 'expired');
    const wrong = /#code=(.+)$/.exec((await sheetRun()).json.redirect)![1];
    assert.equal((await h.call('POST', '/api/auth/identity/redeem', { ticket: wrong, verifier: randomBytes(32).toString('base64url') })).json.code, 'expired');
    const right = /#code=(.+)$/.exec((await sheetRun()).json.redirect)![1];
    const ok = await h.call('POST', '/api/auth/identity/redeem', { ticket: right, verifier });
    assert.equal(ok.status, 200);
    assert.deepEqual(h.signIns, [ALICE]);
    assert.equal((await sheetRun('stranger')).json.redirect, 'https://wijaha.web.app/app-handoff/done#error=not-linked');
  } finally {
    await h.close();
  }
});

test('iPhone app sheet linking: confirm needs the verifier and the same session', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const run = async () => {
      assert.deepEqual((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google', native: { challenge } }, session(ALICE))).json, { native: true });
      const s = await h.call('GET', `/api/auth/identity/app/start?challenge=${challenge}`);
      const b = /data-bind="([A-Za-z0-9_-]{43})"/.exec(s.text)![1];
      const u = new URL(/data-url="([^"]+)"/.exec(s.text)![1].replace(/&amp;/g, '&'));
      const d = await complete(h, 'google', { state: u.searchParams.get('state'), id_token: await idToken({ sub: 'sub-native', nonce: u.searchParams.get('nonce') }), bind: b });
      return /#code=(.+)$/.exec(d.json.redirect)![1];
    };
    assert.equal((await h.call('POST', '/api/auth/identity/link/confirm', { ticket: await run() }, session(ALICE))).json.code, 'expired');
    assert.equal(h.links.size, 0);
    const ok = await h.call('POST', '/api/auth/identity/link/confirm', { ticket: await run(), verifier }, session(ALICE));
    assert.equal(ok.json.outcome, 'linked');
  } finally {
    await h.close();
  }
});

test('pages: return and done pages load no inline script; the scripts never log or keep the token', async () => {
  const h = await harness();
  try {
    const ret = await h.call('GET', '/api/auth/identity/google/return');
    assert.equal(ret.status, 200);
    assert.equal(ret.headers.get('cache-control'), 'no-store');
    assert.match(ret.headers.get('content-security-policy') || '', /default-src 'none'; script-src 'self'/);
    assert.doesNotMatch(ret.text, /<script>/);
    const js = await h.call('GET', '/api/auth/identity/return.js');
    assert.match(js.text, /history\.replaceState/);
    assert.doesNotMatch(js.text, /console\./);
    assert.doesNotMatch(js.text, /localStorage/);
    const done = await h.call('GET', '/app-handoff/done');
    assert.equal(done.status, 200);
    assert.doesNotMatch(done.text, /<script/);
  } finally {
    await h.close();
  }
});

test('no token, sub, ticket or email ever reaches the logs or the audit trail', async () => {
  const h = await harness();
  h.addAccount(ALICE);
  try {
    const marker = 'sub-SECRET-marker-123';
    await linkViaWeb(h, ALICE, marker, 'secret.person@gmail.com');
    const flow = await startWeb(h, 'signin');
    const token = await idToken({ sub: marker, nonce: flow.nonce, email: 'secret.person@gmail.com', email_verified: true });
    const done = await complete(h, 'google', { state: flow.state, id_token: token, bind: flow.bind });
    await h.call('POST', '/api/auth/identity/redeem', { ticket: done.json.ticket });
    const badFlow = await startWeb(h, 'signin');
    const badToken = await idToken({ sub: marker, nonce: badFlow.nonce }, { key: other.privateKey });
    await complete(h, 'google', { state: badFlow.state, id_token: badToken, bind: badFlow.bind });
    const haystack = [...logged, ...h.audits.map((a) => JSON.stringify(a))].join('\n');
    for (const secret of [marker, token, badToken, done.json.ticket, flow.state, flow.nonce, flow.bind, 'secret.person@gmail.com', subjectHash('google', marker)]) {
      assert.equal(haystack.includes(secret), false, `leaked: ${String(secret).slice(0, 12)}…`);
    }
    const stored = JSON.stringify([...h.links.values()]);
    assert.equal(stored.includes(marker), false);
    assert.equal(stored.includes('secret.person@gmail.com'), false);
  } finally {
    await h.close();
  }
});

test('rate limits: each route has its own budget; exhausting one leaves the others open', async () => {
  const h = await harness({ limits: { ...unlimited(), signinStart: 2 } });
  try {
    for (let i = 0; i < 2; i += 1) assert.equal((await h.call('POST', '/api/auth/identity/signin/start', { provider: 'google' })).status, 200);
    const limited = await h.call('POST', '/api/auth/identity/signin/start', { provider: 'google' });
    assert.equal(limited.status, 429);
    assert.equal(limited.json.code, 'too-many');
    assert.equal((await h.call('GET', '/api/auth/identity/providers')).status, 200);
    assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' })).status, 401);
  } finally {
    await h.close();
  }
});

test('origin check: cross-site browser POSTs are refused; same-origin and allowlisted origins pass', async () => {
  const h = await harness({ production: true, env: { IDENTITY_EXTRA_ORIGINS: 'https://wijaha.firebaseapp.com' } });
  try {
    const post = (headers: Record<string, string>) =>
      h.call('POST', '/api/auth/identity/signin/start', { provider: 'google' }, { ...HOST, ...headers });
    assert.equal((await post({ 'sec-fetch-site': 'same-origin', origin: 'https://wijaha.web.app' })).status, 200);
    assert.equal((await post({ 'sec-fetch-site': 'same-site', origin: 'https://wijaha.firebaseapp.com' })).status, 200);
    assert.equal((await post({})).status, 200);
    assert.equal((await post({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal((await post({ origin: 'http://localhost:3000' })).status, 403);
    assert.equal((await post({ origin: 'null' })).status, 403);
    for (const [method, path] of [
      ['POST', '/api/auth/identity/google/complete'],
      ['POST', '/api/auth/identity/redeem'],
      ['POST', '/api/auth/identity/link/confirm'],
      ['POST', '/api/auth/identity/link/start'],
      ['DELETE', '/api/auth/identity/links/google'],
    ] as const) {
      const res = await h.call(method, path, method === 'DELETE' ? undefined : {}, { ...HOST, 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' });
      assert.equal(res.status, 403, `${method} ${path}`);
    }
  } finally {
    await h.close();
  }
});

test('platform admin from the server allowlist (uid or stored email) is not linkable even with role "user"', async () => {
  const env = { PLATFORM_ADMIN_UIDS: 'fb_root', PLATFORM_ADMIN_EMAILS: ADMIN_EMAIL };
  assert.equal(accountNotLinkable({ uid: 'fb_root', platformRole: 'user' }, env), 'admin');
  assert.equal(accountNotLinkable({ uid: 'fb_x', platformRole: 'user', email: ' Owner@Example.TEST ' }, env), 'admin');
  assert.equal(accountNotLinkable({ uid: 'fb_x', platformRole: 'platform_admin' }, {}), 'admin');
  assert.equal(accountNotLinkable({ uid: 'fb_x', platformRole: 'content_editor' }, {}), 'admin');
  assert.equal(accountNotLinkable({ uid: 'demo:x', platformRole: 'user' }, env), 'demo');
  assert.equal(accountNotLinkable({ uid: 'fb_x', platformRole: 'user', email: 'x@test.local' }, env), null);
  assert.equal(isAllowlistedAdminAccount({ uid: '', email: '' }, env), false);

  const h = await harness({ env });
  h.addAccount('fb_root');
  h.addAccount('fb_mail', { email: ADMIN_EMAIL });
  h.addAccount(ALICE);
  try {
    for (const uid of ['fb_root', 'fb_mail']) {
      const list = await h.call('GET', '/api/auth/identity/links', undefined, session(uid));
      assert.equal(list.json.linkable, false);
      assert.equal(list.json.reason, 'admin-excluded');
      assert.deepEqual(list.json.links, []);
      assert.equal((await h.call('POST', '/api/auth/identity/link/start', { provider: 'google' }, session(uid))).json.code, 'admin-excluded');
    }
    assert.equal((await h.call('GET', '/api/auth/identity/links', undefined, session(ALICE))).json.linkable, true);
  } finally {
    await h.close();
  }
});
