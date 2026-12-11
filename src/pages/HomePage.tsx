import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  Armchair, ArrowLeft, ArrowRight, Building2, CalendarDays, FolderOpen, Gift, Handshake, Mail, MapPin, PenLine, Plane, Search, ShieldCheck, Users, Utensils, type LucideIcon,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { BRAND } from '../config/brand';
import { AppShell } from '../components/layout/AppShell';
import { WijahaEmblem } from '../components/ui/Primitives';
import { useAuth } from '../lib/auth-client';
import { useI18n } from '../lib/i18n';
import { previewUnderstanding, type PreviewIcon } from '../lib/understanding-preview';
import { NATIVE_DRAFT_EVENT } from '../native/nativeData';
import { tipOfDay } from '../shared/today.ts';
import type { Guest } from '../shared/visuals/precedence.ts';

// The live majlis sits below the first screen: its code loads after the search, not with it.
const LiveMajlis = lazy(() => import('../components/visuals/LiveMajlis').then((m) => ({ default: m.LiveMajlis })));
const HomeDoors = lazy(() => import('../components/home/HomeDoors').then((m) => ({ default: m.HomeDoors })));

const DRAFT_QUERY_KEY = 'wijaha_draft_query';

/**
 * The page title is one short line. Set to false to drop it and let the rotating
 * placeholder in the search field carry the promise (phase 1, option B).
 */
const SHOW_TITLE = true;

const CHIP_ICONS: Record<PreviewIcon, LucideIcon> = {
  delegation: Handshake, meal: Utensils, signing: PenLine, gift: Gift, invite: Mail, trip: Plane,
  seating: Armchair, country: MapPin, count: Users, when: CalendarDays, venue: Building2, level: ShieldCheck,
};

/** Eight-point star lattice, very faint, behind the search. */
function Pattern() {
  return (
    <svg className="wj-home-pattern" width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id="wjstar" width="72" height="72" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="var(--gold)" strokeWidth="1">
            <rect x="18" y="18" width="36" height="36" />
            <rect x="18" y="18" width="36" height="36" transform="rotate(45 36 36)" />
            <circle cx="36" cy="36" r="6" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#wjstar)" />
    </svg>
  );
}

export function HomePage() {
  const { locale, dir, t } = useI18n();
  const { state } = useAuth();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const ar = locale === 'ar';
  const L = (a: string, e: string) => (ar ? a : e);

  const [query, setQuery] = useState<string>(() =>
    typeof window === 'undefined' ? '' : window.sessionStorage.getItem(DRAFT_QUERY_KEY) || '',
  );
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  /** The example line fades out, swaps, fades in (CSS on ::placeholder); reduced motion never rotates at all. */
  const [placeholderFading, setPlaceholderFading] = useState(false);
  // The Apple app wrote a draft into this box (Siri / Shortcuts): show it; the person presses send.
  useEffect(() => {
    const onDraft = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (typeof d === 'string') setQuery(d);
    };
    window.addEventListener(NATIVE_DRAFT_EVENT, onDraft);
    return () => window.removeEventListener(NATIVE_DRAFT_EVENT, onDraft);
  }, []);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const understood = useMemo(() => previewUnderstanding(query, locale), [query, locale]);

  useEffect(() => {
    if (reducedMotion || query.length > 0) return;
    let swap = 0;
    const id = window.setInterval(() => {
      setPlaceholderFading(true);
      swap = window.setTimeout(() => {
        setPlaceholderIdx((i) => (i + 1) % t.home.placeholders.length);
        setPlaceholderFading(false);
      }, 200);
    }, 6000);
    return () => { window.clearInterval(id); window.clearTimeout(swap); setPlaceholderFading(false); };
  }, [reducedMotion, query.length, t.home.placeholders.length]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 168)}px`;
  }, [query]);

  const submitSearch = (raw: string) => {
    const s = raw.trim();
    if (s.length < 2 || s.length > 2000) return;
    window.sessionStorage.setItem(DRAFT_QUERY_KEY, s);
    const go = () => navigate(`/r/live?q=${encodeURIComponent(s)}`);
    // The one page transition: the query box becomes the result title.
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !reducedMotion) doc.startViewTransition(() => flushSync(go));
    else go();
  };
  const SendIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const exampleIcons = [Utensils, Handshake, Plane];
  const recent = state.authenticated ? (state.recentProjects ?? []).slice(0, 3) : [];
  const tip = useMemo(() => tipOfDay(new Date()), []);
  /** Sample guests for the home majlis: one per rank, so every drop teaches one rule. */
  const sampleGuests = useMemo<Guest[]>(() => (ar
    ? [{ id: 'g1', name: 'سالم', title: 'سفير' }, { id: 'g2', name: 'خالد', title: 'وزير' }, { id: 'g3', name: 'نورة', title: 'مستشار' }, { id: 'g4', name: 'فهد', title: 'وكيل وزارة' }]
    : [{ id: 'g1', name: 'Salem', title: 'Ambassador' }, { id: 'g2', name: 'Khalid', title: 'Minister' }, { id: 'g3', name: 'Noura', title: 'Adviser' }, { id: 'g4', name: 'Fahad', title: 'Undersecretary' }]), [ar]);

  return (
    <AppShell minimalHome>
      <section className="wj-home relative flex-1 flex flex-col items-center px-4 sm:px-6 pt-6 pb-2">
        <Pattern />
        <div className="relative w-full max-w-2xl mx-auto my-auto text-center">
          <div className="wj-home-logo inline-flex flex-col items-center gap-2">
            <WijahaEmblem className="w-14 h-14 sm:w-16 sm:h-16" />
            <span className="wj-display text-4xl sm:text-5xl leading-none text-[var(--ink)]">
              {ar ? BRAND.nameAr : BRAND.nameEn}
            </span>
          </div>

          {SHOW_TITLE ? (
            <h1 className="mt-4 text-xl sm:text-2xl font-normal text-[var(--ink-2)]">{t.home.promise}</h1>
          ) : (
            <h1 className="sr-only">{t.home.promise}</h1>
          )}

          <form onSubmit={(e) => { e.preventDefault(); submitSearch(query); }} className="mt-6 sm:mt-8 text-start">
            <div className="wj-home-search flex items-end gap-1.5">
              <span className="wj-home-search-icon" aria-hidden="true"><Search className="w-5 h-5" /></span>
              <label htmlFor="wijaha-home-search" className="sr-only">{ar ? BRAND.promiseAr : BRAND.promiseEn}</label>
              <textarea
                id="wijaha-home-search" ref={textareaRef} rows={1} maxLength={2000} value={query}
                onChange={(e) => { setQuery(e.target.value); window.sessionStorage.setItem(DRAFT_QUERY_KEY, e.target.value); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submitSearch(query); } }}
                placeholder={t.home.placeholders[placeholderIdx]}
                data-fading={placeholderFading || undefined}
                className="wj-home-input flex-1 min-w-0 resize-none bg-transparent focus:outline-none"
              />
              <button
                type="submit" disabled={query.trim().length < 2} aria-label={t.home.sendAria}
                className="wj-home-send"
              >
                <SendIcon className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="wj-home-chips" aria-live="polite">
              {understood.length > 0 ? (
                  <div className="wj-home-chiprow">
                    <span className="text-sm font-bold text-[var(--gold-ink)] me-1">{L('فهمنا:', 'We understood:')}</span>
                    {understood.map((c) => {
                      const I = CHIP_ICONS[c.icon];
                      return (
                        <span key={c.key} className="wj-chip">
                          <I className="w-4 h-4 text-[var(--gold-ink)]" aria-hidden="true" />
                          {c.label}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div className="wj-home-chiprow">
                    {t.home.examples.map((ex, i) => {
                      const I = exampleIcons[i % exampleIcons.length];
                      return (
                        <button key={i} type="button" onClick={() => { setQuery(ex.query); submitSearch(ex.query); }} className="wj-chip wj-chip-btn">
                          <I className="w-4 h-4 text-[var(--gold-ink)]" aria-hidden="true" />
                          {ex.label}
                        </button>
                      );
                    })}
                  </div>
                )}
            </div>
          </form>

          <p className="wj-today" data-testid="home-today">
            <span className="wj-today-label">{L('اليوم', 'Today')}</span>
            {recent.length > 0 ? (
              <span>{L('أكمل من حيث توقفت: ', 'Pick up where you left off: ')}<Link to={`/projects/${recent[0].id}`} className="wj-today-link">{recent[0].title}</Link></span>
            ) : (
              <span>{ar ? tip.ar : tip.en}</span>
            )}
          </p>

          {recent.length > 0 && (
            <nav aria-label={t.home.recentProjects} className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {recent.map((p) => (
                <Link key={p.id} to={`/projects/${p.id}`} className="wj-recent" title={p.title}>
                  <FolderOpen className="w-5 h-5 text-[var(--gold-ink)] shrink-0" aria-hidden="true" />
                  <span className="truncate">{p.title}</span>
                </Link>
              ))}
            </nav>
          )}
        </div>

        <Link to="/about" className="wj-home-how">{L('كيف تعمل وجاهة؟', 'How does Wijaha work?')}</Link>
      </section>
      <div className="wj-home-majlis px-4 sm:px-6 pb-8">
        <div className="max-w-3xl mx-auto">
          <Suspense fallback={<div className="wj-home-majlis-slot" aria-hidden="true" />}>
            <LiveMajlis guests={sampleGuests} hostName={L('المضيف', 'Host')} ar={ar} maxGuests={4} />
          </Suspense>
          <p className="mt-3 text-center">
            <Link to="/seating" className="wj-home-how">{L('رتّب ضيوفك أنت في مولّد الجلوس', 'Seat your own guests in the seating studio')}</Link>
          </p>
        </div>
        <div className="max-w-5xl mx-auto mt-8">
          <Suspense fallback={null}>
            <HomeDoors ar={ar} />
          </Suspense>
        </div>
      </div>
    </AppShell>
  );
}
