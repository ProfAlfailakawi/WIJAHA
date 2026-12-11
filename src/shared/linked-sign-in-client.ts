/**
 * «حسابٌ واحد» في المتصفح والتطبيق: نداءات الخادم وجسر ورقة الدخول في تطبيق iPhone.
 *
 * - في المتصفح: الخادم يعيد رابط المزوّد و`bind` (سرٌّ لهذا التبويب). نحفظ `bind` في sessionStorage ثم
 *   ننتقل؛ صفحة العودة تقرؤه وتمحوه، فعودةٌ مزروعة في متصفحٍ آخر لا تكتمل.
 * - في تطبيق iPhone (iOS 17.4+): الصفحة تولّد verifier وتسجّل challenge = SHA-256(verifier) عند الخادم،
 *   ثم تطلب من التطبيق فتح ورقة ASWebAuthenticationSession. الورقة تعيد كوداً لمرة واحدة لا يُصرف إلا مع
 *   الـverifier الذي بقي في هذه الصفحة.
 * - Android وتطبيق Mac ونسخ iPhone الأقدم: لا أزرار (لا ورقة آمنة لها هنا).
 */
import {
  IDENTITY_BIND_STORAGE_KEY,
  IDENTITY_PROVIDERS,
  IDENTITY_IOS_EVENT,
  IDENTITY_IOS_HANDLER,
  IDENTITY_TICKET_STORAGE_KEY,
  IDENTITY_TOKEN_PATTERN,
  isIdentityOutcome,
  isIdentityProvider,
  type IdentityOutcome,
  type IdentityProvider,
} from './linked-sign-in';

export type IdentitySurface = 'web' | 'ios-sheet' | 'none';

export type IdentityEnv = {
  /** Capacitor (تطبيق Android أو iPhone). */
  capacitorNative: boolean;
  /** معالج ورقة الدخول في تطبيق iPhone (لا يُسجَّل إلا على iOS 17.4+). */
  iosSheetBridge: boolean;
  /** تطبيق Mac (ليس Capacitor). */
  macShell: boolean;
};

/** أين تظهر الأزرار. دالة نقية تُختبر بلا متصفح. */
export function identitySurface(env: IdentityEnv): IdentitySurface {
  if (env.macShell) return 'none';
  if (env.iosSheetBridge) return 'ios-sheet';
  if (env.capacitorNative) return 'none';
  return 'web';
}

type BridgeWindow = Window & {
  webkit?: { messageHandlers?: Record<string, { postMessage: (body: unknown) => void } | undefined> };
  Capacitor?: { isNativePlatform?: () => boolean };
  __wijahaAppleShell?: unknown;
};

export function currentIdentityEnv(): IdentityEnv {
  if (typeof window === 'undefined') return { capacitorNative: false, iosSheetBridge: false, macShell: false };
  const w = window as BridgeWindow;
  let capacitorNative = false;
  try {
    capacitorNative = Boolean(w.Capacitor?.isNativePlatform?.());
  } catch {
    capacitorNative = false;
  }
  return {
    capacitorNative,
    iosSheetBridge: typeof w.webkit?.messageHandlers?.[IDENTITY_IOS_HANDLER]?.postMessage === 'function',
    macShell: w.__wijahaAppleShell === 'macos',
  };
}

/** ما يحمله العنوان بعد العودة من المزوّد: `/?idp=<outcome>&provider=<p>[&kind=link]`. */
export type IdentityReturn = { outcome: IdentityOutcome; provider: IdentityProvider | null; kind: 'signin' | 'link' };

export function parseIdentityReturn(search: string): IdentityReturn | null {
  const params = new URLSearchParams(search);
  const outcome = params.get('idp');
  if (!isIdentityOutcome(outcome)) return null;
  const provider = params.get('provider');
  return {
    outcome,
    provider: isIdentityProvider(provider) ? provider : null,
    kind: params.get('kind') === 'link' ? 'link' : 'signin',
  };
}

/** يُزيل معاملات العودة من العنوان دون إعادة تحميل. */
export function stripIdentityReturn(location: Location, history: History) {
  const url = new URL(location.href);
  for (const key of ['idp', 'provider', 'kind']) url.searchParams.delete(key);
  history.replaceState(history.state, '', url.pathname + (url.search ? url.search : '') + url.hash);
}

/* ── علامة الجهاز: أيّ المزوّدَين رُبط أو دُخل به من هذا الجهاز (قرار المالك) ──
 * زرّا أبل وقوقل في نافذة الدخول لا يظهران إلا إن فعّل الخادم المزوّد **و**كان في هذه العلامة.
 * العلامة في localStorage مصفوفة JSON بأسماء المزوّدين وحدها ("apple" / "google"): لا معرّف ولا بريد
 * ولا sub ولا رمز. تُضبط بعد ربطٍ ناجح وبعد دخولٍ مربوطٍ ناجح، وتُزامَن كلما حُمّلت روابط المستخدم الداخل،
 * ويُحذف المزوّد بعد إلغاء ربطه أو حين يتبيّن أن ربطه ساقط، وتُمحى إذا صارت فارغة. هي إخفاءٌ في الواجهة
 * فقط: الخادم يرفض الهوية غير المربوطة على أي حال. */
export const LINKED_PROVIDERS_STORAGE_KEY = 'wijaha.linkedProviders';

type FlagStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const localStore = (): FlagStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export function readLinkedProviders(storage: FlagStorage | null = localStore()): IdentityProvider[] {
  if (!storage) return [];
  try {
    const parsed = JSON.parse(storage.getItem(LINKED_PROVIDERS_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return IDENTITY_PROVIDERS.filter((provider) => parsed.includes(provider));
  } catch {
    return [];
  }
}

export function setLinkedProviders(providers: readonly unknown[], storage: FlagStorage | null = localStore()): IdentityProvider[] {
  const clean = IDENTITY_PROVIDERS.filter((provider) => providers.includes(provider));
  if (!storage) return clean;
  try {
    if (clean.length) storage.setItem(LINKED_PROVIDERS_STORAGE_KEY, JSON.stringify(clean));
    else storage.removeItem(LINKED_PROVIDERS_STORAGE_KEY);
  } catch {
    /* تخزينٌ ممنوع (تصفّح خاص): تبقى الأزرار مخفية، والدخول المعتاد يعمل. */
  }
  return clean;
}

export const rememberLinkedProvider = (provider: IdentityProvider, storage: FlagStorage | null = localStore()) =>
  setLinkedProviders([...readLinkedProviders(storage), provider], storage);

export const forgetLinkedProvider = (provider: IdentityProvider, storage: FlagStorage | null = localStore()) =>
  setLinkedProviders(readLinkedProviders(storage).filter((item) => item !== provider), storage);

/** نتائج تعني أن ربط هذا المزوّد على هذا الجهاز لم يعد يُدخل (فتُمحى علامته). */
export const DEAD_LINK_OUTCOMES: readonly IdentityOutcome[] = ['not-linked', 'linked-elsewhere', 'inactive', 'admin-excluded', 'demo'];

/** أزرار نافذة الدخول: ما فعّله الخادم وكان في علامة هذا الجهاز معاً. */
export const signInButtonsFor = (
  enabled: Partial<Record<IdentityProvider, boolean>>,
  linked: readonly IdentityProvider[],
): IdentityProvider[] => IDENTITY_PROVIDERS.filter((provider) => enabled[provider] === true && linked.includes(provider));

/* ── ما يُعرض في قسم الربط بصفحة الحساب (قاعدة المالك) ──
 * حسابٌ لا يُسمح له بالربط (المشرفون ومشرف المنصّة، وأي دورٍ يرفضه الخادم، وحسابات العرض) لا يرى واجهة الربط
 * أصلاً: لا بطاقة ولا بطاقة معطّلة. القرار من ردّ الخادم (`linkable:false` أو سببٌ مثل `admin-excluded`)
 * لا من تخمين الواجهة. وللمسموح لهم: الصفّ إما بزرٍّ يعمل أو لا يُعرض. */
export type LinkRowAction = 'link' | 'unlink';
export type LinkSectionView =
  | { mode: 'hidden' }
  | { mode: 'full'; rows: Array<{ provider: IdentityProvider; action: LinkRowAction }>; shellNote: boolean };

export function linkSectionView(input: {
  loading: boolean;
  /** ردّ `/api/auth/identity/links`، أو null إن فشل. */
  response: { linkable?: unknown; available?: unknown; reason?: unknown } | null;
  enabled: Partial<Record<IdentityProvider, boolean>>;
  linked: readonly IdentityProvider[];
  surface: IdentitySurface;
  /** رسالة نتيجةٍ معلّقة (بعد العودة من المزوّد) تُبقي القسم ظاهراً لعرضها. */
  hasMessage?: boolean;
}): LinkSectionView {
  const r = input.response;
  if (input.loading || !r) return { mode: 'hidden' };
  if (r.linkable === false || r.reason === 'admin-excluded' || r.reason === 'demo') return { mode: 'hidden' };
  /* مضيفٌ غير مسموح (available:false): لا ربط جديد من هنا، ويبقى إلغاء الربط القائم. */
  const canStart = input.surface !== 'none' && r.available !== false;
  const rows: Array<{ provider: IdentityProvider; action: LinkRowAction }> = [];
  for (const provider of IDENTITY_PROVIDERS) {
    if (input.linked.includes(provider)) rows.push({ provider, action: 'unlink' });
    else if (canStart && input.enabled[provider] === true) rows.push({ provider, action: 'link' });
  }
  const anyEnabled = IDENTITY_PROVIDERS.some((provider) => input.enabled[provider] === true);
  /* تطبيقا Android وMac: جملةٌ واحدة تدلّ على المتصفح أو تطبيق الآيفون. */
  const shellNote = input.surface === 'none' && anyEnabled;
  if (!rows.length && !input.hasMessage && !shellNote) return { mode: 'hidden' };
  return { mode: 'full', rows, shellNote };
}

export type StoredTicket = { ticket: string; kind: 'signin' | 'link'; provider: IdentityProvider };

/** تذكرة صفحة العودة: تُقرأ مرة واحدة وتُمحى فوراً. */
export function takeStoredTicket(storage: Pick<Storage, 'getItem' | 'removeItem'> | null): StoredTicket | null {
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(IDENTITY_TICKET_STORAGE_KEY);
    storage.removeItem(IDENTITY_TICKET_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!IDENTITY_TOKEN_PATTERN.test(String(parsed?.ticket || ''))) return null;
    if (!isIdentityProvider(parsed?.provider)) return null;
    return { ticket: parsed.ticket, kind: parsed.kind === 'link' ? 'link' : 'signin', provider: parsed.provider };
  } catch {
    return null;
  }
}

const base64url = (bytes: Uint8Array) => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64url(bytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

export type IdentityApiResult = { ok: boolean; status: number; data: any; retryAfter?: number };

async function call(method: string, path: string, body?: unknown): Promise<IdentityApiResult> {
  try {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data: any = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    const retryAfter = Number(res.headers.get('retry-after') || 0);
    return { ok: res.ok, status: res.status, data, ...(retryAfter > 0 ? { retryAfter } : {}) };
  } catch {
    return { ok: false, status: 0, data: { code: 'failed' } };
  }
}

export const fetchIdentityProviders = () => call('GET', '/api/auth/identity/providers');
export const fetchIdentityLinks = () => call('GET', '/api/auth/identity/links');
export const unlinkIdentity = (provider: IdentityProvider) => call('DELETE', `/api/auth/identity/links/${provider}`);
export const redeemIdentityTicket = (ticket: string, verifier?: string) =>
  call('POST', '/api/auth/identity/redeem', verifier ? { ticket, verifier } : { ticket });
export const confirmIdentityLink = (ticket: string, verifier?: string) =>
  call('POST', '/api/auth/identity/link/confirm', verifier ? { ticket, verifier } : { ticket });

/** رمز النتيجة من ردّ الخادم. */
export function outcomeOf(result: IdentityApiResult): IdentityOutcome {
  const code = result.data?.outcome || result.data?.code;
  if (isIdentityOutcome(code)) return code;
  if (result.status === 429) return 'too-many';
  return 'failed';
}

export type IdentityStartResult =
  | { kind: 'navigating' }
  | { kind: 'outcome'; outcome: IdentityOutcome }
  | { kind: 'native-ticket'; ticket: string; verifier: string };

const NATIVE_WAIT_MS = 10 * 60 * 1000;

/** يفتح ورقة الدخول في تطبيق iPhone وينتظر الكود أو الخطأ منها. */
function openIosSheet(challenge: string): Promise<{ code?: string; error?: string }> {
  return new Promise((resolve) => {
    const handler = (window as BridgeWindow).webkit?.messageHandlers?.[IDENTITY_IOS_HANDLER];
    if (!handler) return resolve({ error: 'unavailable' });
    let settled = false;
    const finish = (value: { code?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      window.removeEventListener(IDENTITY_IOS_EVENT, listener as EventListener);
      clearTimeout(timer);
      resolve(value);
    };
    const listener = (event: CustomEvent) => {
      const detail = event.detail || {};
      if (detail.challenge !== challenge) return;
      const code = String(detail.code || '');
      if (IDENTITY_TOKEN_PATTERN.test(code)) finish({ code });
      else finish({ error: isIdentityOutcome(detail.error) ? detail.error : 'failed' });
    };
    const timer = setTimeout(() => finish({ error: 'expired' }), NATIVE_WAIT_MS);
    window.addEventListener(IDENTITY_IOS_EVENT, listener as EventListener);
    try {
      handler.postMessage({ challenge });
    } catch {
      finish({ error: 'unavailable' });
    }
  });
}

export async function startIdentityFlow(
  kind: 'signin' | 'link',
  provider: IdentityProvider,
  surface: IdentitySurface,
): Promise<IdentityStartResult> {
  if (surface === 'none') return { kind: 'outcome', outcome: 'unavailable' };
  const body: Record<string, unknown> = { provider };
  let pkce: { verifier: string; challenge: string } | null = null;
  if (surface === 'ios-sheet') {
    pkce = await createPkcePair();
    body.native = { challenge: pkce.challenge };
  }
  const started = await call('POST', `/api/auth/identity/${kind}/start`, body);
  if (!started.ok) return { kind: 'outcome', outcome: outcomeOf(started) };
  if (pkce) {
    if (!started.data?.native) return { kind: 'outcome', outcome: 'failed' };
    const back = await openIosSheet(pkce.challenge);
    if (!back.code) return { kind: 'outcome', outcome: isIdentityOutcome(back.error) ? back.error : 'failed' };
    return { kind: 'native-ticket', ticket: back.code, verifier: pkce.verifier };
  }
  const url = String(started.data?.url || '');
  const bind = String(started.data?.bind || '');
  if (!/^https:\/\/(accounts\.google\.com|appleid\.apple\.com)\//.test(url) || !IDENTITY_TOKEN_PATTERN.test(bind))
    return { kind: 'outcome', outcome: 'failed' };
  try {
    sessionStorage.setItem(IDENTITY_BIND_STORAGE_KEY, bind);
  } catch {
    return { kind: 'outcome', outcome: 'failed' };
  }
  window.location.assign(url);
  return { kind: 'navigating' };
}
