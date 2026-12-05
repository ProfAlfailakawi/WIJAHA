import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarPlus, Copy, Download, Mail, MoonStar, TriangleAlert } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Dialog } from '../components/ui/Primitives';
import { downloadBlob } from '../components/visuals/export.ts';
import { tr } from '../components/visuals/svg-kit.tsx';
import { useI18n } from '../lib/i18n';
import { Sheet } from '../components/ui/Sheet';
import { COUNTRY_NAMES, COVERED, fallsOnWeekend, greetingDraft, makeIcs, SOURCE_LINKS, upcomingOccasions, type Upcoming } from '../shared/occasions.ts';

const KEY = 'wijaha.partners.v1';
const GULF = ['KW', 'SA', 'AE', 'QA', 'BH', 'OM'];

function loadPartners(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as string[] | null;
    return Array.isArray(v) && v.every((c) => COVERED.includes(c)) && v.length > 0 ? v : GULF;
  } catch {
    return GULF;
  }
}

/** Regional-indicator flag for an ISO country code (falls back to the letters where flags are not drawn). */
const flagOf = (c: string) => String.fromCodePoint(...[...c.toUpperCase()].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

const KIND_STYLE: Record<string, { tint: string; color: string; ar: string; en: string }> = {
  national: { tint: 'var(--gold-tint)', color: 'var(--gold-ink)', ar: 'وطنية', en: 'National' },
  commemoration: { tint: 'var(--surface-2)', color: 'var(--ink-2)', ar: 'تذكار', en: 'Commemoration' },
  religious: { tint: "color-mix(in srgb, var(--success) 12%, var(--surface))", color: "var(--success)", ar: 'دينية', en: 'Religious' },
};

function whenLabel(days: number, ar: boolean): string {
  if (days === 0) return ar ? 'اليوم' : 'Today';
  if (days === 1) return ar ? 'غداً' : 'Tomorrow';
  if (days === 2 && ar) return 'بعد يومين';
  return ar ? `بعد ${days} يوماً` : `In ${days} days`;
}

function adviceFor(u: Upcoming, ar: boolean): string {
  const id = u.def.id;
  if (id === 'REL-RAMADAN') return ar ? 'ابدأ إعادة جدولة الاجتماعات قبله بأسبوعين.' : 'Start rescheduling meetings two weeks before.';
  if (u.def.sensitive) return ar ? 'تجنّب الفعاليات الاحتفالية في هذا اليوم.' : 'Avoid celebratory events on this day.';
  if (id === 'REL-FITR' || id === 'REL-ADHA') return ar ? 'لا تجدول شيئاً خلال أربعة أيام تقريباً حول التاريخ.' : 'Schedule nothing for about four days around the date.';
  if (u.def.kind === 'commemoration') return ar ? 'احترم المناسبة: لا فعاليات احتفالية ولا رسائل تهنئة.' : 'Respect the occasion: no celebratory events or greetings.';
  return ar ? 'لا تجدول اجتماعاً مع شركائك في هذا اليوم، وأرسل التهنئة قبله بيوم أو يومين.' : 'Do not schedule a meeting with partners that day, and send your greeting a day or two before.';
}

export function OccasionsPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [partners, setPartners] = useState<string[]>(loadPartners);
  const [religious, setReligious] = useState(true);
  const [draftFor, setDraftFor] = useState<Upcoming | null>(null);
  const [draftText, setDraftText] = useState('');
  const [copied, setCopied] = useState(false);
  const [selected, setSelected] = useState<Upcoming | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(partners));
    } catch {
      /* not remembered in private mode */
    }
  }, [partners]);

  const today = useMemo(() => new Date(), []);
  const items = useMemo(() => upcomingOccasions({ from: today, days: 380, countries: partners, includeReligious: religious }), [today, partners, religious]);
  const next = items.slice(0, 3);

  const fmt = useMemo(() => new Intl.DateTimeFormat(ar ? 'ar-u-nu-latn-ca-gregory' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long', timeZone: 'UTC' }), [ar]);
  const monthFmt = useMemo(() => new Intl.DateTimeFormat(ar ? 'ar-u-nu-latn-ca-gregory' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), [ar]);

  const groups = useMemo(() => {
    const m = new Map<string, Upcoming[]>();
    for (const it of items) {
      const k = monthFmt.format(it.date);
      m.set(k, [...(m.get(k) ?? []), it]);
    }
    return [...m.entries()];
  }, [items, monthFmt]);

  const togglePartner = (c: string) => setPartners((p) => (p.includes(c) ? (p.length > 1 ? p.filter((x) => x !== c) : p) : [...p, c]));

  const openDraft = (u: Upcoming) => {
    setDraftFor(u);
    setDraftText(greetingDraft(u.def, u.country, ar ? 'ar' : 'en') ?? '');
    setCopied(false);
  };

  const downloadIcs = (list: Upcoming[], name: string) =>
    downloadBlob(new Blob([makeIcs(list, ar ? 'ar' : 'en')], { type: 'text/calendar;charset=utf-8' }), name);

  const nameOf = (u: Upcoming) => tr(locale, u.def.nameAr, u.def.nameEn);
  const countryOf = (u: Upcoming) => (u.country ? tr(locale, COUNTRY_NAMES[u.country].ar, COUNTRY_NAMES[u.country].en) : tr(locale, 'كل الدول', 'All countries'));

  const btn = 'min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors';
  const sel = selected;

  return (
    <AppShell>
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <header className="wj-page-head">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{ar ? 'رادار المناسبات' : 'Occasions radar'}</h1>
        </header>

        <div className="wj-tool-grid">
          <div className="space-y-6 min-w-0">
            <section aria-label={ar ? 'شركائي' : 'My partners'} className="space-y-3">
              <div className="wj-chiprow-scroll" role="group" aria-label={ar ? 'الدول' : 'Countries'}>
                {COVERED.map((c) => (
                  <button key={c} type="button" aria-pressed={partners.includes(c)} className="wj-chip wj-chip-btn wj-chip-toggle" onClick={() => togglePartner(c)} data-testid={`partner-${c}`}>
                    <span aria-hidden="true">{flagOf(c)}</span>
                    {tr(locale, COUNTRY_NAMES[c].ar, COUNTRY_NAMES[c].en)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="wj-chip wj-chip-btn wj-chip-toggle" aria-pressed={JSON.stringify(partners) === JSON.stringify(GULF)} onClick={() => setPartners(GULF)}>{ar ? 'الخليج' : 'Gulf'}</button>
                <button type="button" className="wj-chip wj-chip-btn wj-chip-toggle" aria-pressed={partners.length === COVERED.length} onClick={() => setPartners(COVERED)}>{ar ? 'الكل' : 'All'}</button>
                <label className="wj-chip wj-chip-btn">
                  <input type="checkbox" checked={religious} onChange={(e) => setReligious(e.target.checked)} className="accent-[var(--gold)] w-5 h-5" aria-label={ar ? 'المناسبات الدينية' : 'Religious occasions'} />
                  <MoonStar className="w-5 h-5 text-[var(--gold-ink)]" strokeWidth={1.5} aria-hidden="true" />
                  {ar ? 'دينية' : 'Religious'}
                </label>
              </div>
            </section>

            {next.length > 0 && (
              <section aria-label={ar ? 'الأقرب' : 'Next up'} className="wj-next-row">
                {next.map((u, i) => (
                  <button key={`${u.def.id}-${u.country}-${i}`} type="button" className="wj-next" onClick={() => setSelected(u)} data-testid="next-card" aria-haspopup="dialog">
                    <span className="wj-next-when tabular-nums" data-testid="countdown">{whenLabel(u.daysUntil, ar)}</span>
                    <span className="wj-next-name">{u.country && <span aria-hidden="true">{flagOf(u.country)} </span>}{nameOf(u)}</span>
                  </button>
                ))}
              </section>
            )}

            <section aria-labelledby="all-h" className="space-y-3">
              <h2 id="all-h" className="text-lg font-bold text-[var(--ink)]">{ar ? 'السنة القادمة' : 'The year ahead'}</h2>
              {groups.length === 0 && <p className="text-sm text-[var(--ink-3)]">{ar ? 'لا مناسبات ضمن هذا الاختيار.' : 'No occasions for this selection.'}</p>}
              <div className="wj-timeline" role="list">
                {groups.map(([month, list]) => (
                  <div key={month} className="wj-tl-month" role="listitem">
                    <span className="wj-tl-label">{month}</span>
                    <div className="wj-tl-days">
                      {list.map((u, i) => {
                        const k = KIND_STYLE[u.def.kind];
                        return (
                          <button key={`${u.def.id}-${u.country}-${i}`} type="button" className="wj-tl-day" onClick={() => setSelected(u)} data-testid="occasion-row" aria-haspopup="dialog"
                            aria-label={`${nameOf(u)} · ${countryOf(u)} · ${fmt.format(u.date)}`} style={{ ['--k' as string]: k.color }}>
                            <span className="wj-tl-num tabular-nums">{u.date.getUTCDate()}</span>
                            <span className="wj-tl-flag" aria-hidden="true">{u.country ? flagOf(u.country) : '☾'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6 space-y-4" aria-label={ar ? 'التقويم' : 'Calendar'}>
            <p className="text-sm text-[var(--ink-2)] inline-flex items-center gap-2"><CalendarDays className="w-5 h-5 text-[var(--gold-ink)]" strokeWidth={1.5} aria-hidden="true" />{ar ? `${items.length} مناسبة في 12 شهراً` : `${items.length} occasions in 12 months`}</p>
            <ul className="flex flex-wrap gap-3 text-sm text-[var(--ink-2)]" aria-label={ar ? 'الألوان' : 'Legend'}>
              {Object.entries(KIND_STYLE).map(([key, k]) => (
                <li key={key} className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-full" style={{ background: k.color }} aria-hidden="true" />{tr(locale, k.ar, k.en)}</li>
              ))}
            </ul>
            <button type="button" className={btn} onClick={() => downloadIcs(items, 'wijaha-occasions.ics')} disabled={items.length === 0} data-testid="ics-all">
              <Download className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
              {ar ? 'حمّل التقويم' : 'Download calendar'}
            </button>
          </aside>
        </div>
      </div>

      <Sheet open={Boolean(sel)} onClose={() => setSelected(null)} title={sel ? nameOf(sel) : ''} id="occ-day">
        {sel && (() => {
          const k = KIND_STYLE[sel.def.kind];
          const note = tr(locale, sel.def.noteAr ?? '', sel.def.noteEn ?? '');
          const draft = greetingDraft(sel.def, sel.country, ar ? 'ar' : 'en');
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full px-3 min-h-[32px] text-sm font-bold" style={{ background: k.tint, color: k.color }}>{tr(locale, k.ar, k.en)}</span>
                <span className="text-sm font-bold text-[var(--ink-2)]">{sel.country && <span aria-hidden="true">{flagOf(sel.country)} </span>}{countryOf(sel)}</span>
              </div>
              <p className="text-3xl font-bold tabular-nums text-[var(--ink)]">{whenLabel(sel.daysUntil, ar)}</p>
              <p className="text-sm text-[var(--ink-2)]">{fmt.format(sel.date)}{sel.approx && ` · ${ar ? `تقريبي (${sel.hijriLabel} هـ)` : `approx. (${sel.hijriLabel} AH)`}`}</p>
              {fallsOnWeekend(sel.country, sel.date) && (
                <p className="text-sm text-[var(--fx-wood)] flex items-start gap-2"><TriangleAlert className="w-5 h-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />{ar ? 'يوافق عطلتهم الأسبوعية؛ قد تُنقل العطلة.' : 'Falls on their weekend; the holiday may be moved.'}</p>
              )}
              <p className="text-[var(--ink)] leading-relaxed">{adviceFor(sel, ar)}</p>
              {note && <p className="text-sm text-[var(--ink-3)] leading-relaxed">{note}</p>}
              {!sel.def.verified && <p className="text-sm text-[var(--fx-wood)]">{ar ? 'لم يُؤكَّد التاريخ من مصدر منشور بعد.' : 'Date not yet confirmed from a published source.'}</p>}
              {(sel.def.sourceIds ?? []).length > 0 && (
                <p className="text-sm text-[var(--ink-3)]">
                  {ar ? 'المصدر: ' : 'Source: '}
                  {(sel.def.sourceIds ?? []).map((id, idx) => (
                    <React.Fragment key={id}>
                      {idx > 0 && ' · '}
                      <a href={SOURCE_LINKS[id].url} target="_blank" rel="noopener noreferrer" className="underline hover:text-[var(--ink)]">{SOURCE_LINKS[id].title}</a>
                    </React.Fragment>
                  ))}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {draft && (
                  <button type="button" className={btn} onClick={() => { const u = sel; setSelected(null); openDraft(u); }} data-testid="draft-btn">
                    <Mail className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                    {ar ? 'تهنئة' : 'Greeting'}
                  </button>
                )}
                <button type="button" className={btn} onClick={() => downloadIcs([sel], `wijaha-${sel.def.id}.ics`)}>
                  <CalendarPlus className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
                  {ar ? 'للتقويم' : 'Calendar'}
                </button>
              </div>
              {sel.def.kind === 'religious' && <p className="text-sm text-[var(--ink-3)]">{ar ? 'التاريخ الهجري قد يختلف يوماً بحسب رؤية الهلال.' : 'The Hijri date can differ by a day with moon sighting.'}</p>}
            </div>
          );
        })()}
      </Sheet>

      <Dialog open={Boolean(draftFor)} onClose={() => setDraftFor(null)} title={draftFor ? `${nameOf(draftFor)} · ${countryOf(draftFor)}` : ''} subtitle={ar ? 'مسودة تهنئة قابلة للتعديل' : 'An editable greeting draft'}>
        <div className="space-y-3">
          <textarea value={draftText} onChange={(e) => setDraftText(e.target.value)} rows={10} aria-label={ar ? 'نص التهنئة' : 'Greeting text'} className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-3 text-sm leading-relaxed" data-testid="draft-text" />
          <p className="text-xs text-[var(--ink-3)]">{ar ? 'املأ الاسم واللقب الدقيق من دليل المراسم قبل الإرسال.' : 'Fill in the exact name and title from the protocol guide before sending.'}</p>
          <button
            type="button"
            className={btn}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(draftText);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            <Copy className="w-4 h-4" aria-hidden="true" />
            {copied ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'انسخ النص' : 'Copy text'}
          </button>
        </div>
      </Dialog>
    </AppShell>
  );
}
