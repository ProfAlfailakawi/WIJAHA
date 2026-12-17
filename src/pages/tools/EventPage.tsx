import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Armchair, CalendarDays, Check, Circle, Copy, Mail, Moon, Play, Radio,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { Sheet } from '../../components/ui/Sheet';
import { DateTimeField } from '../../components/ui/Pickers';
import { downloadBlob } from '../../components/visuals/export.ts';
import { tr } from '../../components/visuals/svg-kit.tsx';
import { EventNight, type NightStep } from '../../components/visuals/EventNight';
import { EventReviewSeal } from '../../components/visuals/EventReviewSeal';
import { RehearsalStage } from '../../components/visuals/RehearsalStage';
import { useI18n } from '../../lib/i18n';
import { COUNTRY_NAMES, fallsOnWeekend } from '../../shared/occasions.ts';
import { buildInvitation, clashesFor, EMPTY_EVENT, eventIcs, parseStart, readiness, type EventFile } from '../../shared/tools/event.ts';
import { buildSchedule, TEMPLATES } from '../../shared/tools/live.ts';
import { btn, btnPrimary, card, input, Page, ToolHero } from './ui';
import { publishEventGlance } from '../../native/eventGlance.ts';

const KEY = 'wijaha.event.v1';
const GULF = ['KW', 'SA', 'AE', 'QA', 'BH', 'OM'];

function load(): EventFile {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<EventFile> | null;
    return { ...EMPTY_EVENT, ...(v ?? {}) };
  } catch {
    return EMPTY_EVENT;
  }
}
function readPartners(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem('wijaha.partners.v1') ?? 'null') as string[] | null;
    return Array.isArray(v) && v.length ? v : GULF;
  } catch {
    return GULF;
  }
}
function readGuests(): number {
  try {
    const v = JSON.parse(localStorage.getItem('wijaha.seating.v1') ?? 'null') as { guests?: unknown[] } | null;
    return Array.isArray(v?.guests) ? v!.guests!.length : 0;
  } catch {
    return 0;
  }
}

export function EventPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const lang = ar ? 'ar' : 'en';
  const [ev, setEv] = useState<EventFile>(load);
  const [copied, setCopied] = useState(false);
  const [invOpen, setInvOpen] = useState(false);
  const [night, setNight] = useState(false);
  const [rehOpen, setRehOpen] = useState(false);
  const partners = useMemo(readPartners, []);
  const guests = useMemo(readGuests, []);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(ev));
    } catch {
      /* not remembered */
    }
  }, [ev]);

  const set = (k: keyof EventFile) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setEv((x) => ({ ...x, [k]: e.target.value }));
  const clashes = useMemo(() => clashesFor(ev, partners), [ev, partners]);
  const items = useMemo(() => readiness(ev, { guests, clashes }), [ev, guests, clashes]);
  // iPhone app only: the date and what is left, for the Home Screen widgets (never the typed text).
  useEffect(() => publishEventGlance(ev, items, ar), [ev, items, ar]);
  const done = items.filter((i) => i.ok).length;
  const text = useMemo(() => buildInvitation(ev, lang), [ev, lang]);
  const ics = useMemo(() => eventIcs(ev, lang), [ev, lang]);
  const template = TEMPLATES.find((t) => t.id === ev.templateId) ?? TEMPLATES[0];
  const nightSteps = useMemo<NightStep[]>(() => {
    const p = parseStart(ev.start);
    const base = p ? new Date(p.y, p.m - 1, p.d, p.hh, p.mm) : null;
    const clock = new Intl.DateTimeFormat(ar ? 'ar-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    const sched = buildSchedule(template, base ?? new Date());
    return sched.map((st) => ({ ar: st.ar, en: st.en, noteAr: st.noteAr, noteEn: st.noteEn, time: base ? clock.format(st.start) : undefined }));
  }, [template, ev.start, ar]);
  const nightStart = useMemo(() => {
    const p = parseStart(ev.start);
    if (!p) return 0;
    const now = Date.now();
    const base = new Date(p.y, p.m - 1, p.d, p.hh, p.mm).getTime();
    let k = 0;
    template.steps.forEach((st, i) => { if (base + st.at * 60_000 <= now) k = i; });
    return k;
  }, [template, ev.start, night]); // eslint-disable-line react-hooks/exhaustive-deps
  const liveLink = `/live?t=${encodeURIComponent(ev.templateId)}${ev.start ? `&s=${encodeURIComponent(ev.start)}` : ''}`;

  const Field = ({ k, label, type = 'text', ph }: { k: keyof EventFile; label: string; type?: string; ph?: string }) => (
    <label className="block text-sm font-bold text-[var(--ink)]">
      {label}
      <input className={`${input} mt-1`} type={type} value={ev[k]} onChange={set(k)} placeholder={ph} data-testid={`ev-${k}`} />
    </label>
  );

  return (
    <AppShell>
      <Page>
        <ToolHero title={ar ? 'أدخل فعاليتك مرة واحدة' : 'Enter your event once'} />
        <div className="-mt-3"><EventReviewSeal ar={ar} /></div>

        <div className="wj-tool-grid">
          <section className={`${card} grid grid-cols-2 gap-3 sm:gap-4`} aria-label={ar ? 'بيانات الفعالية' : 'Event details'}>
            <div className="col-span-2"><Field k="name" label={ar ? 'اسم الفعالية' : 'Event name'} ph={ar ? 'حفل استقبال وفد…' : 'Reception for the delegation…'} /></div>
            <label className="block col-span-2 sm:col-span-1 text-sm font-bold text-[var(--ink)]">
              {ar ? 'النوع' : 'Type'}
              <select className={`${input} mt-1`} value={ev.templateId} onChange={set('templateId')} data-testid="ev-templateId">
                {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{tr(locale, t.ar, t.en)}</option>)}
              </select>
            </label>
            <div className="col-span-2 sm:col-span-1"><DateTimeField value={ev.start} onChange={(v) => setEv((x) => ({ ...x, start: v }))} label={ar ? 'التاريخ والوقت' : 'Date and time'} ar={ar} testId="ev-start" /></div>
            <div className="col-span-2"><Field k="venue" label={ar ? 'المكان' : 'Venue'} /></div>
            <Field k="hostTitle" label={ar ? 'لقب المضيف' : 'Host title'} ph={ar ? 'سعادة' : 'H.E.'} />
            <Field k="hostName" label={ar ? 'اسم المضيف' : 'Host name'} />
            <Field k="dress" label={ar ? 'الزي' : 'Dress code'} />
            <Field k="rsvp" label={ar ? 'تأكيد الحضور (بريد/رقم)' : 'RSVP (email/phone)'} />
            <p className="col-span-2 text-sm text-[var(--ink-3)]">{ar ? 'يُحفظ في متصفحك فقط.' : 'Saved in your browser only.'}</p>
          </section>

          <aside className="space-y-6">
            <section className={`${card} space-y-3`} aria-labelledby="ready-h">
              <h2 id="ready-h" className="text-xl font-bold text-[var(--ink)]">{ar ? `الجاهزية: ${done} من ${items.length}` : `Readiness: ${done} of ${items.length}`}</h2>
              <ul className="space-y-1.5" data-testid="ev-ready">
                {items.map((i) => (
                  <li key={i.id} className="flex items-start gap-2 text-[var(--ink)]" data-ok={i.ok}>
                    {i.ok ? <Check className="w-5 h-5 text-[var(--success)] shrink-0" aria-label={ar ? 'تم' : 'Done'} /> : <Circle className="w-5 h-5 text-[var(--ink-3)] shrink-0" aria-label={ar ? 'لم يتم' : 'Not done'} />}
                    <span>{tr(locale, i.ar, i.en)}</span>
                  </li>
                ))}
              </ul>
              {clashes.length > 0 && (
                <div role="alert" className="rounded-2xl border border-[var(--danger)] p-3 space-y-1" data-testid="ev-clash">
                  <p className="font-bold text-[var(--danger)]">{ar ? 'تنبيه: تاريخك يصادف:' : 'Warning: your date falls on:'}</p>
                  {clashes.map((c) => (
                    <p key={c.def.id + (c.country ?? '')} className="text-[var(--ink)]">
                      {tr(locale, c.def.nameAr, c.def.nameEn)} — {c.country ? tr(locale, COUNTRY_NAMES[c.country].ar, COUNTRY_NAMES[c.country].en) : tr(locale, 'كل الدول', 'All countries')}
                      {c.approx ? (ar ? ' (تقريبي)' : ' (approx.)') : ''}
                    </p>
                  ))}
                </div>
              )}
              {clashes.length === 0 && ev.start && partners.some((p) => fallsOnWeekend(p, new Date(ev.start.slice(0, 10) + 'T00:00:00Z'))) && (
                <p className="text-sm text-[var(--gold-ink)]" data-testid="ev-weekend">{ar ? 'تنبيه: التاريخ يصادف عطلة أسبوعية عند أحد شركائك.' : 'Note: the date falls on a weekend for one of your partners.'}</p>
              )}
            </section>

            <section className={`${card} flex flex-wrap gap-2`} aria-label={ar ? 'المخرجات' : 'Outputs'}>
              <Link to={liveLink} className={btnPrimary} data-testid="ev-live">
                <Radio className="w-5 h-5" aria-hidden="true" />
                {ar ? 'جدول اليوم' : 'Live run sheet'}
              </Link>
              <button type="button" className={btn} onClick={() => setInvOpen(true)} data-testid="ev-inv-open">
                <Mail className="w-5 h-5" aria-hidden="true" />
                {ar ? 'الدعوة' : 'Invitation'}
              </button>
              <button type="button" className={btn} onClick={() => setNight(true)} data-testid="ev-night">
                <Moon className="w-5 h-5" aria-hidden="true" />
                {ar ? 'ليلة المناسبة' : 'Event night'}
              </button>
              <button type="button" className={btn} onClick={() => setRehOpen(true)} data-testid="ev-rehearsal-open">
                <Play className="w-5 h-5" aria-hidden="true" />
                {ar ? 'البروفة' : 'Rehearsal'}
              </button>
              <Link to="/seating" className={btn} aria-label={ar ? `مولّد الجلوس (${guests} ضيف)` : `Seating studio (${guests} guests)`}>
                <Armchair className="w-5 h-5" aria-hidden="true" />
                {ar ? 'الجلوس' : 'Seating'}
              </Link>
            </section>
          </aside>
        </div>

        <Sheet open={rehOpen} onClose={() => setRehOpen(false)} title={ar ? 'البروفة' : 'Rehearsal'} id="ev-rehearsal">
          <RehearsalStage steps={template.steps} locale={locale} />
        </Sheet>

        {night && <EventNight steps={nightSteps} startIndex={nightStart} locale={locale} onClose={() => setNight(false)} />}

        <Sheet open={invOpen} onClose={() => setInvOpen(false)} title={ar ? 'نص الدعوة' : 'Invitation text'} id="ev-inv">
          <div className="space-y-4">
            <pre className="whitespace-pre-wrap rounded-2xl bg-[var(--surface-2)] p-4 text-[var(--ink)] leading-8 font-[inherit]" data-testid="ev-invitation">{text}</pre>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)); }} data-testid="ev-copy">
                <Copy className="w-5 h-5" aria-hidden="true" />
                {copied ? (ar ? 'نُسخ' : 'Copied') : ar ? 'انسخ' : 'Copy'}
              </button>
              <button type="button" className={btn} disabled={!ics} onClick={() => ics && downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'wijaha-event.ics')} data-testid="ev-ics">
                <CalendarDays className="w-5 h-5" aria-hidden="true" />
                {ar ? 'للتقويم' : 'Calendar'}
              </button>
            </div>
            <p className="text-sm text-[var(--ink-3)]">{ar ? 'التاريخ الهجري تقريبي.' : 'The Hijri date is approximate.'}</p>
          </div>
        </Sheet>
      </Page>
    </AppShell>
  );
}
