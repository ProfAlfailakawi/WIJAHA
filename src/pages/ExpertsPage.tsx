import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck, Check, Clock, Share2, Sparkles,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import {
  Button,
  ErrorBanner,
  ResilientImage,
} from '../components/ui/Primitives';
import { Monogram, PolishEmpty, PolishShimmer } from '../components/ui/PolishArt';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { commerceVisible, followCheckoutUrl } from '../lib/appleNativeShell';

interface ExpertRecord {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  titleAr: string;
  titleEn: string;
  bioAr: string;
  bioEn: string;
  avatarUrl: string;
  roleTag: string;
}

interface ServiceRecord {
  id: string;
  owner: string;
  titleAr: string;
  titleEn: string;
  forWhomAr: string;
  forWhomEn: string;
  deliverablesAr: string[];
  deliverablesEn: string[];
  durationAr?: string | null;
  durationEn?: string | null;
  turnaroundAr?: string | null;
  turnaroundEn?: string | null;
  pricingType: 'fixed' | 'quote';
  priceAmountKwd: number | null;
}

function getExpertInitials(nameAr: string, nameEn: string, locale: 'ar' | 'en'): string {
  const raw = (locale === 'ar' ? nameAr : nameEn)
    .replace(/^(د\.|أ\.د\.|Dr\.|Prof\.)\s*/i, '')
    .trim();
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    if (locale === 'ar') {
      const cleanSecond = parts[parts.length - 1].replace(/^ال/, '');
      return `${parts[0][0]} ${cleanSecond[0] || parts[parts.length - 1][0]}`;
    }
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return (raw.slice(0, 2) || (locale === 'ar' ? 'خب' : 'EX')).toUpperCase();
}

/** First part is the designation, the rest become specialty chips. */
function splitSpecialties(title: string): { lead: string; chips: string[] } {
  const parts = title.split(/\s+و(?=ال)|\s+&\s+|\s+and\s+/i).map((p) => p.trim()).filter(Boolean);
  return { lead: parts[0] || title, chips: parts.slice(1, 4) };
}

function ExpertPhoto({ ex, locale, size }: { ex: ExpertRecord; locale: 'ar' | 'en'; size?: 'lg' }) {
  const initials = getExpertInitials(ex.nameAr, ex.nameEn, locale);
  if (!ex.avatarUrl) return <Monogram text={initials} size={size === 'lg' ? 'lg' : 'md'} />;
  return (
    <span className="pl-photo">
      <ResilientImage src={ex.avatarUrl} alt="" fallbackInitials={initials} className="w-full h-full" />
    </span>
  );
}

// ---------------------------------------------------------------------------
// 1. Experts & Advisory Directory (/experts)
// ---------------------------------------------------------------------------

export function ExpertsListPage() {
  const { locale, t } = useI18n();
  const [tab, setTab] = useState<'experts' | 'services'>('experts');
  const [experts, setExperts] = useState<ExpertRecord[]>([]);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch('/api/experts')
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: { experts: ExpertRecord[]; services: ServiceRecord[] }) => {
        setExperts(d.experts || []);
        setServices(d.services || []);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const L = (ar: string, en: string) => (locale === 'ar' ? ar : en);
  return (
    <AppShell>
      <div className="wj-book max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <header className="wj-page-head">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{t.experts.title}</h1>
        </header>

        <div className="wj-tablist" role="tablist" aria-label={L('الأقسام', 'Sections')}>
          {(['experts', 'services'] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="wj-tabbtn" onClick={() => setTab(k)}>
              {k === 'experts' ? L('الخبراء', 'Experts') : L('الخدمات', 'Services')}
            </button>
          ))}
        </div>

        {loading ? (
          <PolishShimmer count={4} />
        ) : tab === 'experts' ? (
          experts.length === 0 ? (
            <PolishEmpty kind="experts" title={failed ? L('تعذّر تحميل الخبراء، أعد المحاولة بعد قليل', 'Could not load the experts, try again shortly') : L('لا خبراء متاحون الآن', 'No experts available right now')} />
          ) : (
          <ul className="pl-plates" aria-label={L('الخبراء', 'Experts')}>
            {experts.map((ex) => {
              const { lead, chips } = splitSpecialties(locale === 'ar' ? ex.titleAr : ex.titleEn);
              return (
                <li key={ex.id}>
                  <Link to={`/experts/${ex.slug}`} className="pl-plate pl-paper" data-testid={`expert-${ex.slug}`}>
                    <ExpertPhoto ex={ex} locale={locale} />
                    <span className="pl-plate-body">
                      <span className="pl-plate-name pl-serif">{locale === 'ar' ? ex.nameAr : ex.nameEn}</span>
                      <span className="pl-plate-role">{lead}</span>
                      {chips.length > 0 && (
                        <span className="pl-chips">{chips.map((c) => <span key={c} className="pl-chip">{c}</span>)}</span>
                      )}
                      <span className="pl-plate-more">{L('الملف والخدمات', 'Profile & services')}<Share2 className="w-5 h-5 wj-flip-rtl" aria-hidden="true" /></span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          )
        ) : (
          <ul className="pl-plates" aria-label={L('الخدمات', 'Services')}>
            {services.length === 0 && <li><PolishEmpty kind="scenarios" title={L('لا خدمات متاحة الآن', 'No services available right now')} /></li>}
            {services.map((srv) => {
              const time = locale === 'ar' ? srv.turnaroundAr || srv.durationAr : srv.turnaroundEn || srv.durationEn;
              return (
                <li key={srv.id}>
                  <Link to={`/request/${srv.id}`} className="pl-plate pl-paper" data-testid={`service-${srv.id}`}>
                    <span className="pl-ledger-ico" aria-hidden="true"><Sparkles className="w-5 h-5" /></span>
                    <span className="pl-plate-body">
                      <span className="pl-plate-name pl-serif">{locale === 'ar' ? srv.titleAr : srv.titleEn}</span>
                      <span className="pl-chips">
                        {commerceVisible() && (
                          <span className="pl-chip tabular-nums">
                            {srv.pricingType === 'fixed' && srv.priceAmountKwd ? L(`${srv.priceAmountKwd} د.ك`, `${srv.priceAmountKwd} KWD`) : t.pricing.quote}
                          </span>
                        )}
                        {time && <span className="pl-chip"><Clock className="w-5 h-5" aria-hidden="true" />{time}</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 2. Single Expert Profile (/experts/:slug)
// ---------------------------------------------------------------------------

export function ExpertDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { locale, t } = useI18n();
  const navigate = useNavigate();

  const [expert, setExpert] = useState<ExpertRecord | null>(null);
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    fetch(`/api/experts/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('missing');
        return (await res.json()) as { expert: ExpertRecord; services: ServiceRecord[] };
      })
      .then((data) => {
        setExpert(data.expert);
        setServices(data.services || []);
      })
      .catch(() => setError(t.notFound.title));
  }, [slug, t.notFound.title]);

  return (
    <AppShell>
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {error && <ErrorBanner message={error} />}
        {!expert && !error && <PolishShimmer count={1} tall />}

        {expert && (
          <>
            <section className="pl-profile pl-paper">
              <ExpertPhoto ex={expert} locale={locale} size="lg" />
              <div className="space-y-3 min-w-0">
                <div>
                  <h1 className="pl-serif text-2xl font-bold text-[var(--ink)]">
                    {locale === 'ar' ? expert.nameAr : expert.nameEn}
                  </h1>
                  <p className="text-sm font-normal text-[var(--gold-ink)] mt-0.5">
                    {locale === 'ar' ? expert.titleAr : expert.titleEn}
                  </p>
                </div>
                <p className="text-sm text-[var(--ink-2)] leading-relaxed">
                  {locale === 'ar' ? expert.bioAr : expert.bioEn}
                </p>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="pl-serif text-lg font-bold text-[var(--ink)]">
                {locale === 'ar' ? 'الخدمات المتاحة مع الخبير' : 'Available Services'}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {services.map((srv) => (
                  <div
                    key={srv.id}
                    className="pl-svc pl-paper"
                  >
                    <div className="space-y-2">
                      {commerceVisible() && (
                        <p className="text-xs font-bold text-[var(--gold-ink)] tabular-nums">
                          {srv.pricingType === 'fixed' && srv.priceAmountKwd
                            ? `${srv.priceAmountKwd} KWD`
                            : t.pricing.quote}
                        </p>
                      )}
                      <h3 className="text-base font-bold text-[var(--ink)]">
                        {locale === 'ar' ? srv.titleAr : srv.titleEn}
                      </h3>
                      <p className="text-xs text-[var(--ink-2)]">
                        {locale === 'ar'
                          ? srv.turnaroundAr || srv.forWhomAr
                          : srv.turnaroundEn || srv.forWhomEn}
                      </p>
                    </div>
                    <Button variant="primary" onClick={() => navigate(`/request/${srv.id}`)}>
                      {srv.pricingType === 'fixed'
                        ? t.experts.requestService
                        : t.experts.requestQuote}
                    </Button>
                  </div>
                ))}
              </div>
              {services.length === 0 && <PolishEmpty kind="scenarios" title={locale === 'ar' ? 'لا خدمات معروضة لهذا الخبير' : 'No services listed for this expert'} />}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

// ---------------------------------------------------------------------------
// 3. Service Request Form (/request/:serviceId)
// ---------------------------------------------------------------------------

export function ServiceRequestPage() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get('projectId') || undefined;
  const trigger = searchParams.get('trigger') || 'direct';

  const { locale, t } = useI18n();
  const { state, openSignInModal, getBearerHeaders } = useAuth();

  const [service, setService] = useState<ServiceRecord | null>(null);
  const [name, setName] = useState(state.actor?.name || '');
  const [email, setEmail] = useState(state.actor?.email || '');
  const [notes, setNotes] = useState('');
  const [shareContext, setShareContext] = useState(Boolean(projectId));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  useEffect(() => {
    if (state.actor) {
      setName((prev) => prev || state.actor!.name);
      setEmail((prev) => prev || state.actor!.email);
    }
  }, [state.actor]);

  useEffect(() => {
    fetch('/api/experts')
      .then((r) => r.json())
      .then((d: { services: ServiceRecord[] }) => {
        const found = (d.services || []).find((s) => s.id === serviceId);
        if (found) setService(found);
      });
  }, [serviceId]);

  const submitRequestFlow = async () => {
    if (!serviceId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/service-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
        body: JSON.stringify({
          serviceId,
          requesterName: name.trim(),
          requesterEmail: email.trim(),
          projectId: shareContext ? projectId : undefined,
          triggerSource: trigger,
          contextShared: shareContext && projectId ? { projectId } : {},
          clientNotes: notes.trim(),
        }),
      });
      if (res.status === 401) {
        openSignInModal(() => void submitRequestFlow());
        return;
      }
      if (!res.ok) {
        setSubmitError(res.status === 403 ? t.errors.forbidden : t.errors.serverError);
        return;
      }
      const data = (await res.json()) as {
        id: string;
        checkoutSessionId?: string;
        checkoutUrl?: string;
        provider?: 'mock' | 'stripe';
      };

      if (data.checkoutSessionId && data.provider === 'mock') {
        await fetch('/api/billing/dev-mock-complete', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', ...getBearerHeaders() },
          body: JSON.stringify({ sessionId: data.checkoutSessionId }),
        });
        setTicketId(data.id);
      } else if (followCheckoutUrl(data.checkoutUrl)) {
        window.location.assign(data.checkoutUrl as string);
      } else {
        setTicketId(data.id);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!state.authenticated) {
      openSignInModal(() => void submitRequestFlow());
      return;
    }
    await submitRequestFlow();
  };

  return (
    <AppShell>
      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
        <header className="space-y-1.5">
          <p className="text-xs font-bold text-[var(--gold-ink)] flex items-center gap-1.5">
            <BadgeCheck className="w-5 h-5" />
            <span>{t.experts.requestFormTitle}</span>
          </p>
          <h1 className="text-2xl font-bold text-[var(--ink)]">
            {service
              ? locale === 'ar'
                ? service.titleAr
                : service.titleEn
              : t.experts.requestFormTitle}
          </h1>
        </header>

        {ticketId ? (
          <div className="rounded-2xl border border-[var(--gold)] bg-[var(--surface)] p-8 text-center space-y-4">
            <Check className="w-10 h-10 text-[var(--success)] mx-auto" />
            <h2 className="text-lg font-bold text-[var(--ink)]">{t.experts.requestSuccess}</h2>
            <p className="text-xl font-mono font-bold text-[var(--gold-ink)] tabular-nums" dir="ltr">
              {ticketId}
            </p>
            <Link to="/experts">
              <Button variant="secondary">{t.nav.experts}</Button>
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4"
          >
            {submitError && <ErrorBanner message={submitError} />}
            {service?.pricingType === 'fixed' && commerceVisible() && (
              <div className="rounded-lg bg-[var(--surface-2)] p-3.5 text-xs text-[var(--ink-2)] flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[var(--gold-ink)] shrink-0" />
                <span>
                  {t.experts.fixedPayNotice} ({service.priceAmountKwd} KWD)
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[var(--ink)]">
                {t.experts.nameLabel}
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[var(--ink)]">
                {t.experts.emailLabel}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[var(--ink)]">
                {t.experts.notesLabel}
              </label>
              <textarea
                rows={4}
                required
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3.5 text-sm text-[var(--ink)]"
              />
            </div>

            {projectId && (
              <label className="flex items-center gap-2.5 text-xs text-[var(--ink-2)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareContext}
                  onChange={(e) => setShareContext(e.target.checked)}
                  className="w-4 h-4"
                />
                <span>{t.experts.shareContextCheck}</span>
              </label>
            )}

            <Button type="submit" variant="primary" loading={submitting} className="w-full">
              {t.experts.submitRequest}
            </Button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
