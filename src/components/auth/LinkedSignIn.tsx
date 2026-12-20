/*
 * «حسابٌ واحد»: الدخول بحساب أبل أو قوقل المربوط، وقسم ربطه في صفحة الحساب.
 *
 * لا يُنشئ هذا حساباً أبداً: الحساب يُنشأ كما هو اليوم، ثم يربط صاحبه حساب أبل أو قوقل من صفحة حسابه
 * فيدخل به بعدها بلمسة. هوية غير مربوطة تُرفض بـ«غير مربوط». الخادم: src/server/auth/identity-links.ts.
 * كل شيء مخفيّ ما لم يُضبط مزوّدٌ في الخادم، وفي تطبيقَي Android وMac ونسخ iPhone الأقدم من 17.4.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Link2, Unlink } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth-client';
import { Button } from '../ui/Primitives';
import {
  PROVIDER_NAME,
  identityMessage,
  type IdentityLocale,
  type IdentityOutcome,
  type IdentityProvider,
} from '../../shared/linked-sign-in';
import {
  DEAD_LINK_OUTCOMES,
  confirmIdentityLink,
  currentIdentityEnv,
  forgetLinkedProvider,
  linkSectionView,
  readLinkedProviders,
  rememberLinkedProvider,
  setLinkedProviders,
  signInButtonsFor,
  fetchIdentityLinks,
  fetchIdentityProviders,
  identitySurface,
  outcomeOf,
  parseIdentityReturn,
  redeemIdentityTicket,
  startIdentityFlow,
  stripIdentityReturn,
  takeStoredTicket,
  unlinkIdentity,
  type IdentityApiResult,
  type IdentityReturn,
  type IdentitySurface,
} from '../../shared/linked-sign-in-client';

/** دخولٌ مربوطٌ رُفض لأن الربط ساقط: تُمحى علامة المزوّد من هذا الجهاز فيختفي زرّه. */
const forgetIfDead = (outcome: IdentityOutcome, provider: IdentityProvider | null) => {
  if (provider && DEAD_LINK_OUTCOMES.includes(outcome)) forgetLinkedProvider(provider);
};

/** علامتا أبل وقوقل كما تشترطهما إرشادات كلٍّ منهما (ألوان قوقل رموزٌ ثابتة في index.css). */
export function AppleMark() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M16.37 12.75c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.78-3.32-1.8-1.41-.14-2.76.83-3.48.83-.72 0-1.82-.81-3-.79-1.54.02-2.96.9-3.76 2.28-1.6 2.78-.41 6.9 1.15 9.16.77 1.1 1.68 2.34 2.87 2.3 1.15-.05 1.59-.74 2.98-.74 1.39 0 1.78.74 3 .72 1.24-.02 2.02-1.12 2.78-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.4-.92-2.43-3.69zM14.1 5.98c.63-.77 1.06-1.83.94-2.89-.91.04-2.02.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28z"
      />
    </svg>
  );
}

export function GoogleMark() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="var(--idp-google-red)" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="var(--idp-google-blue)" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="var(--idp-google-yellow)" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="var(--idp-google-green)" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const MARK: Record<IdentityProvider, () => ReactElement> = { apple: AppleMark, google: GoogleMark };

type Switches = Record<IdentityProvider, boolean>;
const OFF: Switches = { apple: false, google: false };

function useSurface(): IdentitySurface {
  const [surface] = useState<IdentitySurface>(() => identitySurface(currentIdentityEnv()));
  return surface;
}

const loc = (locale: string): IdentityLocale => (locale === 'en' ? 'en' : 'ar');

/** يقرأ معاملات العودة من العنوان مرةً واحدة ويمحوها. */
function useReturnParams(): IdentityReturn | null {
  const ref = useRef<IdentityReturn | null | undefined>(undefined);
  if (ref.current === undefined) {
    ref.current = null;
    if (typeof window !== 'undefined') {
      ref.current = parseIdentityReturn(window.location.search);
      if (ref.current) stripIdentityReturn(window.location, window.history);
    }
  }
  return ref.current;
}

const sessionStore = (): Storage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/* ── أزرار نافذة الدخول، ومعالجة العودة من المزوّد للدخول ── */
export function LinkedSignInButtons({
  disabled,
  onError,
}: {
  disabled?: boolean;
  onError: (message: string) => void;
}) {
  const { locale } = useI18n();
  const { completeExternalSignIn } = useAuth();
  const surface = useSurface();
  const [switches, setSwitches] = useState<Switches>(OFF);
  /* علامة الجهاز: لا زرّ لمزوّدٍ لم يُربط أو يُدخل به من هذا الجهاز. */
  const [flagged, setFlagged] = useState<IdentityProvider[]>(() => readLinkedProviders());
  const [busy, setBusy] = useState<IdentityProvider | null>(null);

  useEffect(() => {
    if (surface === 'none' || !flagged.length) return;
    let alive = true;
    void fetchIdentityProviders().then((result) => {
      if (alive && result.ok) setSwitches({ apple: result.data?.apple === true, google: result.data?.google === true });
    });
    return () => {
      alive = false;
    };
  }, [surface, flagged.length]);

  const start = async (provider: IdentityProvider) => {
    if (busy) return;
    setBusy(provider);
    try {
      const result = await startIdentityFlow('signin', provider, surface);
      if (result.kind === 'navigating') return;
      if (result.kind === 'outcome') {
        if (result.outcome !== 'cancelled') onError(identityMessage(result.outcome, provider, loc(locale)));
        return;
      }
      const redeemed = await redeemIdentityTicket(result.ticket, result.verifier);
      if (redeemed.ok) {
        setFlagged(rememberLinkedProvider(provider));
        await completeExternalSignIn();
      } else {
        const outcome = outcomeOf(redeemed);
        forgetIfDead(outcome, provider);
        setFlagged(readLinkedProviders());
        onError(identityMessage(outcome, provider, loc(locale)));
      }
    } finally {
      setBusy(null);
    }
  };

  const visible = signInButtonsFor(switches, flagged);
  if (surface === 'none' || !visible.length) return null;
  const names = PROVIDER_NAME[loc(locale)];
  return (
    <div className="space-y-2" role="group" aria-label={locale === 'en' ? 'Sign in with a linked account' : 'الدخول بحسابٍ مربوط'}>
      <div className={`grid gap-2 ${visible.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {visible.map((provider) => {
          const Mark = MARK[provider];
          return (
            <Button
              key={provider}
              type="button"
              variant="secondary"
              className="w-full"
              disabled={disabled || !!busy}
              loading={busy === provider}
              aria-label={locale === 'en' ? `Sign in with ${names[provider]}` : `الدخول بحساب ${names[provider]}`}
              onClick={() => void start(provider)}
            >
              {busy !== provider && <Mark />}
              <span>{locale === 'en' ? names[provider] : `بحساب ${names[provider]}`}</span>
            </Button>
          );
        })}
      </div>
      <p className="text-xs text-[var(--ink-3)]">
        {locale === 'en'
          ? 'For accounts already linked from the account page.'
          : 'لمن ربط حسابه من صفحة الحساب.'}
      </p>
    </div>
  );
}

/**
 * العودة من المزوّد بعد الدخول (المتصفح): تُصرف التذكرة مرة واحدة. الخطأ يُعرض في نافذة الدخول.
 * يُستدعى في نافذة الدخول، وهي مركّبة في كل صفحة.
 */
export function useIdentitySignInReturn(onError: (message: string) => void) {
  const { locale } = useI18n();
  const { completeExternalSignIn } = useAuth();
  const back = useReturnParams();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !back || back.kind !== 'signin') return;
    done.current = true;
    const provider = back.provider;
    void (async () => {
      if (back.outcome !== 'continue') {
        forgetIfDead(back.outcome, provider);
        if (back.outcome !== 'cancelled') onError(identityMessage(back.outcome, provider, loc(locale)));
        return;
      }
      const stored = takeStoredTicket(sessionStore());
      if (!stored || stored.kind !== 'signin') return onError(identityMessage('expired', provider, loc(locale)));
      const redeemed = await redeemIdentityTicket(stored.ticket);
      if (redeemed.ok) {
        rememberLinkedProvider(stored.provider);
        await completeExternalSignIn();
      } else {
        const outcome = outcomeOf(redeemed);
        forgetIfDead(outcome, stored.provider);
        onError(identityMessage(outcome, stored.provider, loc(locale)));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);
}

/* ── قسم «الدخول بحساب أبل أو قوقل» في صفحة الحساب ── */
type LinkRow = { provider: IdentityProvider; label: string; linkedAt: string; lastUsedAt: string | null };

const formatDate = (iso: string | null, locale: IdentityLocale) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-KW-u-nu-latn', { dateStyle: 'medium' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export function LinkedAccountsSection() {
  const { locale } = useI18n();
  const { openSignInModal } = useAuth();
  const lang = loc(locale);
  const surface = useSurface();
  const back = useReturnParams();
  const [loading, setLoading] = useState(true);
  const [switches, setSwitches] = useState<Switches>(OFF);
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [response, setResponse] = useState<IdentityApiResult['data'] | null>(null);
  const [fresh, setFresh] = useState(true);
  const [busy, setBusy] = useState<IdentityProvider | null>(null);
  const [message, setMessage] = useState<{ outcome: IdentityOutcome; provider: IdentityProvider | null; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    const result = await fetchIdentityLinks();
    setLoading(false);
    if (!result.ok) {
      setLinks([]);
      setSwitches(OFF);
      setResponse(null);
      return;
    }
    const rows: LinkRow[] = Array.isArray(result.data?.links) ? result.data.links : [];
    setSwitches({ apple: result.data?.providers?.apple === true, google: result.data?.providers?.google === true });
    setLinks(rows);
    setFresh(result.data?.fresh !== false);
    setResponse(result.data ?? {});
    /* علامة الجهاز تتبع روابط الحساب الداخل؛ حسابٌ لا يُربط يعود بقائمةٍ فارغة فتُمحى. */
    setLinkedProviders(rows.map((row) => row.provider));
  }, []);

  /* العودة من المزوّد بعد الربط (المتصفح): تأكيد التذكرة بجلسة الحساب نفسه. */
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (back && back.kind === 'link') {
        if (back.outcome === 'continue') {
          const stored = takeStoredTicket(sessionStore());
          if (!stored || stored.kind !== 'link') {
            setMessage({ outcome: 'expired', provider: back.provider, ok: false });
          } else {
            const confirmed = await confirmIdentityLink(stored.ticket);
            const outcome = outcomeOf(confirmed);
            if (confirmed.ok) rememberLinkedProvider(stored.provider);
            if (alive) setMessage({ outcome, provider: stored.provider, ok: confirmed.ok });
          }
        } else if (back.outcome !== 'cancelled') {
          setMessage({ outcome: back.outcome, provider: back.provider, ok: false });
        }
      }
      if (alive) await load();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const link = async (provider: IdentityProvider) => {
    if (busy) return;
    setBusy(provider);
    setMessage(null);
    try {
      const result = await startIdentityFlow('link', provider, surface);
      if (result.kind === 'navigating') return;
      if (result.kind === 'outcome') {
        if (result.outcome === 'reauth-required') setFresh(false);
        if (result.outcome !== 'cancelled') setMessage({ outcome: result.outcome, provider, ok: false });
        return;
      }
      const confirmed = await confirmIdentityLink(result.ticket, result.verifier);
      if (confirmed.ok) rememberLinkedProvider(provider);
      setMessage({ outcome: outcomeOf(confirmed), provider, ok: confirmed.ok });
      await load();
    } finally {
      setBusy(null);
    }
  };

  const unlink = async (provider: IdentityProvider) => {
    if (busy) return;
    setBusy(provider);
    setMessage(null);
    try {
      const result = await unlinkIdentity(provider);
      if (result.ok || outcomeOf(result) === 'not-linked') forgetLinkedProvider(provider);
      setMessage({ outcome: result.ok ? 'unlinked' : outcomeOf(result), provider, ok: result.ok });
      await load();
    } finally {
      setBusy(null);
    }
  };

  const linkedBy = new Map<IdentityProvider, LinkRow>(links.map((row) => [row.provider, row]));
  /* قاعدة المالك: حسابٌ لا يُربط (مشرف، مشرف المنصّة، دورٌ يرفضه الخادم، حساب عرض) لا يرى شيئاً هنا. */
  const view = linkSectionView({
    loading,
    response,
    enabled: switches,
    linked: [...linkedBy.keys()],
    surface,
    hasMessage: !!message,
  });
  if (view.mode === 'hidden') return null;
  const offered = view.rows.map((row) => row.provider);
  const names = PROVIDER_NAME[lang];
  const en = lang === 'en';

  return (
    <section className="pl-ledger" aria-labelledby="wj-linked-title">
      <h2 id="wj-linked-title" className="pl-serif text-lg font-bold text-[var(--ink)]">
        {en ? 'Sign in with Apple or Google' : 'الدخول بحساب أبل أو قوقل'}
      </h2>
      <p className="text-sm text-[var(--ink-2)]">
        {en
          ? 'Link your Apple or Google account to this account to sign in with one tap. It never creates a new account.'
          : 'اربط حساب أبل أو قوقل بحسابك هذا لتدخل به بلمسة واحدة. لا يُنشئ الربط حساباً جديداً.'}
      </p>

      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={`text-sm rounded-lg border p-3 bg-[var(--surface-2)] ${
            message.ok ? 'border-[var(--line)] text-[var(--success)]' : 'border-[var(--danger)]/35 text-[var(--danger)]'
          }`}
        >
          {identityMessage(message.outcome, message.provider, lang)}
        </p>
      )}

      <ul className="divide-y divide-[var(--line)]">
        {offered.map((provider) => {
          const Mark = MARK[provider];
          const row = linkedBy.get(provider);
          const status = row
            ? [
                row.label || (en ? 'Linked' : 'مربوط'),
                `${en ? 'linked' : 'رُبط'} ${formatDate(row.linkedAt, lang)}`,
                row.lastUsedAt ? `${en ? 'last used' : 'آخر دخول'} ${formatDate(row.lastUsedAt, lang)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')
            : en
              ? 'Not linked'
              : 'غير مربوط';
          return (
            <li key={provider} className="flex flex-wrap items-center gap-3 py-3">
              <span className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]">
                <Mark />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-bold text-[var(--ink)]">
                  {en ? `${names[provider]} account` : `حساب ${names[provider]}`}
                </span>
                <span className="block text-xs text-[var(--ink-3)] truncate" dir="auto">
                  {status}
                </span>
              </span>
              {row ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={!!busy}
                  loading={busy === provider}
                  onClick={() => void unlink(provider)}
                >
                  {busy !== provider && <Unlink className="w-5 h-5" aria-hidden="true" />}
                  <span>{en ? 'Unlink' : 'إلغاء الربط'}</span>
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!!busy || !fresh}
                  loading={busy === provider}
                  onClick={() => void link(provider)}
                >
                  {busy !== provider && <Link2 className="w-5 h-5" aria-hidden="true" />}
                  <span>{en ? 'Link' : 'ربط'}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {!fresh && view.rows.some((row) => row.action === 'link') && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-sm text-[var(--ink-2)] flex-1 min-w-0">{identityMessage('reauth-required', null, lang)}</p>
          <Button variant="primary" size="sm" onClick={() => openSignInModal(() => void load())}>
            {en ? 'Sign in again' : 'أعد الدخول'}
          </Button>
        </div>
      )}
      {view.shellNote && (
        <p className="text-xs text-[var(--ink-3)]">
          {en
            ? 'Linking is available in the browser and in the updated iPhone app. Linked accounts work there.'
            : 'الربط متاح من المتصفح ومن تطبيق الآيفون المحدَّث، والدخول بالحساب المربوط يعمل هناك.'}
        </p>
      )}
    </section>
  );
}
