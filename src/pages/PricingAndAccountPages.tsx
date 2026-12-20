import { countLabel, orgRoleLabel, planLabel, PROJECTS, RESULTS, SEATS } from '../shared/labels.ts';
import React, { useCallback, useEffect, useState } from 'react';
import { LinkedAccountsSection } from '../components/auth/LinkedSignIn';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BadgeCheck, BookOpen, Building2, Check, CreditCard, Download, FileText, FolderOpen, Info, LayoutGrid, LogOut, ShieldCheck, Sparkles, Trash2, User, Users, type LucideIcon,
} from 'lucide-react';
import { AppShell, canOpenAdmin } from '../components/layout/AppShell';
import { Sheet } from '../components/ui/Sheet';
import { Monogram, PolishEmpty, PolishShimmer, RankSeal } from '../components/ui/PolishArt';
import {
  Button,
  EmptyState,
  Skeleton,
  ToastNotice,
} from '../components/ui/Primitives';
import { useAuth } from '../lib/auth-client';
import { useI18n, type ThemeMode } from '../lib/i18n';
import { useAiConsent } from '../lib/ai-consent';
import { AI_RECIPIENTS } from '../shared/ai-consent';
import { commerceText, commerceVisible, followCheckoutUrl } from '../lib/appleNativeShell';
import type { Locale } from '../shared/types';

interface PlanItem {
  id: string;
  nameAr: string;
  nameEn: string;
  audienceAr: string;
  audienceEn: string;
  monthlyPriceKwd: number | null;
  annualPriceKwd: number | null;
  isQuote: boolean;
  entitlements: Record<string, string>;
}

interface ServiceItem {
  id: string;
  titleAr: string;
  titleEn: string;
  turnaroundAr: string;
  turnaroundEn: string;
  pricingType: string;
  priceAmountKwd: number | null;
}

// ---------------------------------------------------------------------------
// 1. Pricing & Subscriptions Page (/pricing)
// ---------------------------------------------------------------------------

/** Shared demo accounts (App Review) see the team page; invitations and member changes are off for them. */
async function isDemoReadOnly(res: Response): Promise<boolean> {
  if (res.status !== 403) return false;
  try {
    const j = (await res.clone().json()) as { error?: { code?: string } };
    return j.error?.code === 'DEMO_READ_ONLY';
  } catch {
    return false;
  }
}
function demoReadOnlyText(locale: string): string {
  return locale === 'ar'
    ? 'حساب تجريبي للعرض: الدعوات وتعديل الأعضاء غير متاحة فيه.'
    : 'Demo account (view only): invitations and member changes are turned off.';
}

export function PricingPage() {
  const { locale, t } = useI18n();
  const { state, openSignInModal, getBearerHeaders, refreshAuth } = useAuth();
  const navigate = useNavigate();

  const [cycle, setCycle] = useState<'monthly' | 'annual'>('monthly');
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [audience, setAudience] = useState<'people' | 'org'>('people');
  const [faqOpen, setFaqOpen] = useState(false);

  useEffect(() => {
    fetch('/api/plans')
      .then((r) => r.json())
      .then((d: { plans: PlanItem[]; services: ServiceItem[] }) => {
        setPlans(d.plans || []);
        setServices(d.services || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSubscribe = async (plan: PlanItem) => {
    if (plan.isQuote) {
      navigate('/request/SRV-JOINT-ACADEMY');
      return;
    }
    if (!state.authenticated) {
      openSignInModal(() => void handleSubscribe(plan));
      return;
    }
    setCheckingOutId(plan.id);
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
        body: JSON.stringify({ planId: plan.id, billingCycle: cycle }),
      });
      if (!res.ok) {
        setToast(res.status === 403 ? t.errors.forbidden : t.errors.serverError);
        return;
      }
      const data = (await res.json()) as {
        sessionId?: string;
        checkoutUrl?: string;
        provider?: 'mock' | 'stripe';
      };

      if (data.provider === 'mock' && data.sessionId) {
        const completeRes = await fetch('/api/billing/dev-mock-complete', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
          body: JSON.stringify({ sessionId: data.sessionId }),
        });
        if (completeRes.ok) {
          await refreshAuth();
          setToast(
            locale === 'ar'
              ? `تم تفعيل باقة «${plan.nameAr}» وإصدار الفاتورة.`
              : `Activated ${plan.nameEn} plan and issued invoice.`,
          );
        } else {
          setToast(t.errors.serverError);
        }
      } else if (followCheckoutUrl(data.checkoutUrl)) {
        window.location.assign(data.checkoutUrl as string);
      }
    } finally {
      setCheckingOutId(null);
    }
  };

  const activePlanId = state.entitlements?.planId || 'free';

  // داخل تطبيق iOS: لا أسعار ولا اشتراك ولا دفع (3.1.1). تظهر الباقة الحالية وطريق مجاني للمتابعة.
  if (!commerceVisible()) {
    return (
      <AppShell>
        <div className="max-w-xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6 text-center" data-testid="native-plan-notice">
          <h1 className="wj-title text-2xl font-bold text-[var(--ink)]">
            {locale === 'ar' ? 'باقتك في وجاهة' : 'Your WIJAHA plan'}
          </h1>
          {state.authenticated && (
            <p className="text-sm text-[var(--ink-2)]">
              {locale === 'ar' ? 'الباقة الحالية:' : 'Current plan:'}{' '}
              <span className="font-bold text-[var(--ink)]">{activePlanId.toUpperCase()}</span>
            </p>
          )}
          <p className="text-sm text-[var(--ink-2)] leading-relaxed">
            {locale === 'ar'
              ? 'الأدوات والتدريب والمخططات متاحة لك في التطبيق ضمن حدود باقتك.'
              : 'Tools, practice and planners are available in the app within your plan.'}
          </p>
          <Button variant="primary" onClick={() => navigate('/tools')}>
            {t.nav.tools}
          </Button>
        </div>
      </AppShell>
    );
  }

  const L = (ar_: string, en: string) => (locale === 'ar' ? ar_ : en);
  const groupOf = (id: string) => (id === 'team' || id === 'enterprise' ? 'org' : 'people');
  const featuredId = audience === 'org' ? 'team' : 'pro';
  const shown = plans.filter((p) => groupOf(p.id) === audience).slice(0, 3);

  return (
    <AppShell>
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <header className="wj-page-head justify-between flex-wrap">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{t.pricing.title}</h1>
          <button type="button" className="wj-btn-text" onClick={() => setFaqOpen(true)} aria-haspopup="dialog">
            <Info className="w-5 h-5" aria-hidden="true" />
            {t.pricing.faqTitle}
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-3">
          <div className="wj-tablist" role="tablist" aria-label={L('الفئة', 'Audience')}>
            {(['people', 'org'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={audience === k} className="wj-tabbtn" onClick={() => setAudience(k)}>
                {k === 'people' ? L('للأفراد', 'People') : L('للمؤسسات', 'Organisations')}
              </button>
            ))}
          </div>
          <div className="wj-tablist" role="tablist" aria-label={L('الدورة', 'Billing cycle')}>
            {(['monthly', 'annual'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={cycle === k} className="wj-tabbtn" onClick={() => setCycle(k)}>
                {k === 'monthly' ? t.pricing.monthly : t.pricing.annual}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="wj-plans">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        ) : (
          <section className="wj-plans" aria-label={L('الباقات', 'Plans')}>
            {shown.map((p) => {
              const isCurrent = state.authenticated && activePlanId === p.id;
              const price = cycle === 'annual' ? p.annualPriceKwd : p.monthlyPriceKwd;
              const featured = p.id === featuredId;
              const feats: Array<[LucideIcon, string]> = [
                [Sparkles, countLabel(Number(p.entitlements.results_per_month), locale, RESULTS.ar, RESULTS.en)],
                [FolderOpen, countLabel(Number(p.entitlements.projects_max), locale, PROJECTS.ar, PROJECTS.en)],
                [Users, countLabel(Number(p.entitlements.seats), locale, SEATS.ar, SEATS.en)],
                [BadgeCheck, p.entitlements.watermark === 'true' ? L('بعلامة مائية', 'Watermarked') : L('بلا علامة', 'No watermark')],
              ];
              return (
                <article key={p.id} className={`wj-plancard${featured ? ' wj-plancard-featured' : ''}`} data-testid={`plan-${p.id}`}>
                  {featured && <span className="wj-plan-badge">{L('موصى بها', 'Recommended')}</span>}
                  <h2 className="text-lg font-bold text-[var(--ink)]">{locale === 'ar' ? p.nameAr : p.nameEn}</h2>
                  {p.isQuote ? (
                    <p className="text-2xl font-bold text-[var(--ink)]">{t.pricing.quote}</p>
                  ) : (
                    <p className="text-3xl font-bold text-[var(--ink)] tabular-nums">
                      {price ?? 0} <span className="text-sm font-normal text-[var(--ink-3)]">{cycle === 'annual' ? t.pricing.perYear : t.pricing.perMonth}</span>
                    </p>
                  )}
                  <ul className="space-y-3 tabular-nums">
                    {feats.map(([Icon, label]) => (
                      <li key={label} className="flex items-center gap-3 text-[var(--ink)]">
                        <Icon className="w-5 h-5 text-[var(--gold-ink)] shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant={isCurrent ? 'secondary' : featured ? 'primary' : 'secondary'}
                    size="sm"
                    disabled={isCurrent || p.id === 'free' || (!p.isQuote && state.billingEnabled === false)}
                    loading={checkingOutId === p.id}
                    onClick={() => void handleSubscribe(p)}
                    className="w-full mt-auto"
                  >
                    {isCurrent
                      ? t.pricing.currentPlan
                      : p.id === 'free'
                        ? L('مجانية للجميع', 'Free for everyone')
                        : !p.isQuote && state.billingEnabled === false
                          ? L('التفعيل قريبًا', 'Coming soon')
                          : t.pricing.choosePlan}
                  </Button>
                </article>
              );
            })}
          </section>
        )}

        <Link to="/experts" className="wj-btn-text">
          <BadgeCheck className="w-5 h-5" aria-hidden="true" />
          {L('مراجعة الخبراء تُطلب منفصلة', 'Expert review is billed separately')}
        </Link>
      </div>

      <Sheet open={faqOpen} onClose={() => setFaqOpen(false)} title={t.pricing.faqTitle} id="pricing-faq">
        <div className="space-y-4">
          {t.pricing.faqs.map((faq, idx) => (
            <div key={idx} className="space-y-2">
              <h3 className="text-base font-bold text-[var(--ink)]">{faq.q}</h3>
              <p className="text-[var(--ink-2)] leading-relaxed">{faq.a}</p>
            </div>
          ))}
          <p className="text-sm text-[var(--ink-3)]">
            <strong>{t.pricing.excludedLabel}</strong>{' '}
            {L('مراجعة الخبراء والتدريب الحضوري (تُطلب منفصلة).', 'Human expert review & live workshops (billed separately).')}
          </p>
          {services.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-base font-bold text-[var(--ink)]">{t.experts.title}</h3>
              <ul className="divide-y divide-[var(--line)]">
                {services.map((sv) => (
                  <li key={sv.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="font-bold text-[var(--ink)]">{locale === 'ar' ? sv.titleAr : sv.titleEn}</span>
                    <span className="flex items-center gap-3">
                      <span className="text-sm font-bold text-[var(--gold-ink)] tabular-nums">{sv.pricingType === 'fixed' && sv.priceAmountKwd ? `${sv.priceAmountKwd} KWD` : t.pricing.quote}</span>
                      <Button variant="secondary" size="sm" onClick={() => navigate(`/request/${sv.id}`)}>{t.experts.requestService}</Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Sheet>
      <ToastNotice message={toast} onDismiss={() => setToast(null)} />
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 2. Account Settings, Usage, Invoices & Privacy Controls (/account)
// ---------------------------------------------------------------------------

interface InvoiceRow {
  id: string;
  description: string;
  amountKwd: number;
  status: string;
  issuedAt: string;
}

export function AccountPage() {
  const { locale, setLocale, theme, setTheme, t } = useI18n();
  const { state, openSignInModal, signOut, getBearerHeaders, refreshAuth } = useAuth();
  const navigate = useNavigate();
  const isAdminActor = canOpenAdmin(state.actor);


  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [expertEnabled, setExpertEnabled] = useState<boolean>(
    state.preferences?.expertSuggestionsEnabled ?? true,
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (state.preferences) {
      setExpertEnabled(state.preferences.expertSuggestionsEnabled);
    }
  }, [state.preferences]);

  useEffect(() => {
    if (!state.authenticated) return;
    fetch('/api/billing/invoices', {
      credentials: 'include',
      headers: getBearerHeaders(),
    })
      .then((r) => r.json())
      .then((d: { invoices: InvoiceRow[] }) => setInvoices(d.invoices || []))
      .catch(() => undefined);
  }, [state.authenticated, getBearerHeaders]);

  const updatePreference = async (patch: {
    locale?: Locale;
    theme?: ThemeMode;
    expertSuggestionsEnabled?: boolean;
  }) => {
    if (patch.locale) setLocale(patch.locale);
    if (patch.theme) setTheme(patch.theme);
    if (typeof patch.expertSuggestionsEnabled === 'boolean') {
      setExpertEnabled(patch.expertSuggestionsEnabled);
    }
    if (state.authenticated) {
      await fetch('/api/account', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
        body: JSON.stringify(patch),
      });
      await refreshAuth();
    }
  };

  const handleCancelSubscription = async () => {
    const res = await fetch('/api/billing/cancel', {
      method: 'POST',
      credentials: 'include',
      headers: getBearerHeaders(),
    });
    if (res.ok) {
      await refreshAuth();
      setToast(
        locale === 'ar'
          ? 'تم إلغاء تجديد الاشتراك بنقرتين بنجاح.'
          : 'Subscription renewal cancelled in 2 clicks.',
      );
    }
  };

  const handleScheduleDelete = async () => {
    const res = await fetch('/api/account/delete', {
      method: 'POST',
      credentials: 'include',
      headers: getBearerHeaders(),
    });
    if (res.ok) {
      await signOut();
      navigate('/');
    }
  };

  const used = state.usage?.resultsUsed ?? 0;
  const limit = state.usage?.resultsLimit ?? 15;
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));

  return (
    <AppShell>
      <div className="wj-book max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="wj-title text-2xl sm:text-3xl font-bold text-[var(--ink)]">{commerceText(t.account.title, locale === 'ar' ? 'الحساب والخصوصية' : 'Account & Privacy')}</h1>
          {state.authenticated && (
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut className="w-5 h-5" />
              <span>{t.nav.signOut}</span>
            </Button>
          )}
        </div>

        {/* Preferences: Language, Theme, Expert Toggle */}
        <section className="pl-ledger">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-normal text-[var(--ink)]">{t.account.language}</span>
            <div className="inline-flex rounded-lg border border-[var(--line)] p-0.5 bg-[var(--surface-2)]">
              {(['ar', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => void updatePreference({ locale: l })}
                  className={`px-3.5 py-1.5 min-h-[44px] text-xs font-bold rounded-md cursor-pointer ${
                    locale === l
                      ? 'bg-[var(--surface)] text-[var(--ink)]'
                      : 'text-[var(--ink-2)]'
                  }`}
                >
                  {l === 'ar' ? 'العربية' : 'English'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-normal text-[var(--ink)]">{t.account.theme}</span>
            <div role="radiogroup" aria-label={t.account.theme} className="inline-flex rounded-lg border border-[var(--line)] p-0.5 bg-[var(--surface-2)]">
              {(['system', 'light', 'dark'] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  role="radio"
                  aria-checked={theme === th}
                  onClick={() => void updatePreference({ theme: th })}
                  className={`px-3 py-1.5 min-h-[44px] text-xs font-bold rounded-md cursor-pointer ${
                    theme === th
                      ? 'bg-[var(--surface)] text-[var(--ink)]'
                      : 'text-[var(--ink-2)]'
                  }`}
                >
                  {t.account.themes[th]}
                </button>
              ))}
            </div>
          </div>

          {state.authenticated && (
          <label className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--line)] cursor-pointer">
              <span className="text-sm text-[var(--ink)]">{t.account.expertToggle}</span>
              <input
                type="checkbox"
                checked={expertEnabled}
                onChange={(e) =>
                  void updatePreference({ expertSuggestionsEnabled: e.target.checked })
                }
                className="w-4 h-4"
              />
            </label>
          )}
        </section>

        <AiConsentSection />
        </div>

        {!state.authenticated ? (
          <EmptyState
            title={t.auth.dialogTitle}
            description={t.auth.dialogSubtitle}
            action={
              <Button variant="primary" onClick={() => openSignInModal()}>
                {t.nav.signIn}
              </Button>
            }
          />
        ) : (
          <>
            {/* Profile & Org Quick Link */}
            <section className="pl-ledger pl-ledger-row">
              <div className="pl-ledger-id">
                <Monogram text={(state.actor?.name || '').trim().slice(0, 1).toUpperCase() || 'W'} />
                <div>
                  <p className="nm pl-serif">{state.actor?.name}</p>
                  <p className="sub" dir="ltr">
                    {state.actor?.email}
                  </p>
                </div>
              </div>
              <Link to="/org">
                <Button variant="secondary" size="sm">
                  <Building2 className="w-5 h-5" />
                  <span>{t.nav.organization}</span>
                </Button>
              </Link>
            </section>

            {/* «حسابٌ واحد»: linked Apple/Google sign-in (hidden until a provider is configured) */}
            <LinkedAccountsSection />

            {/* Monthly Usage Meter & Subscription Control */}
            <section className="pl-ledger">
              <div className="flex items-center justify-between text-sm">
                <span className="pl-serif text-lg font-bold text-[var(--ink)]">{t.account.usageTitle}</span>
                <span className="font-mono tabular-nums text-xs text-[var(--gold-ink)]">
                  {commerceVisible() && <>{planLabel(state.entitlements?.planId, locale)} · </>}{used} / {limit}
                </span>
              </div>
              <div className="pl-tier">
                <RankSeal value={`${pct}%`} />
                <div className="pl-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {commerceVisible() && (
                  <Link to="/pricing">
                    <Button variant="secondary" size="sm">
                      <CreditCard className="w-5 h-5" />
                      <span>{t.nav.pricing}</span>
                    </Button>
                  </Link>
                )}
                {commerceVisible() && state.entitlements?.planId !== 'free' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleCancelSubscription()}
                  >
                    {t.account.cancelSub}
                  </Button>
                )}
              </div>
            </section>

            {/* Invoices (web only: amounts are prices) */}
            {commerceVisible() && (
            <section className="pl-ledger">
              <h2 className="pl-serif text-lg font-bold text-[var(--ink)]">{t.account.invoicesTitle}</h2>
              {invoices.length === 0 ? (
                <p className="text-xs text-[var(--ink-3)]">
                  {locale === 'ar' ? 'لا توجد فواتير مسجلة بعد.' : 'No invoices issued yet.'}
                </p>
              ) : (
                <div className="divide-y divide-[var(--line)] text-xs">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-normal text-[var(--ink)]">{inv.description}</p>
                        <p className="text-[var(--ink-3)] font-mono" dir="ltr">
                          {inv.id}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-[var(--ink)]">
                        {inv.amountKwd} KWD
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}

            {/* Data Portability & 14-Day Soft Delete (Section 21.5) */}
            <section className="pl-ledger pl-ledger-row">
              <a href="/api/account/export" download>
                <Button variant="secondary" size="sm">
                  <Download className="w-5 h-5" />
                  <span>{t.account.exportData}</span>
                </Button>
              </a>

              {!confirmDelete ? (
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="w-5 h-5 text-[var(--danger)]" />
                  <span className="text-[var(--danger)]">{t.account.deleteAccount}</span>
                </Button>
              ) : (
                <Button variant="danger" size="sm" onClick={() => void handleScheduleDelete()}>
                  {t.account.deleteConfirm}
                </Button>
              )}
            </section>
          </>
        )}
        {/* Everything that used to live in the «More» menu and the footer. */}
        <nav aria-label={locale === 'ar' ? 'روابط' : 'Links'} className="wj-linklist">
          {[
            ...(state.authenticated ? [{ to: '/org', label: t.nav.organization, icon: Building2 }] : []),
            { to: '/experts', label: t.nav.experts, icon: Users },
            { to: '/check', label: t.nav.checkPlan, icon: Check },
            ...(commerceVisible() ? [{ to: '/pricing', label: t.nav.pricing, icon: CreditCard }] : []),
            { to: '/about', label: t.footer.about, icon: Info },
            { to: '/methodology', label: t.footer.methodology, icon: BookOpen },
            { to: '/legal/privacy', label: t.footer.privacy, icon: ShieldCheck },
            { to: '/legal/terms', label: t.footer.terms, icon: FileText },
            { to: '/legal/disclaimer', label: t.footer.disclaimer, icon: ShieldCheck },
            ...(isAdminActor ? [{ to: '/admin', label: t.nav.admin, icon: LayoutGrid }] : []),
          ].map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className="wj-linkrow">
              <Icon className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
      </div>
      <ToastNotice message={toast} onDismiss={() => setToast(null)} />
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 3. Organization & Team Management (/org)
// ---------------------------------------------------------------------------

export function OrgPage() {
  const { locale, t } = useI18n();
  const { state, openSignInModal, getBearerHeaders } = useAuth();

  const [orgData, setOrgData] = useState<{
    org: { id: string; name: string; planId: string } | null;
    members: Array<{ id: number; userUid: string; role: string; email: string; name: string }>;
    invitations: Array<{ id: string; email: string; role: string }>;
    seatsLimit: number;
  } | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviting, setInviting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadOrg = useCallback(async () => {
    if (!state.authenticated) return;
    const res = await fetch('/api/org', {
      credentials: 'include',
      headers: getBearerHeaders(),
    });
    if (res.ok) {
      setOrgData(await res.json());
    }
  }, [getBearerHeaders, state.authenticated]);

  useEffect(() => {
    void loadOrg();
  }, [loadOrg]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await fetch('/api/org/invitations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      if (res.ok) {
        const data = (await res.json()) as { inviteUrl?: string };
        setInviteEmail('');
        if (data.inviteUrl) {
          await navigator.clipboard.writeText(data.inviteUrl).catch(() => undefined);
        }
        await loadOrg();
        setToast(
          locale === 'ar'
            ? 'تم إنشاء الدعوة ونسخ رابط القبول لمرة واحدة.'
            : 'Invitation created and one-time accept link copied.',
        );
      } else if (await isDemoReadOnly(res)) {
        setToast(demoReadOnlyText(locale));
      } else {
        setToast(
          commerceText(
            locale === 'ar'
              ? 'تحقق من صلاحية الإدارة أو سعة المقاعد في باقتك.'
              : 'Check admin permissions or seat capacity on your plan.',
            locale === 'ar'
              ? 'تحقق من صلاحية الإدارة أو سعة المقاعد المتاحة.'
              : 'Check admin permissions or available seats.',
          ),
        );
      }
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    const res = await fetch(`/api/org/members/${encodeURIComponent(targetUid)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getBearerHeaders(),
    });
    if (res.ok) {
      await loadOrg();
      setToast(locale === 'ar' ? 'تمت إزالة العضو وإبطال جلسته.' : 'Member removed and session revoked.');
    } else {
      setToast((await isDemoReadOnly(res)) ? demoReadOnlyText(locale) : t.errors.forbidden);
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <h1 className="wj-title pl-serif text-2xl sm:text-3xl font-bold text-[var(--ink)]">{t.org.title}</h1>

        {!state.authenticated ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title={t.auth.dialogTitle}
            action={
              <Button variant="primary" onClick={() => openSignInModal()}>
                {t.nav.signIn}
              </Button>
            }
          />
        ) : orgData ? (
          <>
            <section className="pl-ledger pl-ledger-row">
              <div className="pl-ledger-id">
                <Monogram text={(orgData.org?.name || '').trim().slice(0, 1).toUpperCase() || 'W'} />
                <div>
                  <h2 className="nm pl-serif">{orgData.org?.name}</h2>
                  <p className="sub !text-[var(--gold-ink)] uppercase font-bold">
                    {commerceVisible() ? planLabel(orgData.org?.planId, locale) : ''}
                  </p>
                </div>
              </div>
              <div className="text-sm tabular-nums text-[var(--ink-2)]">
                {t.org.seatsUsed}:{' '}
                <strong className="text-[var(--ink)]">
                  {orgData.members.length} / {orgData.seatsLimit}
                </strong>
              </div>
            </section>

            <form
              onSubmit={(e) => void handleInvite(e)}
              className="pl-ledger"
            >
              <h3 className="pl-serif text-lg font-bold text-[var(--ink)] flex items-center gap-2">
                <User className="w-5 h-5 text-[var(--gold-ink)]" />
                <span>{t.org.inviteTitle}</span>
              </h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@organization.org"
                  className="flex-1 min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="min-h-[44px] rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="member">{orgRoleLabel('member', locale)}</option>
                  <option value="org_admin">{orgRoleLabel('org_admin', locale)}</option>
                  <option value="viewer">{orgRoleLabel('viewer', locale)}</option>
                </select>
                <Button type="submit" variant="primary" loading={inviting}>
                  {t.org.inviteBtn}
                </Button>
              </div>
            </form>

            <section className="pl-ledger">
              <h3 className="pl-serif text-lg font-bold text-[var(--ink)]">{t.org.membersTitle}</h3>
              <div className="text-sm">
                {orgData.members.length === 0 && <PolishEmpty kind="members" title={t.org.membersTitle} />}
                {orgData.members.map((m) => (
                  <div key={m.id} className="pl-member">
                    <div className="pl-ledger-id min-w-0">
                      <Monogram text={(m.name || '').trim().slice(0, 1).toUpperCase() || 'W'} />
                      <div className="min-w-0">
                        <p className="font-normal text-[var(--ink)]">{m.name}</p>
                        <p className="text-xs text-[var(--ink-3)]" dir="ltr">
                          {m.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="pl-role">
                        {orgRoleLabel(m.role, locale)}
                      </span>
                      {m.userUid !== state.actor?.uid &&
                        (state.actor?.orgRole === 'org_owner' ||
                          (state.actor?.orgRole === 'org_admin' && m.role !== 'org_owner')) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={
                              locale === 'ar'
                                ? `إزالة ${m.name}`
                                : `Remove ${m.name}`
                            }
                            onClick={() => void handleRemoveMember(m.userUid)}
                          >
                            <Trash2 className="w-5 h-5 text-[var(--danger)]" />
                          </Button>
                        )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : (
          <PolishShimmer count={2} />
        )}
      </div>
      <ToastNotice message={toast} onDismiss={() => setToast(null)} />
    </AppShell>
  );
}

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const { locale, t } = useI18n();
  const { state, openSignInModal, getBearerHeaders, refreshAuth } = useAuth();
  const navigate = useNavigate();

  const [meta, setMeta] = useState<{
    orgId: string;
    orgName: string;
    emailHint: string;
    role: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetch(`/api/invitations/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('invalid');
        setMeta(await res.json());
      })
      .catch(() => setErrorMsg(t.notFound.title))
      .finally(() => setLoading(false));
  }, [token, t.notFound.title]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/invitations/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        credentials: 'include',
        headers: getBearerHeaders(),
      });
      if (!res.ok) {
        setErrorMsg(res.status === 403 ? t.errors.forbidden : t.notFound.title);
        return;
      }
      await refreshAuth();
      navigate('/org');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-xl w-full mx-auto px-4 sm:px-6 py-12 space-y-6">
        <h1 className="wj-title text-2xl font-bold text-[var(--ink)]">{t.org.title}</h1>
        {loading && <PolishShimmer count={1} />}
        {errorMsg && <EmptyState title={errorMsg} />}
        {meta && !errorMsg && (
          <section className="pl-ledger">
            <div className="pl-ledger-id">
              <Monogram text={(meta.orgName || '').trim().slice(0, 1).toUpperCase() || 'W'} size="lg" />
              <div className="space-y-1">
              <p className="nm pl-serif">{meta.orgName}</p>
              <p className="text-xs text-[var(--ink-3)]" dir="ltr">
                {meta.emailHint} · {orgRoleLabel(meta.role, locale)}
              </p>
              </div>
            </div>
            {!state.authenticated ? (
              <Button variant="primary" onClick={() => openSignInModal()}>
                {t.nav.signIn}
              </Button>
            ) : (
              <Button variant="primary" loading={accepting} onClick={() => void handleAccept()}>
                {locale === 'ar' ? 'قبول الدعوة والانضمام' : 'Accept Invitation & Join'}
              </Button>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}


function AiConsentSection() {
  const { t, locale } = useI18n();
  const { stored, withdrawAiConsent } = useAiConsent();
  const [justWithdrawn, setJustWithdrawn] = useState(false);
  const c = t.aiConsent;
  return (
    <section
      data-testid="ai-consent-account"
      className="pl-ledger"
    >
      <h2 className="pl-serif text-lg font-bold text-[var(--ink)]">{c.accountTitle}</h2>
      {stored ? (
        <>
          <p className="text-sm text-[var(--ink-2)]">
            {c.accountGranted}
            {locale === 'ar' ? AI_RECIPIENTS[stored.recipient].nameAr : AI_RECIPIENTS[stored.recipient].nameEn}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              withdrawAiConsent();
              setJustWithdrawn(true);
            }}
          >
            {c.withdraw}
          </Button>
        </>
      ) : (
        <p className="text-sm text-[var(--ink-2)]" role="status">
          {justWithdrawn ? c.withdrawn : c.accountNone}
        </p>
      )}
      <Link to="/legal/privacy" className="inline-flex items-center min-h-[44px] text-sm underline text-[var(--ink)]">
        {c.privacyLink}
      </Link>
    </section>
  );
}
