import React, { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Armchair, ArrowLeft, ArrowRight, Building2, CalendarDays, Gift, Handshake, Mail, MapPin, PenLine, Plane, Search, ShieldCheck, Users, Utensils, type LucideIcon,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { BRAND } from '../config/brand';
import { AppShell } from '../components/layout/AppShell';
import { BrandLookbook } from '../components/home/BrandLookbook';
import { WijahaEmblem } from '../components/ui/Primitives';
import { useI18n } from '../lib/i18n';
import { previewUnderstanding, type PreviewIcon } from '../lib/understanding-preview';
import { NATIVE_DRAFT_EVENT } from '../native/nativeData';

// The home is the search engine only (owner, Dec 2026). The live majlis, the «اليوم» line, the
// examples, the how-it-works link and the doors live on their own pages (see HomePage.test.ts).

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
  return (
    <AppShell minimalHome>
      <section className="wj-home relative flex-1 flex flex-col items-center px-4 sm:px-6 pt-6 pb-10 sm:pb-14">
        <Pattern />
        <div className="relative w-full max-w-2xl mx-auto my-auto text-center">
          <div className="wj-home-logo inline-flex flex-col items-center gap-2">
            <div className="inline-flex items-center justify-center gap-2.5">
              <WijahaEmblem className="w-14 h-14 sm:w-16 sm:h-16" />
              <BrandLookbook />
            </div>
            <span className="wj-home-wordmark wj-display text-4xl sm:text-5xl leading-none text-[var(--ink)]">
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
              {understood.length > 0 && (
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
              )}
            </div>
          </form>
        </div>
      </section>
    </AppShell>
  );
}
