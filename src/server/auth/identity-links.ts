/**
 * ── «حسابٌ واحد»: ربط حساب أبل أو قوقل بحساب وجاهة القائم، والدخول به ─────────────
 *
 * حساب وجاهة يُنشأ كما هو اليوم (الدخول بقوقل عبر Firebase أو برابط البريد)، ولا يتغيّر ذلك.
 * حساب أبل أو قوقل **يُربط** بحسابٍ موجود بيد صاحبه وهو داخل، ثم يصير باباً آخر إلى الحساب
 * نفسه: الدور والصلاحيات تُقرأ من حساب وجاهة لا من أبل أو قوقل. هويةٌ غير مربوطة تُرفض بـ«غير مربوط»
 * ولا تُنشئ حساباً أبداً.
 *
 *   ما يُعرض في شاشة الدخول:    GET    /api/auth/identity/providers
 *   الدخول (بلا جلسة):          POST   /api/auth/identity/signin/start      {provider, native?}
 *   الربط (بجلسة طازجة):        POST   /api/auth/identity/link/start        {provider, native?}
 *   ورقة التطبيق (iPhone):      GET    /api/auth/identity/app/start?challenge=…
 *   العودة من أبل أو قوقل:      GET    /api/auth/identity/:provider/return   (صفحة تقرأ «#» ثم ترسله)
 *                                POST   /api/auth/identity/:provider/complete {state, id_token, bind}
 *   إكمال الدخول:               POST   /api/auth/identity/redeem            {ticket, verifier?}
 *   إكمال الربط (بجلسة):        POST   /api/auth/identity/link/confirm      {ticket, verifier?}
 *   حساباتي المربوطة:           GET    /api/auth/identity/links
 *   إلغاء الربط:                DELETE /api/auth/identity/links/:provider
 *   نهاية ورقة التطبيق:         GET    /app-handoff/done
 *
 * القرارات:
 *  - لماذا لا Firebase Auth للربط: وجاهة تصدر جلساتها بنفسها (auth_sessions في PostgreSQL)، وصلاحية المشرف
 *    كانت تُمنح من بريد رمز Firebase. ربط مزوّدٍ داخل Firebase كان سيجعل بريداً يؤكّده مزوّدٌ جديد يمرّ
 *    بذلك الطريق. هنا يُتحقق من رمز الهوية بمكتبة jose على مفاتيح المزوّد المعلنة، ولا يمرّ بـFirebase ولا
 *    بقائمة المشرفين، ثم تُصدر جلسة وجاهة العادية للحساب المربوط.
 *  - OpenID Connect بلا سرّ عميل: رمز الهوية يعود في «#» (قوقل response_type=id_token، وأبل «code id_token»
 *    بلا نطاقات مع response_mode=fragment). لا سرّ ولا رمز وصول ولا تجديد. الـcode الذي ترسله أبل لا يُبدَّل.
 *  - رمز الهوية: RS256 وحده، المُصدِر، المستلم (معرّف عميلنا)، azp، عمر أقصى 15 دقيقة، والـnonce بمقارنة
 *    ثابتة الزمن، ثم يُرمى: لا يُحفظ ولا يُسجَّل.
 *  - الهوية تُعرف بـsha256(provider|sub) وحده، **لا بالبريد أبداً**: بريد أبل أو قوقل لا يُطابَق مع أي حساب،
 *    فبريدٌ يطابق بريد المشرف لا يفتح شيئاً. وحسابات المشرفين وحسابات العرض لا تُربط أصلاً، وربطٌ قديمٌ لحسابٍ
 *    صار مشرفاً يُرفض عند الدخول.
 *  - Firebase Hosting يحذف كل الكعكات إلا `__session`، فالحالة (state) والـnonce عشوائيان لمرة واحدة وعشر
 *    دقائق، ومربوطان بسرٍّ (bind) يحفظه التبويب الذي بدأ في sessionStorage.
 *  - نتيجة الإكمال «تذكرة» لمرة واحدة ودقيقتين: الدخول يُصرف من الصفحة، والربط يُؤكَّد بجلسة الحساب نفسه.
 *    في التطبيق تُربط التذكرة بتحدّي PKCE لا يملك verifier له إلا الصفحة التي بدأت.
 *  - وجاهة بلا كلمات مرور، فالربط يطلب جلسةً بدأت قبل أقل من عشر دقائق (دخولاً حديثاً)؛ وإلا «أعد الدخول».
 *  - هويةٌ واحدة لحسابٍ واحد، وهويةٌ واحدة لكل مزوّد في الحساب: يفرضهما المفتاح الأساسي والقيد الفريد
 *    في جدول identity_links، فلا سباق بين نسختين.
 *  - حذف الحساب يُسقط كل ربطٍ له (ولا توجد في وجاهة كلمة مرور تُغيَّر أو يُعاد تعيينها).
 *  - الحالة العابرة (التدفّقات والتذاكر) في ذاكرة العملية: خدمة wijaha تعمل بنسخة واحدة (max 1).
 *  - بلا ضبطٍ (IDENTITY_GOOGLE_CLIENT_ID / IDENTITY_APPLE_SERVICES_ID) لا زرّ ولا مسار يعمل.
 */
import type { Express, NextFunction, Request, RequestHandler, Response } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { isAllowlistedAdminAccount } from './admin-allowlist.ts';
import {
  IDENTITY_APP_DONE_PATH,
  IDENTITY_BIND_STORAGE_KEY,
  IDENTITY_PROVIDERS,
  IDENTITY_TICKET_STORAGE_KEY,
  IDENTITY_TOKEN_PATTERN,
  IDENTITY_VERIFIER_PATTERN,
  isIdentityProvider,
  type IdentityOutcome,
  type IdentityProvider,
} from '../../shared/linked-sign-in.ts';

export const IDENTITY_FLOW_TTL_MS = 10 * 60 * 1000;
export const IDENTITY_TICKET_TTL_MS = 2 * 60 * 1000;
/** الربط يطلب جلسةً بدأت قبل أقل من هذا. */
export const IDENTITY_FRESH_LOGIN_MS = 10 * 60 * 1000;
/** سقف ما يُحفظ في الذاكرة من التدفقات والتذاكر. */
const MAX_TRANSIENT = 5000;

const TOKEN = IDENTITY_TOKEN_PATTERN;
const VERIFIER = IDENTITY_VERIFIER_PATTERN;
const ID_TOKEN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const SUBJECT = /^[\x21-\x7e]{1,255}$/;

/* ── المزوّدان ───────────────────────────────────────────────────────────────── */
export type ProviderConfig = {
  id: IdentityProvider;
  clientId: string;
  authorizeUrl: string;
  jwksUrl: string;
  issuers: string[];
  responseType: string;
  scope: string;
  extraParams: Record<string, string>;
  /** للاختبار وحده: مفاتيح محلية بدل مفاتيح المزوّد المعلنة. */
  keys?: JWTVerifyGetKey;
};
export type ProviderSet = Partial<Record<IdentityProvider, ProviderConfig>>;

const GOOGLE_CLIENT_ID = /^[0-9]{6,}-[a-z0-9]+\.apps\.googleusercontent\.com$/;
const APPLE_SERVICES_ID = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const warned = new Set<string>();
const warnOnce = (key: string, text: string) => {
  if (!warned.has(key)) {
    warned.add(key);
    console.warn(`[identity] ${text}`);
  }
};

/** المزوّدان من متغيّرات الخادم. ناقصٌ أو مشوّهٌ لا يُشغَّل (ويُنبَّه مرةً، بلا القيمة). */
export function providersFromEnv(env: Record<string, string | undefined> = process.env): ProviderSet {
  const set: ProviderSet = {};
  const googleId = String(env.IDENTITY_GOOGLE_CLIENT_ID || '').trim();
  if (googleId) {
    if (GOOGLE_CLIENT_ID.test(googleId)) {
      set.google = {
        id: 'google',
        clientId: googleId,
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
        issuers: ['https://accounts.google.com', 'accounts.google.com'],
        responseType: 'id_token',
        scope: 'openid email',
        extraParams: { response_mode: 'fragment', prompt: 'select_account' },
      };
    } else warnOnce('google', 'IDENTITY_GOOGLE_CLIENT_ID is not a web client ID: Google sign-in stays off.');
  }
  const servicesId = String(env.IDENTITY_APPLE_SERVICES_ID || '').trim();
  if (servicesId) {
    if (APPLE_SERVICES_ID.test(servicesId)) {
      set.apple = {
        id: 'apple',
        clientId: servicesId,
        authorizeUrl: 'https://appleid.apple.com/auth/authorize',
        jwksUrl: 'https://appleid.apple.com/auth/keys',
        issuers: ['https://appleid.apple.com'],
        responseType: 'code id_token',
        scope: '',
        extraParams: { response_mode: 'fragment' },
      };
    } else warnOnce('apple', 'IDENTITY_APPLE_SERVICES_ID is not a Services ID: Apple sign-in stays off.');
  }
  return set;
}

/* ── العنوان الذي يُقبل عليه الرجوع ────────────────────────────────────────────── */
export const IDENTITY_OFFICIAL_ORIGINS = ['https://wijaha.web.app'];

/** المضيف كما رآه المتصفح: Firebase Hosting يمرّره في X-Forwarded-Host، والتشغيل المحلي في Host. */
export function requestHost(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  return (forwarded || String(req.get('host') || '')).trim().toLowerCase();
}

/** أصل العنوان المسجَّل عند أبل وقوقل لهذا الطلب، أو null. رابط الرجوع يُبنى منه حرفياً. */
export function identityOriginFor(
  hostHeader: string,
  options: { production: boolean; env?: Record<string, string | undefined> },
): string | null {
  const host = String(hostHeader || '').trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(host)) return null;
  const hostname = host.replace(/:\d{1,5}$/, '');
  const env = options.env || process.env;
  const candidate = `https://${host}`;
  if (IDENTITY_OFFICIAL_ORIGINS.includes(candidate)) return candidate;
  const extra = String(env.IDENTITY_EXTRA_ORIGINS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase().replace(/\/$/, ''))
    .filter((item) => /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(item));
  if (extra.includes(candidate)) return candidate;
  /* التطوير المحلي وحده: لا يُقبل localhost على خادمٍ منشور. */
  if (!options.production && (hostname === 'localhost' || hostname === '127.0.0.1')) return `http://${host}`;
  return null;
}
export const identityReturnUrl = (origin: string, provider: IdentityProvider) =>
  `${origin}/api/auth/identity/${provider}/return`;

/* ── الحساب والمخزن (يحقنهما server.ts) ──────────────────────────────────────── */
export type IdentityAccount = {
  uid: string;
  /** false: الحساب محذوف (ينتظر الإزالة). */
  active: boolean;
  /**
   * null: يُربط. وإلا سبب المنع: حسابات المشرفين ("admin") وحسابات العرض ("demo") لا تُربط أبداً،
   * وأي ربطٍ قديمٍ لها ساقطٌ عند الدخول.
   */
  notLinkable: 'admin' | 'demo' | null;
};

/**
 * Who may never link (server.ts wires this into findAccount): demo accounts, any privileged platform
 * role (admin, reviewers, editors, experts), and the platform admin from the server allowlist
 * (PLATFORM_ADMIN_UIDS, or PLATFORM_ADMIN_EMAILS against the stored account email) even before the
 * row's role has been promoted.
 */
export function accountNotLinkable(
  account: { uid: string; platformRole: string | null | undefined; email?: string | null },
  env: Record<string, string | undefined> = process.env,
): 'admin' | 'demo' | null {
  if (account.uid.startsWith('demo:')) return 'demo';
  if ((account.platformRole || 'user') !== 'user') return 'admin';
  if (isAllowlistedAdminAccount(account, env)) return 'admin';
  return null;
}

export type IdentityLinkRecord = {
  /** `<provider>.<sha256(provider|sub)>`: لا معرّف خام ولا بريد. */
  id: string;
  provider: IdentityProvider;
  subHash: string;
  userUid: string;
  /** اسمٌ مقنّع للعرض لصاحب الحساب وحده (مثل «ab•••@gmail.com» أو «حساب أبل»). */
  label: string;
  linkedAt: Date;
  lastUsedAt: Date | null;
};

/** المخزن الدائم (جدول identity_links). القيد الفريد (user_uid, provider) والمفتاح id يمنعان التكرار. */
export type IdentityStore = {
  getLink(id: string): Promise<IdentityLinkRecord | null>;
  linksFor(uid: string): Promise<IdentityLinkRecord[]>;
  /** 'conflict' إن وُجد id نفسه أو ربطٌ آخر للمزوّد نفسه في الحساب. */
  insertLink(record: IdentityLinkRecord): Promise<'inserted' | 'conflict'>;
  deleteLink(id: string): Promise<boolean>;
  deleteLinksFor(uid: string, provider?: IdentityProvider): Promise<number>;
  touch(id: string, at: Date): Promise<void>;
};

export type SessionInfo = { uid: string; issuedAtMs: number };

export type AuditEntry = {
  uid: string | null;
  provider: IdentityProvider;
  /** فعلٌ قصير بلا معرّف ولا رمز ولا بريد، مثل identity.link أو identity.signin_refused. */
  action: string;
  reason?: string;
};

export type IdentityRateLimits = {
  providers: number;
  signinStart: number;
  linkStart: number;
  appStart: number;
  returnPage: number;
  complete: number;
  redeem: number;
  linkConfirm: number;
  links: number;
  unlink: number;
};
/** في الدقيقة لكل IP ولكل مسار. الرموز 256 بت ولمرة واحدة، فالحدّ للإغراق لا للتخمين. */
export const IDENTITY_RATE_LIMITS: IdentityRateLimits = {
  providers: 600,
  signinStart: 120,
  linkStart: 60,
  appStart: 120,
  returnPage: 300,
  complete: 300,
  redeem: 60,
  linkConfirm: 60,
  links: 600,
  unlink: 60,
};

export type IdentityDeps = {
  store: IdentityStore;
  production: boolean;
  /** جلسة وجاهة (الكعكة) في الطلب، أو null. رمز Bearer لا يكفي للربط. */
  sessionOf(req: Request): Promise<SessionInfo | null>;
  findAccount(uid: string): Promise<IdentityAccount | null>;
  /** يصدر جلسة وجاهة العادية للحساب ويرجع ما يُرسل للصفحة. */
  signIn(req: Request, res: Response, uid: string, provider: IdentityProvider): Promise<Record<string, unknown>>;
  audit(req: Request, entry: AuditEntry): void | Promise<void>;
  /** للاختبار وحده. */
  providers?: ProviderSet;
  env?: Record<string, string | undefined>;
  now?: () => number;
  limits?: Partial<IdentityRateLimits>;
};

/* ── أدوات ────────────────────────────────────────────────────────────────────── */
const sha256hex = (text: string) => createHash('sha256').update(text).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
export const pkceChallenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
const sameText = (a: string, b: string) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};
export const subjectHash = (provider: IdentityProvider, sub: string) => sha256hex(`${provider}|${sub}`);
export const linkId = (provider: IdentityProvider, subHash: string) => `${provider}.${subHash}`;
const noStore = (res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
};

/* ── التحقق من رمز الهوية ──────────────────────────────────────────────────────── */
class IdentityFailure extends Error {}
const jwksCache = new Map<string, JWTVerifyGetKey>();
const keysFor = (provider: ProviderConfig): JWTVerifyGetKey => {
  if (provider.keys) return provider.keys;
  let set = jwksCache.get(provider.jwksUrl);
  if (!set) {
    set = createRemoteJWKSet(new URL(provider.jwksUrl), {
      timeoutDuration: 5000,
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
    });
    jwksCache.set(provider.jwksUrl, set);
  }
  return set;
};

/** يفحص رمز الهوية. يرجع sub والبريد (إن وُثّق، لاسم العرض المقنّع وحده؛ لا يُستعمل لأي قرار). */
export async function verifyIdentityToken(
  provider: ProviderConfig,
  idToken: string,
  nonce: string,
): Promise<{ sub: string; email?: string }> {
  const { payload } = await jwtVerify(idToken, keysFor(provider), {
    issuer: provider.issuers,
    audience: provider.clientId,
    algorithms: ['RS256'],
    clockTolerance: 60,
    maxTokenAge: '15m',
    requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
  });
  if (typeof payload.nonce !== 'string' || !sameText(payload.nonce, nonce)) throw new IdentityFailure('nonce');
  if (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== provider.clientId)
    throw new IdentityFailure('azp');
  if (payload.azp !== undefined && payload.azp !== provider.clientId) throw new IdentityFailure('azp');
  if (typeof payload.sub !== 'string' || !SUBJECT.test(payload.sub)) throw new IdentityFailure('sub');
  const verified = payload.email_verified === true || payload.email_verified === 'true';
  return { sub: payload.sub, ...(typeof payload.email === 'string' && verified ? { email: payload.email } : {}) };
}

/** اسمٌ يميّز الحساب المربوط لصاحبه: بريد قوقل مقنّعاً، أو اسم المزوّد. */
export function labelFor(provider: IdentityProvider, email?: string): string {
  if (provider === 'google' && email) {
    const at = email.lastIndexOf('@');
    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (at > 0 && domain)
      return `${local.slice(0, 2)}•••@${domain}`.replace(/[\u0000-\u001f\u007f<>"'&]/g, '').slice(0, 80);
  }
  return '';
}

/* ── الحالة العابرة (في الذاكرة، لمرة واحدة) ──────────────────────────────────── */
type Flow = {
  kind: 'signin' | 'link';
  provider: IdentityProvider;
  nonce: string;
  bindHash: string;
  origin: string;
  uid?: string;
  native?: { challenge: string };
  expiresAt: number;
};
type Intent = { kind: 'signin' | 'link'; provider: IdentityProvider; uid?: string; expiresAt: number };
type Ticket = {
  kind: 'signin' | 'link';
  provider: IdentityProvider;
  subHash: string;
  label: string;
  uid: string;
  linkId?: string;
  challenge?: string;
  expiresAt: number;
};

class OnceMap<T extends { expiresAt: number }> {
  private map = new Map<string, T>();
  constructor(private now: () => number) {}
  put(key: string, value: T): boolean {
    this.sweep();
    if (this.map.size >= MAX_TRANSIENT) return false;
    this.map.set(key, value);
    return true;
  }
  /** يأخذ القيمة ويمحوها في الخطوة نفسها: لمرة واحدة، ضمن مهلتها. */
  take(key: string): T | null {
    const value = this.map.get(key);
    if (!value) return null;
    this.map.delete(key);
    return value.expiresAt > this.now() ? value : null;
  }
  sweep() {
    const now = this.now();
    for (const [key, value] of this.map) if (value.expiresAt <= now) this.map.delete(key);
  }
  get size() {
    return this.map.size;
  }
}

/* ── صفحات صغيرة (سكربتٌ من الموقع نفسه، بلا سكربتٍ مضمَّن) ───────────────────── */
const PAGE_HEAD = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="referrer" content="no-referrer"><title>وجاهة</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:17px system-ui,sans-serif;text-align:center;padding:24px}</style></head>`;
const RETURN_PAGE = `${PAGE_HEAD}<body><p>جارٍ إكمال الدخول…</p><script src="/api/auth/identity/return.js"></script></body></html>`;
const DONE_PAGE = `${PAGE_HEAD}<body><p>انتهت هذه الخطوة. ارجع إلى تطبيق وجاهة على جهازك، وأعد المحاولة منه إن لزم.</p></body></html>`;
const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const startPage = (bind: string, url: string) =>
  `${PAGE_HEAD}<body><p id="idp" data-bind="${escapeAttr(bind)}" data-url="${escapeAttr(url)}">جارٍ فتح صفحة الدخول…</p><script src="/api/auth/identity/start.js"></script></body></html>`;
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** صفحة البدء في ورقة التطبيق: تحفظ سرّ الربط في التبويب ثم تذهب إلى المزوّد. */
const START_SCRIPT = `(function(){var e=document.getElementById("idp");var b=e&&e.getAttribute("data-bind")||"";var u=e&&e.getAttribute("data-url")||"";if(!/^[A-Za-z0-9_-]{43}$/.test(b)||!/^https:\\/\\/(accounts\\.google\\.com|appleid\\.apple\\.com)\\//.test(u)){location.replace("/?idp=failed");return}try{sessionStorage.setItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)},b)}catch(x){}location.replace(u)})();`;

/** صفحة الرجوع: تقرأ «#» وتمحوه، ترسل الرمز مع سرّ الربط، وتحفظ التذكرة في التبويب لا في العنوان. */
const RETURN_SCRIPT = `(function(){var h=location.hash.slice(1);history.replaceState(null,"",location.pathname);var p=new URLSearchParams(h);var m=/^\\/api\\/auth\\/identity\\/(google|apple)\\/return$/.exec(location.pathname);if(!m){location.replace("/?idp=failed");return}var b="";try{b=sessionStorage.getItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)})||"";sessionStorage.removeItem(${JSON.stringify(IDENTITY_BIND_STORAGE_KEY)})}catch(x){}var body={state:p.get("state")||"",id_token:p.get("id_token")||"",error:p.get("error")||"",bind:b};fetch("/api/auth/identity/"+m[1]+"/complete",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(j){if(j&&j.ticket){try{sessionStorage.setItem(${JSON.stringify(IDENTITY_TICKET_STORAGE_KEY)},JSON.stringify({ticket:j.ticket,kind:j.kind,provider:m[1]}))}catch(x){}}var r=j&&typeof j.redirect==="string"?j.redirect:"";var ok=(r.charAt(0)==="/"&&r.charAt(1)!=="/")||r.indexOf(location.origin+${JSON.stringify(IDENTITY_APP_DONE_PATH + '#')})===0;location.replace(ok?r:"/?idp=failed&provider="+m[1])}).catch(function(){location.replace("/?idp=failed&provider="+m[1])})})();`;

/* ── المسارات ──────────────────────────────────────────────────────────────────── */
/** القائمة الحرفية للمسارات. الاختبار يقارنها بما سُجّل فعلاً. */
export const IDENTITY_ROUTES: ReadonlyArray<readonly [string, string]> = [
  ['GET', '/api/auth/identity/providers'],
  ['POST', '/api/auth/identity/signin/start'],
  ['POST', '/api/auth/identity/link/start'],
  ['GET', '/api/auth/identity/app/start'],
  ['GET', '/api/auth/identity/start.js'],
  ['GET', '/api/auth/identity/return.js'],
  ['GET', '/api/auth/identity/:provider/return'],
  ['POST', '/api/auth/identity/:provider/complete'],
  ['POST', '/api/auth/identity/redeem'],
  ['POST', '/api/auth/identity/link/confirm'],
  ['GET', '/api/auth/identity/links'],
  ['DELETE', '/api/auth/identity/links/:provider'],
  ['GET', IDENTITY_APP_DONE_PATH],
];

export type IdentityRuntime = {
  providers: ProviderSet;
  transientCounts(): { flows: number; intents: number; tickets: number };
};

export function registerIdentityLinkRoutes(app: Express, deps: IdentityDeps): IdentityRuntime {
  const providers = deps.providers ?? providersFromEnv(deps.env);
  const now = deps.now ?? (() => Date.now());
  const flows = new OnceMap<Flow>(now);
  const intents = new OnceMap<Intent>(now);
  const tickets = new OnceMap<Ticket>(now);

  /* حدٌّ مستقل لكل مسار، في الدقيقة لكل IP (نافذة ثابتة في الذاكرة؛ الخدمة نسخة واحدة). */
  const limits: IdentityRateLimits = { ...IDENTITY_RATE_LIMITS, ...(deps.limits || {}) };
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const limiter =
    (key: keyof IdentityRateLimits): RequestHandler =>
    (req, res, next) => {
      const at = now();
      if (buckets.size > MAX_TRANSIENT * 4) for (const [k, v] of buckets) if (v.resetAt <= at) buckets.delete(k);
      const id = `${key}|${req.ip || ''}`;
      const bucket = buckets.get(id);
      if (!bucket || bucket.resetAt <= at) buckets.set(id, { count: 1, resetAt: at + 60_000 });
      else if (++bucket.count > limits[key]) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - at) / 1000))));
        return refuse(res, 429, 'too-many');
      }
      next();
    };

  const originOf = (req: Request) =>
    identityOriginFor(requestHost(req), { production: deps.production, env: deps.env });
  /** طلبات POST/DELETE من الصفحة نفسها فقط (Sec-Fetch-Site وOrigin). */
  const sameOriginOnly: RequestHandler = (req, res, next) => {
    const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    const origin = String(req.headers.origin || '').trim().toLowerCase().replace(/\/$/, '');
    const allowedOrigin = (value: string) => {
      const match = /^(https?):\/\/([a-z0-9.-]+(?::\d{1,5})?)$/.exec(value);
      if (!match) return false;
      return identityOriginFor(match[2], { production: deps.production, env: deps.env }) === value;
    };
    const originOk = origin && origin !== 'null' ? allowedOrigin(origin) : false;
    if (origin && !originOk) return refuse(res, 403, 'failed');
    if (site && site !== 'same-origin' && site !== 'none' && !originOk) return refuse(res, 403, 'failed');
    next();
  };
  const enabled = (req: Request): Record<IdentityProvider, boolean> => {
    const on = Boolean(originOf(req));
    return { apple: on && Boolean(providers.apple), google: on && Boolean(providers.google) };
  };
  function refuse(res: Response, status: number, outcome: IdentityOutcome, provider?: IdentityProvider | null) {
    res.status(status).json({ code: outcome, ...(provider ? { provider } : {}) });
  }
  const audit = async (req: Request, entry: AuditEntry) => {
    try {
      await deps.audit(req, entry);
    } catch {
      console.error('[identity] audit write failed');
    }
  };
  const context = (req: Request, res: Response): { origin: string; provider: ProviderConfig } | null => {
    const requested = req.body?.provider;
    const provider = isIdentityProvider(requested) ? providers[requested] : undefined;
    const origin = originOf(req);
    if (!provider || !origin) {
      refuse(res, 400, 'unavailable', isIdentityProvider(requested) ? requested : null);
      return null;
    }
    return { origin, provider };
  };
  /** تحدّي التطبيق (sha256 لـverifier عند الصفحة)، أو "" للمتصفح، أو null لتحدٍّ مشوّه. */
  const nativeChallenge = (body: any): string | null => {
    if (body?.native === undefined) return '';
    const challenge = String(body?.native?.challenge || '');
    return TOKEN.test(challenge) ? challenge : null;
  };
  /** الحساب صالحٌ للربط وللدخول بربط: موجود، غير محذوف، وليس مشرفاً ولا حساب عرض. */
  const linkableOutcome = (account: IdentityAccount | null): IdentityOutcome | null => {
    if (!account) return 'session-ended';
    if (account.notLinkable === 'admin') return 'admin-excluded';
    if (account.notLinkable === 'demo') return 'demo';
    if (!account.active) return 'inactive';
    return null;
  };
  /** الربط قائم إن كان حسابه موجوداً وقابلاً للربط الآن. */
  const liveAccount = async (link: IdentityLinkRecord | null): Promise<IdentityAccount | null> => {
    if (!link) return null;
    const account = await deps.findAccount(link.userUid);
    return account && account.notLinkable === null ? account : null;
  };

  const startFlow = (
    provider: ProviderConfig,
    origin: string,
    fields: Pick<Flow, 'kind' | 'uid' | 'native'>,
  ): { url: string; bind: string } | null => {
    const state = newToken();
    const nonce = newToken();
    const bind = newToken();
    const flow: Flow = {
      ...fields,
      provider: provider.id,
      nonce,
      bindHash: sha256hex(bind),
      origin,
      expiresAt: now() + IDENTITY_FLOW_TTL_MS,
    };
    if (!flows.put(sha256hex(state), flow)) return null;
    const url = new URL(provider.authorizeUrl);
    const params: Record<string, string> = {
      client_id: provider.clientId,
      redirect_uri: identityReturnUrl(origin, provider.id),
      response_type: provider.responseType,
      state,
      nonce,
      ...(provider.scope ? { scope: provider.scope } : {}),
      ...provider.extraParams,
    };
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    return { url: url.toString(), bind };
  };

  /* الدخول يعود إلى الرئيسية، والربط إلى صفحة الحساب حيث بدأ. */
  const webTarget = (outcome: IdentityOutcome, provider: string, kind?: 'signin' | 'link') =>
    `${kind === 'link' ? '/account' : '/'}?${new URLSearchParams({
      idp: outcome,
      ...(isIdentityProvider(provider) ? { provider } : {}),
      ...(kind === 'link' ? { kind } : {}),
    }).toString()}`;
  /* النتيجة في «#»: رمز الإكمال لا يصل خادماً ولا سجلّ وصول. */
  const appTarget = (origin: string, result: string) => `${origin}${IDENTITY_APP_DONE_PATH}#${result}`;

  const complete = async (req: Request): Promise<{ redirect: string; ticket?: string; kind?: 'signin' | 'link' }> => {
    const providerId = String(req.params.provider || '');
    const provider = isIdentityProvider(providerId) ? providers[providerId] : undefined;
    const state = String(req.body?.state || '');
    const bind = String(req.body?.bind || '');
    if (!provider || !TOKEN.test(state)) return { redirect: webTarget('expired', providerId) };
    const flow = flows.take(sha256hex(state));
    if (!flow || flow.provider !== provider.id) return { redirect: webTarget('expired', providerId) };
    const finish = (outcome: IdentityOutcome) =>
      flow.native
        ? { redirect: appTarget(flow.origin, `error=${outcome}`) }
        : { redirect: webTarget(outcome, provider.id, flow.kind) };
    /* التبويب الذي بدأ وحده يُكمل. */
    if (!TOKEN.test(bind) || !sameText(sha256hex(bind), flow.bindHash)) {
      console.warn('[identity] return without the browser binding of its flow; refused.');
      return finish('expired');
    }
    if (req.body?.error) return finish('cancelled');
    const idToken = String(req.body?.id_token || '');
    if (idToken.length > 8192 || !ID_TOKEN.test(idToken)) return finish('failed');
    let sub: string;
    let email: string | undefined;
    try {
      ({ sub, email } = await verifyIdentityToken(provider, idToken, flow.nonce));
    } catch (error) {
      const reason =
        error instanceof IdentityFailure ? error.message : String((error as { code?: string })?.code || 'verification failed');
      console.warn(`[identity] ${provider.id} token refused: ${reason}`);
      await audit(req, {
        uid: flow.uid ?? null,
        provider: provider.id,
        action: flow.kind === 'link' ? 'identity.link_refused' : 'identity.signin_refused',
        reason: 'token',
      });
      return finish('failed');
    }
    const subHash = subjectHash(provider.id, sub);
    const label = labelFor(provider.id, email);
    const ticketCode = newToken();

    if (flow.kind === 'signin') {
      const id = linkId(provider.id, subHash);
      const link = await deps.store.getLink(id);
      const account = await liveAccount(link);
      /* لا ربط: «غير مربوط»، ولا يُنشأ حساب، ولا يُنظر في البريد. */
      if (!link || !account) {
        await audit(req, { uid: null, provider: provider.id, action: 'identity.signin_refused', reason: 'not-linked' });
        return finish('not-linked');
      }
      if (!account.active) {
        await audit(req, { uid: link.userUid, provider: provider.id, action: 'identity.signin_refused', reason: 'inactive' });
        return finish('inactive');
      }
      const ticket: Ticket = {
        kind: 'signin',
        provider: provider.id,
        subHash,
        label,
        uid: link.userUid,
        linkId: id,
        ...(flow.native ? { challenge: flow.native.challenge } : {}),
        expiresAt: now() + IDENTITY_TICKET_TTL_MS,
      };
      if (!tickets.put(sha256hex(ticketCode), ticket)) return finish('too-many');
      return flow.native
        ? { redirect: appTarget(flow.origin, `code=${ticketCode}`) }
        : { redirect: webTarget('continue', provider.id), ticket: ticketCode, kind: 'signin' };
    }

    if (!flow.uid) return finish('session-ended');
    const ticket: Ticket = {
      kind: 'link',
      provider: provider.id,
      subHash,
      label,
      uid: flow.uid,
      ...(flow.native ? { challenge: flow.native.challenge } : {}),
      expiresAt: now() + IDENTITY_TICKET_TTL_MS,
    };
    if (!tickets.put(sha256hex(ticketCode), ticket)) return finish('too-many');
    return flow.native
      ? { redirect: appTarget(flow.origin, `code=${ticketCode}`) }
      : { redirect: webTarget('continue', provider.id, 'link'), ticket: ticketCode, kind: 'link' };
  };

  const takeTicket = (body: any, kind: Ticket['kind']): Ticket | null => {
    const code = String(body?.ticket || '');
    const verifier = body?.verifier === undefined ? '' : String(body.verifier);
    if (!TOKEN.test(code) || (verifier && !VERIFIER.test(verifier))) return null;
    const ticket = tickets.take(sha256hex(code));
    if (!ticket || ticket.kind !== kind) return null;
    if (ticket.challenge) {
      if (!verifier || !sameText(ticket.challenge, pkceChallenge(verifier))) return null;
    } else if (verifier) return null;
    return ticket;
  };

  /** يربط الهوية بالحساب. القيود في الجدول تمنع التكرار حتى مع طلبين متزامنين. */
  const commitLink = async (ticket: Ticket, attempt = 0): Promise<IdentityOutcome> => {
    const account = await deps.findAccount(ticket.uid);
    const blocked = linkableOutcome(account);
    if (blocked) return blocked;
    const id = linkId(ticket.provider, ticket.subHash);
    const existing = await deps.store.getLink(id);
    if (existing) {
      if (existing.userUid === ticket.uid) return 'already-linked';
      if (await liveAccount(existing)) return 'linked-elsewhere';
      /* ربطٌ ساقط (حسابه صار مشرفاً أو حُذف): لا يحجز الهوية. */
      await deps.store.deleteLink(existing.id);
    }
    const mine = await deps.store.linksFor(ticket.uid);
    if (mine.some((row) => row.provider === ticket.provider && row.id !== id)) return 'provider-taken';
    const inserted = await deps.store.insertLink({
      id,
      provider: ticket.provider,
      subHash: ticket.subHash,
      userUid: ticket.uid,
      label: ticket.label,
      linkedAt: new Date(now()),
      lastUsedAt: null,
    });
    if (inserted === 'conflict') return attempt === 0 ? commitLink(ticket, 1) : 'failed';
    return 'linked';
  };

  /* ── التسجيل ── */
  app.get('/api/auth/identity/providers', limiter('providers'), (req: Request, res: Response) => {
    noStore(res);
    res.json(enabled(req));
  });

  app.post('/api/auth/identity/signin/start', sameOriginOnly, limiter('signinStart'), (req: Request, res: Response) => {
    noStore(res);
    const ctx = context(req, res);
    if (!ctx) return;
    const challenge = nativeChallenge(req.body);
    if (challenge === null) return refuse(res, 400, 'expired');
    if (challenge) {
      if (!intents.put(challenge, { kind: 'signin', provider: ctx.provider.id, expiresAt: now() + IDENTITY_TICKET_TTL_MS }))
        return refuse(res, 429, 'too-many');
      return res.json({ native: true });
    }
    const started = startFlow(ctx.provider, ctx.origin, { kind: 'signin' });
    if (!started) return refuse(res, 429, 'too-many');
    res.json(started);
  });

  app.post(
    '/api/auth/identity/link/start',
    sameOriginOnly,
    limiter('linkStart'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        noStore(res);
        const ctx = context(req, res);
        if (!ctx) return;
        const session = await deps.sessionOf(req);
        if (!session) return refuse(res, 401, 'session-ended', ctx.provider.id);
        const blocked = linkableOutcome(await deps.findAccount(session.uid));
        if (blocked) return refuse(res, blocked === 'session-ended' ? 401 : 403, blocked, ctx.provider.id);
        /* جلسةٌ مسروقة أو منسيّة على جهاز لا تزرع باباً دائماً: الربط بعد دخولٍ حديث فقط. */
        if (now() - Number(session.issuedAtMs || 0) >= IDENTITY_FRESH_LOGIN_MS)
          return refuse(res, 403, 'reauth-required', ctx.provider.id);
        const challenge = nativeChallenge(req.body);
        if (challenge === null) return refuse(res, 400, 'expired');
        if (challenge) {
          if (
            !intents.put(challenge, {
              kind: 'link',
              provider: ctx.provider.id,
              uid: session.uid,
              expiresAt: now() + IDENTITY_TICKET_TTL_MS,
            })
          )
            return refuse(res, 429, 'too-many');
          return res.json({ native: true });
        }
        const started = startFlow(ctx.provider, ctx.origin, { kind: 'link', uid: session.uid });
        if (!started) return refuse(res, 429, 'too-many');
        res.json(started);
      } catch (error) {
        next(error);
      }
    },
  );

  app.get('/api/auth/identity/app/start', limiter('appStart'), (req: Request, res: Response) => {
    noStore(res);
    const origin = originOf(req);
    const challenge = String(req.query.challenge || '');
    const bounce = (outcome: IdentityOutcome) =>
      res.redirect(302, appTarget(origin || IDENTITY_OFFICIAL_ORIGINS[0], `error=${outcome}`));
    if (!origin) return bounce('unavailable');
    if (!TOKEN.test(challenge)) return bounce('expired');
    const intent = intents.take(challenge);
    if (!intent) return bounce('expired');
    const provider = providers[intent.provider];
    if (!provider) return bounce('unavailable');
    const started = startFlow(provider, origin, { kind: intent.kind, uid: intent.uid, native: { challenge } });
    if (!started) return bounce('too-many');
    res.setHeader('Content-Security-Policy', PAGE_CSP);
    res.type('html').send(startPage(started.bind, started.url));
  });

  app.get('/api/auth/identity/start.js', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript').send(START_SCRIPT);
  });
  app.get('/api/auth/identity/return.js', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/javascript').send(RETURN_SCRIPT);
  });

  app.get('/api/auth/identity/:provider/return', limiter('returnPage'), (req: Request, res: Response) => {
    noStore(res);
    if (!isIdentityProvider(String(req.params.provider || ''))) return res.status(404).end();
    res.setHeader('Content-Security-Policy', PAGE_CSP);
    res.type('html').send(RETURN_PAGE);
  });

  app.post(
    '/api/auth/identity/:provider/complete',
    sameOriginOnly,
    limiter('complete'),
    async (req: Request, res: Response, next: NextFunction) => {
      noStore(res);
      if (!isIdentityProvider(String(req.params.provider || ''))) return res.status(404).end();
      try {
        res.json(await complete(req));
      } catch (error) {
        next(error);
      }
    },
  );

  app.post(
    '/api/auth/identity/redeem',
    sameOriginOnly,
    limiter('redeem'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        noStore(res);
        const ticket = takeTicket(req.body, 'signin');
        if (!ticket || !ticket.linkId) return refuse(res, 400, 'expired');
        /* الربط ما زال قائماً وللحساب نفسه منذ صدرت التذكرة. */
        const link = await deps.store.getLink(ticket.linkId);
        const account = await liveAccount(link);
        if (!link || !account || link.userUid !== ticket.uid) return refuse(res, 401, 'not-linked', ticket.provider);
        if (!account.active) return refuse(res, 403, 'inactive', ticket.provider);
        const payload = await deps.signIn(req, res, ticket.uid, ticket.provider);
        await deps.store.touch(link.id, new Date(now()));
        await audit(req, { uid: ticket.uid, provider: ticket.provider, action: 'identity.signin' });
        res.json({ ok: true, outcome: 'signed-in', provider: ticket.provider, ...payload });
      } catch (error) {
        next(error);
      }
    },
  );

  app.post(
    '/api/auth/identity/link/confirm',
    sameOriginOnly,
    limiter('linkConfirm'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        noStore(res);
        const ticket = takeTicket(req.body, 'link');
        if (!ticket) return refuse(res, 400, 'expired');
        const session = await deps.sessionOf(req);
        /* الجلسة لصاحب الحساب الذي بدأ الربط، لا لغيره. */
        if (!session || session.uid !== ticket.uid) return refuse(res, 401, 'session-ended', ticket.provider);
        const outcome = await commitLink(ticket);
        if (outcome === 'linked') await audit(req, { uid: ticket.uid, provider: ticket.provider, action: 'identity.link' });
        else if (outcome === 'linked-elsewhere' || outcome === 'provider-taken')
          await audit(req, { uid: ticket.uid, provider: ticket.provider, action: 'identity.link_refused', reason: outcome });
        const ok = outcome === 'linked' || outcome === 'already-linked';
        const status = ok
          ? 200
          : outcome === 'session-ended'
            ? 401
            : outcome === 'admin-excluded' || outcome === 'demo' || outcome === 'inactive'
              ? 403
              : 409;
        res.status(status).json({ ok, outcome, code: outcome, provider: ticket.provider });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get('/api/auth/identity/links', limiter('links'), async (req: Request, res: Response, next: NextFunction) => {
    try {
      noStore(res);
      const switches = enabled(req);
      const session = await deps.sessionOf(req);
      if (!session) return refuse(res, 401, 'session-ended');
      const blocked = linkableOutcome(await deps.findAccount(session.uid));
      if (blocked === 'session-ended') return refuse(res, 401, 'session-ended');
      // linkable:false → the page shows no linking UI at all (no card, no disabled card).
      if (blocked) return res.json({ available: false, linkable: false, reason: blocked, providers: switches, links: [] });
      const rows = await deps.store.linksFor(session.uid);
      const links = rows
        .sort((a, b) => IDENTITY_PROVIDERS.indexOf(a.provider) - IDENTITY_PROVIDERS.indexOf(b.provider))
        .map((row) => ({
          provider: row.provider,
          label: row.label,
          linkedAt: row.linkedAt.toISOString(),
          lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
        }));
      res.json({
        available: Boolean(originOf(req)),
        linkable: true,
        fresh: now() - Number(session.issuedAtMs || 0) < IDENTITY_FRESH_LOGIN_MS,
        providers: switches,
        links,
      });
    } catch (error) {
      next(error);
    }
  });

  app.delete(
    '/api/auth/identity/links/:provider',
    sameOriginOnly,
    limiter('unlink'),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        noStore(res);
        const provider = String(req.params.provider || '');
        if (!isIdentityProvider(provider)) return res.status(404).json({ code: 'unavailable' });
        const session = await deps.sessionOf(req);
        if (!session) return refuse(res, 401, 'session-ended', provider);
        const removed = await deps.store.deleteLinksFor(session.uid, provider);
        if (!removed) return refuse(res, 404, 'not-linked', provider);
        await audit(req, { uid: session.uid, provider, action: 'identity.unlink' });
        res.json({ ok: true, outcome: 'unlinked', code: 'unlinked', provider });
      } catch (error) {
        next(error);
      }
    },
  );

  /* نهاية ورقة التطبيق: الورقة تلتقط العنوان قبل تحميله. إن فُتح في متصفحٍ عادي فصفحةٌ صامتة. */
  app.get(IDENTITY_APP_DONE_PATH, (_req: Request, res: Response) => {
    noStore(res);
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    res.type('html').send(DONE_PAGE);
  });

  return {
    providers,
    transientCounts: () => ({ flows: flows.size, intents: intents.size, tickets: tickets.size }),
  };
}

/** يُسقط كل ربطٍ لحساب (حذف الحساب). يرجع عدد ما حُذف. */
export async function revokeIdentityLinks(store: IdentityStore, uid: string): Promise<number> {
  if (!uid) return 0;
  return store.deleteLinksFor(uid);
}
