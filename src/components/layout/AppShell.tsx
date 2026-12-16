import React, { useEffect, useState } from 'react';
import { publishNativeNav } from '../../native/nativeNav';
import { isSafeNativePath, nativeDraftPrefill, NATIVE_DRAFT_EVENT } from '../../native/nativeData';
import { isMacAppShell, isNativeApp } from '../../lib/native-auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Award, FolderOpen, LayoutGrid, Search, User,
} from 'lucide-react';
import { BRAND } from '../../config/brand';
import { useAuth } from '../../lib/auth-client';
import { useI18n } from '../../lib/i18n';
import { useKeepPlace } from '../../lib/duo-posture';
import { commerceVisible, commerceText } from '../../lib/appleNativeShell';
import { Button, Dialog, OfflineBanner, WijahaEmblem } from '../ui/Primitives';
import { StarThread } from './StarThread';
import { ThemeMenu } from './ThemeMenu';
import { GlassTabBar } from './GlassTabBar';
import { LinkedSignInButtons, useIdentitySignInReturn } from '../auth/LinkedSignIn';

export function SignInModal() {
  const { t, locale } = useI18n();
  const {
    state,
    signInModalOpen,
    closeSignInModal,
    signInWithGoogle,
    sendMagicCode,
    verifyMagicCode,
    sendEmailLink,
    signInDemoAccount,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Email codes need a real mailer; without one the server refuses them, so only Google is offered.
  const emailCodeOn = state.emailCodeSignInEnabled !== false;
  // Without a mailer, the website signs in by email with a Firebase sign-in link. Inside the apps the
  // link would open in the browser, not the app, so the apps keep Google only.
  const emailLinkOn = !emailCodeOn && state.emailLinkSignInEnabled === true && !isNativeApp() && !isMacAppShell();
  const [linkSent, setLinkSent] = useState(false);
  // «حسابٌ واحد»: back from Apple/Google after a linked sign-in. A refusal («غير مربوط») shows here.
  const { openSignInModal } = useAuth();
  useIdentitySignInReturn((message) => {
    setErrorMsg(message);
    openSignInModal();
  });

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const ok = await sendEmailLink(email.trim());
    setBusy(false);
    if (ok) setLinkSent(true);
    else setErrorMsg(locale === 'ar' ? 'تعذّر إرسال الرابط. تحقق من البريد وأعد المحاولة.' : 'Could not send the link. Check the email and try again.');
  };

  const demoAccounts = [
    {
      email: 'owner@org-alpha.demo',
      labelAr: commerceText('مالك مؤسسة (باقة الفريق)', 'مالك مؤسسة'),
      labelEn: commerceText('Org Owner (Team Plan)', 'Org Owner'),
    },
    {
      email: 'member@individual.demo',
      labelAr: commerceText('مستخدم فردي (الباقة المجانية)', 'مستخدم فردي'),
      labelEn: commerceText('Individual (Free Plan)', 'Individual'),
    },
    {
      email: 'yousef@wijaha.demo',
      labelAr: 'د. يوسف الحسني — مراجع مراسم أول',
      labelEn: 'Dr. Yousef Al-Hasani — Senior Reviewer',
    },
    {
      email: 'admin@wijaha.demo',
      labelAr: 'مدير المنصة — حوكمة كاملة وإدارة (Admin)',
      labelEn: 'Platform Admin — Full Governance Console',
    },
  ];

  const handleGoogle = async () => {
    setBusy(true);
    setErrorMsg(null);
    const ok = await signInWithGoogle();
    setBusy(false);
    if (isNativeApp() || isMacAppShell()) return; // continues in the system browser / sheet, returns signed in
    if (!ok) {
      setErrorMsg(
        emailCodeOn
          ? locale === 'ar'
            ? 'تعذّر إكمال نافذة Google في هذه البيئة. يمكنك استخدام رمز البريد الإلكتروني.'
            : 'Google popup could not complete here. Please use Email Code sign-in.'
          : locale === 'ar'
            ? 'تعذّر إكمال نافذة Google. أعد المحاولة أو افتح الموقع في متصفح آخر.'
            : 'Google sign-in could not complete. Try again or open the site in another browser.',
      );
    }
  };

  const handleSendMagic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const out = await sendMagicCode(email.trim());
    setBusy(false);
    if (!out.ok) {
      setErrorMsg(locale === 'ar' ? 'يرجى التحقق من البريد الإلكتروني.' : 'Please check your email.');
      return;
    }
    setCodeSent(true);
    if (out.devPreviewCode) {
      setDevCode(out.devPreviewCode);
      setCode(out.devPreviewCode);
    }
  };

  const handleVerifyMagic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const ok = await verifyMagicCode(email.trim(), code.trim());
    setBusy(false);
    if (!ok) {
      setErrorMsg(locale === 'ar' ? 'الرمز غير صحيح أو منتهي الصلاحية.' : 'Invalid or expired code.');
    }
  };

  const handleDemo = async (demoEmail: string) => {
    setBusy(true);
    setErrorMsg(null);
    await signInDemoAccount(demoEmail);
    setBusy(false);
  };

  return (
    <Dialog
      open={signInModalOpen}
      onClose={closeSignInModal}
      title={t.auth.dialogTitle}
      subtitle={t.auth.dialogSubtitle}
    >
      <div className="space-y-5">
        {errorMsg && (
          <p className="text-xs rounded-lg border border-[var(--danger)]/35 bg-[var(--surface-2)] text-[var(--danger)] p-3">
            {errorMsg}
          </p>
        )}

        <Button
          variant="primary"
          className="w-full"
          loading={busy}
          onClick={() => void handleGoogle()}
        >
          {t.auth.googleBtn}
        </Button>

        <LinkedSignInButtons disabled={busy} onError={setErrorMsg} />

        {emailLinkOn ? (
          <div className="border-t border-[var(--line)] pt-4">
            {!linkSent ? (
              <form onSubmit={(e) => void handleSendLink(e)} className="space-y-3">
                <label className="block text-xs font-normal text-[var(--ink-2)]">
                  {locale === 'ar' ? 'أو ادخل برابط يصل إلى بريدك' : 'Or sign in with a link sent to your email'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@organization.org"
                    dir="ltr"
                    className="flex-1 min-w-0 w-full min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                  />
                  <Button type="submit" variant="secondary" loading={busy} className="w-full sm:w-auto shrink-0">
                    {locale === 'ar' ? 'أرسل الرابط' : 'Send link'}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-[var(--ink-2)]">
                {locale === 'ar'
                  ? `أرسلنا رابط الدخول إلى ${email}. افتحه من هذا المتصفح لإكمال الدخول.`
                  : `We sent a sign-in link to ${email}. Open it in this browser to finish.`}
              </p>
            )}
          </div>
        ) : !emailCodeOn ? (
          <p className="text-xs text-[var(--ink-3)]">
            {locale === 'ar'
              ? 'الدخول متاح حاليًا بحساب Google فقط.'
              : 'Sign-in is currently available with Google only.'}
          </p>
        ) : (
        <div className="border-t border-[var(--line)] pt-4">
          {!codeSent ? (
            <form onSubmit={(e) => void handleSendMagic(e)} className="space-y-3">
              <label className="block text-xs font-normal text-[var(--ink-2)]">
                {t.auth.magicEmailLabel}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.org"
                  dir="ltr"
                  className="flex-1 min-w-0 w-full min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                />
                <Button type="submit" variant="secondary" loading={busy} className="w-full sm:w-auto shrink-0">
                  {t.auth.magicSendBtn}
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleVerifyMagic(e)} className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
                <span>{email}</span>
                {devCode && (
                  <span className="tabular-nums font-normal text-[var(--gold-ink)]">
                    {locale === 'ar' ? `رمز المعاينة: ${devCode}` : `Preview code: ${devCode}`}
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  dir="ltr"
                  className="flex-1 min-w-0 w-full min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm tracking-widest tabular-nums text-[var(--ink)]"
                />
                <Button type="submit" variant="primary" loading={busy} className="w-full sm:w-auto shrink-0">
                  {t.auth.magicVerifyBtn}
                </Button>
              </div>
            </form>
          )}
        </div>
        )}

        {state.demoLoginEnabled === true && (
          <div className="border-t border-[var(--line)] pt-4">
            <p className="text-xs font-normal text-[var(--ink-3)] mb-2.5">{t.auth.demoTitle}</p>
            <div className="grid grid-cols-1 gap-2">
              {demoAccounts
                .filter(
                  (acc) =>
                    state.demoPrivilegedEnabled !== false ||
                    !['admin@wijaha.demo', 'yousef@wijaha.demo'].includes(acc.email),
                )
                .map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDemo(acc.email)}
                  className="min-h-[42px] w-full text-start px-3.5 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--bg)] transition-colors text-xs text-[var(--ink)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-normal">
                    {locale === 'ar' ? acc.labelAr : acc.labelEn}
                  </span>
                  <span className="text-[var(--ink-3)] font-mono text-xs" dir="ltr">
                    {acc.email}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** The five destinations, in every navigation bar (phone tab bar, iPhone Duo dock, desktop header). */
function useDestinations() {
  const { t, locale } = useI18n();
  const ar = locale === 'ar';
  return [
    { to: '/', label: ar ? 'بحث' : 'Search', icon: Search, exact: true },
    { to: '/projects', label: ar ? 'مشاريعي' : 'Projects', icon: FolderOpen },
    { to: '/tools', label: t.nav.tools, icon: LayoutGrid },
    { to: '/practice', label: t.nav.practice, icon: Award },
    { to: '/account', label: ar ? 'حسابي' : 'Account', icon: User },
  ];
}

/** من يرى رابط «الإدارة» في «حسابي» (الخادم هو الذي يقرّر الصلاحية فعلاً عند فتح الصفحة). */
export function canOpenAdmin(actor: { platformRole?: string } | null | undefined): boolean {
  return Boolean(
    actor?.platformRole &&
      ['platform_admin', 'senior_reviewer', 'protocol_reviewer', 'content_editor', 'expert', 'expert_partner'].includes(actor.platformRole),
  );
}

export function AppShell({
  children,
  minimalHome = false,
}: {
  children: React.ReactNode;
  minimalHome?: boolean;
}) {
  const { locale, setLocale, theme, t } = useI18n();
  const { state, openSignInModal } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const destinations = useDestinations();
  useKeepPlace();
  const compactNativeShell = isNativeApp();
  const [miniQuery, setMiniQuery] = useState('');
  const isActive = (d: { to: string; exact?: boolean }) =>
    d.exact ? location.pathname === '/' || location.pathname.startsWith('/r/') : location.pathname.startsWith(d.to);

  // يبدأ التطبيق بالبحث؛ الخصائص تبقى خلف صفحة «اكتشف» من دون شريط وجهات دائم.
  const actorRole = state.actor?.platformRole;
  useEffect(() => {
    const sym: Record<string, string> = { '/': 'magnifyingglass', '/projects': 'folder', '/tools': 'square.grid.2x2', '/practice': 'rosette', '/account': 'person.crop.circle' };
    const ar = locale === 'ar';
    const secondary: Array<{ to: string; label: string; symbol: string; group: string; also?: string }> = [
      { to: '/experts', label: t.nav.experts, symbol: 'person.2', group: ar ? 'الخدمات' : 'Services', also: '/request' },
      { to: '/check', label: t.nav.checkPlan, symbol: 'checkmark.seal', group: ar ? 'الخدمات' : 'Services' },
      ...(state.authenticated ? [{ to: '/org', label: t.nav.organization, symbol: 'building.2', group: ar ? 'المؤسسة' : 'Organization' }] : []),
      ...(canOpenAdmin(state.actor) ? [{ to: '/admin', label: t.nav.admin, symbol: 'slider.horizontal.3', group: ar ? 'الإدارة' : 'Administration' }] : []),
    ];
    const active =
      destinations.find((d) => isActive(d))?.to ??
      secondary.find((d) => location.pathname.startsWith(d.to) || (d.also ? location.pathname.startsWith(d.also) : false))?.to ??
      null;
    publishNativeNav(
      {
        items: [
          ...destinations.filter((d) => d.to !== '/account').map((d) => ({ id: d.to, label: d.label, symbol: sym[d.to] ?? 'circle', tab: true })),
          { id: '/explore', label: ar ? 'اكتشف وجاهة' : 'Explore WIJAHA', symbol: 'square.grid.2x2', group: ar ? 'وجاهة' : 'WIJAHA' },
          ...secondary.map((d) => ({ id: d.to, label: d.label, symbol: d.symbol, group: d.group })),
        ],
        // The person's choice, not the resolved mode: "auto" lets the native bars follow the device as the page does.
        active: location.pathname === '/explore' ? '/explore' : active,
        path: location.pathname, themePref: theme === 'system' ? 'auto' : theme, search: false,
      },
      {
        open: (id) => navigate(id),
        account: () => navigate('/account'),
        signIn: () => openSignInModal(),
        go: (path) => { if (isSafeNativePath(path)) navigate(path); },
        submitQuery: (raw) => {
          const q = String(raw || '').trim();
          if (q.length < 2 || q.length > 2000) return;
          window.sessionStorage.setItem('wijaha_draft_query', q);
          navigate(`/r/live?q=${encodeURIComponent(q)}`);
        },
        // Siri / Shortcuts in the Apple app: the text goes into the home box only. Nothing is sent.
        prefillQuery: (raw) => {
          const q = nativeDraftPrefill(raw);
          if (q === null) return;
          if (q) {
            window.sessionStorage.setItem('wijaha_draft_query', q);
            try { window.dispatchEvent(new CustomEvent(NATIVE_DRAFT_EVENT, { detail: q })); } catch {}
          }
          if (location.pathname !== '/') navigate('/');
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinations.map((d) => d.label).join('|'), location.pathname, theme, navigate, state.authenticated, actorRole, compactNativeShell]);

  const toggleLanguage = () => setLocale(locale === 'ar' ? 'en' : 'ar');

  // Short page name for the iPhone Duo clock strip and the two-pane heading.
  const duoTitle = (() => {
    const p = location.pathname;
    const pairs: Array<[string, string]> = [
      ['/practice', t.nav.practice],
      ['/check', t.nav.checkPlan],
      ['/experts', t.nav.experts],
      ['/request', t.nav.experts],
      ...(commerceVisible() ? ([['/pricing', t.nav.pricing]] as Array<[string, string]>) : []),
      ['/projects', t.nav.myProjects],
      ['/account', t.nav.account],
      ['/org', t.nav.organization],
      ['/admin', t.nav.admin],
      ['/tools', t.nav.tools],
      ['/seating', t.nav.seating],
      ['/visuals', t.nav.visuals],
      ['/occasions', t.nav.occasions],
      ['/about', t.footer.about],
      ['/methodology', t.footer.methodology],
      ['/legal/privacy', t.footer.privacy],
      ['/legal/terms', t.footer.terms],
      ['/legal/disclaimer', t.footer.disclaimer],
    ];
    const hit = pairs.find(([prefix]) => p.startsWith(prefix));
    return hit ? hit[1] : locale === 'ar' ? BRAND.nameAr : BRAND.nameEn;
  })();

  const submitMini = (e: React.FormEvent) => {
    e.preventDefault();
    const q = miniQuery.trim();
    if (q.length < 2) return;
    window.sessionStorage.setItem('wijaha_draft_query', q);
    setMiniQuery('');
    navigate(`/r/live?q=${encodeURIComponent(q)}`);
  };

  return (
    <div className={`wj-shell ${minimalHome ? 'wj-shell-home ' : ''}min-h-screen flex flex-col bg-[var(--bg)] text-[var(--ink)]`}>
      <a href="#main-content" className="skip-link">
        {t.meta.skipToContent}
      </a>

      <OfflineBanner />

      {/* Header: logo, a small search (desktop, not on the home page), the destinations on desktop,
          language and theme, sign-in. Phones carry the destinations in the tab bar instead. */}
      <header className="wj-header no-print sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link
            to="/"
            aria-hidden={minimalHome ? true : undefined}
            tabIndex={minimalHome ? -1 : undefined}
            className={`inline-flex items-center gap-2.5 text-[var(--ink)] hover:opacity-90 shrink-0 min-h-[44px] ${minimalHome ? 'invisible' : ''}`}
          >
            <WijahaEmblem className="w-7 h-7" />
            <span className="wj-display text-2xl leading-none whitespace-nowrap">
              {locale === 'ar' ? BRAND.nameAr : BRAND.nameEn}
            </span>
          </Link>

          {!minimalHome && !compactNativeShell && (
            <form onSubmit={submitMini} className="wj-mini-search hidden md:flex flex-1 min-w-0 max-w-sm" role="search">
              <Search className="w-5 h-5 text-[var(--ink-3)] shrink-0" aria-hidden="true" />
              <label htmlFor="wj-mini-search" className="sr-only">{locale === 'ar' ? 'بحث' : 'Search'}</label>
              <input
                id="wj-mini-search"
                type="search"
                value={miniQuery}
                onChange={(e) => setMiniQuery(e.target.value)}
                placeholder={locale === 'ar' ? 'اكتب مناسبتك…' : 'Describe your occasion…'}
                className="flex-1 min-w-0 min-h-[44px] bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
              />
            </form>
          )}

          {!compactNativeShell && (
            <nav aria-label={locale === 'ar' ? 'التنقل الرئيسي' : 'Primary navigation'} className="wj-desk-nav hidden md:flex items-center gap-1">
              {destinations.slice(1, state.authenticated ? 4 : 5).map((d) => (
                <Link key={d.to} to={d.to} aria-current={isActive(d) ? 'page' : undefined} className="wj-desk-link">
                  {d.label}
                </Link>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-1 shrink-0">
            {compactNativeShell && !minimalHome && location.pathname !== '/explore' && (
              <Link
                to="/explore"
                aria-label={locale === 'ar' ? 'اكتشف وجاهة' : 'Explore WIJAHA'}
                title={locale === 'ar' ? 'اكتشف وجاهة' : 'Explore WIJAHA'}
                className="wj-icon-btn wj-explore-link border border-[var(--line)] bg-[var(--surface)]"
              >
                <LayoutGrid className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
              </Link>
            )}
            <ThemeMenu />
            {!compactNativeShell && <div className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={locale === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="wj-icon-btn text-sm font-bold"
            >
              {locale === 'ar' ? 'EN' : 'ع'}
            </button>
            {state.authenticated && state.actor && (
              <Link to="/account" aria-label={state.actor.name} aria-current={location.pathname.startsWith('/account') ? 'page' : undefined} className="wj-desk-account">
                <User className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
                <span className="hidden lg:inline max-w-[130px] truncate">{state.actor.name}</span>
              </Link>
            )}
            </div>}
            {state.authenticated && state.actor ? null : (
              <Button variant={minimalHome ? 'ghost' : 'secondary'} size="sm" onClick={() => openSignInModal()} className="inline-flex">
                {t.nav.signIn}
              </Button>
            )}
          </div>
        </div>
      </header>
      {!compactNativeShell && <StarThread />}

      <main id="main-content" className="wj-main flex-1 flex flex-col">
        {children}
      </main>

      {/* One line. Hidden on phones, where the same links sit in «My account». */}
      {!compactNativeShell && <footer className="wj-footer no-print border-t border-[var(--line)] bg-[var(--bg)] mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-center gap-x-6 text-sm text-[var(--ink-3)]">
          <Link to="/about" className="wj-foot-link">{t.footer.about}</Link>
          <Link to="/legal/privacy" className="wj-foot-link">{t.footer.privacy}</Link>
          <Link to="/legal/terms" className="wj-foot-link">{t.footer.terms}</Link>
        </div>
      </footer>}

      {/* iPhone Duo only (hidden elsewhere by src/styles/duo.css): the page title for the clock strip
          and the same five destinations as the phone tab bar. */}
      {!compactNativeShell && <div className="wj-duo-dock no-print">
        <span className="wj-duo-title">{duoTitle}</span>
        <nav className="wj-duo-bar" aria-label={locale === 'ar' ? 'شريط التنقل' : 'Navigation bar'}>
          {destinations.map((d) => {
            const Icon = d.icon;
            return (
              <Link key={d.to} to={d.to} aria-current={isActive(d) ? 'page' : undefined} aria-label={d.label} className="wj-duo-tab">
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span>{d.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>}

      {/* Phones (not the iPhone Duo, which has its own dock): the five destinations. */}
      {!compactNativeShell && (
        <GlassTabBar
          destinations={destinations}
          active={destinations.find((d) => isActive(d))?.to ?? null}
          label={locale === 'ar' ? 'التبويبات الرئيسية' : 'Main tabs'}
          rtl={locale === 'ar'}
        />
      )}

      <SignInModal />
    </div>
  );
}
