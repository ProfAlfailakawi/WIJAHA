import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Download, Ellipsis, FileText, Play, Plus, Printer, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, TriangleAlert, X,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Sheet } from '../components/ui/Sheet';
import { downloadBlob, downloadPng } from '../components/visuals/export.ts';
import { NameCardPage, CARDS_PER_PAGE, type CardPerson } from '../components/visuals/NameCards';
import { SeatingFloorplan, LAYOUT_NAMES, type FloorSeat } from '../components/visuals/SeatingFloorplan';
import { tr } from '../components/visuals/svg-kit.tsx';
import { LiveMajlis } from '../components/visuals/LiveMajlis';
import { MajlisBalance } from '../components/visuals/MajlisBalance';
import { MajlisThreadButton, MajlisTimeOfDay, useTimeOfDay } from '../components/visuals/MajlisControls';
import { tiltToward } from '../shared/visuals/majlis-geometry.ts';
import { useI18n } from '../lib/i18n';
import { MAX_GUESTS, parseGuestFile, parseGuestText } from '../shared/visuals/guest-import.ts';
import { findViolations, sortByPrecedence, swap, titleTier, type Guest } from '../shared/visuals/precedence.ts';
import { MAX_SEATS, planLayout, toPercent, type LayoutKind } from '../shared/visuals/seating.ts';

const KEY = 'wijaha.seating.v1';

interface Saved {
  guests: Guest[];
  hostName: string;
  hostTitle: string;
  layout: LayoutKind;
  order: string[];
  auto: boolean;
}

// Sample names carry no digits, so a seat's number is never confused with a name.
const SAMPLE_AR: Guest[] = [
  { id: 'g1', name: 'ماجد الصباح', title: 'مدير إدارة' },
  { id: 'g2', name: 'ريم الكندري', title: 'مستشار' },
  { id: 'g3', name: 'سالم العنزي', title: 'سفير' },
  { id: 'g4', name: 'نورة السالم', title: 'وزير الصناعة' },
  { id: 'g5', name: 'يوسف الراشد', title: 'رئيس جامعة' },
  { id: 'g6', name: 'ليلى الحمد', title: 'الرئيس التنفيذي' },
  { id: 'g7', name: 'خالد المطيري', title: 'وكيل وزارة' },
];
const SAMPLE_EN: Guest[] = [
  { id: 'g1', name: 'Adam Hart', title: 'Department Manager' },
  { id: 'g2', name: 'Rima Kandari', title: 'Advisor' },
  { id: 'g3', name: 'Salem Anazi', title: 'Ambassador' },
  { id: 'g4', name: 'Noura Salem', title: 'Minister of Industry' },
  { id: 'g5', name: 'Yusuf Rashid', title: 'University President' },
  { id: 'g6', name: 'Layla Hamad', title: 'Chief Executive Officer' },
  { id: 'g7', name: 'Khalid Mutairi', title: 'Undersecretary' },
];

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Saved;
    return Array.isArray(v.guests) && v.layout ? v : null;
  } catch {
    return null;
  }
}

const field = 'w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm text-[var(--ink)]';
type ToolTab = 'guests' | 'order' | 'majlis' | 'cards';
const TOOL_TABS: Array<[ToolTab, string, string]> = [['guests', 'الضيوف', 'Guests'], ['order', 'الترتيب', 'Order'], ['majlis', 'المجلس الحي', 'Live majlis'], ['cards', 'البطاقات', 'Cards']];

export function SeatingStudioPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const saved = useMemo(load, []);
  const [guests, setGuests] = useState<Guest[]>(saved?.guests ?? (ar ? SAMPLE_AR : SAMPLE_EN));
  const [hostName, setHostName] = useState(saved?.hostName ?? (ar ? 'المضيف' : 'Host'));
  const [hostTitle, setHostTitle] = useState(saved?.hostTitle ?? '');
  const [layout, setLayout] = useState<LayoutKind>(saved?.layout ?? 'majlis');
  const [order, setOrder] = useState<string[]>(saved?.order ?? []);
  const [auto, setAuto] = useState(saved?.auto ?? true);
  const [pasteText, setPasteText] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string>('');
  const [playKey, setPlayKey] = useState(0);
  const [tod, setTod] = useTimeOfDay();
  const [thread, setThread] = useState({ on: false, key: 0 });
  const [levelled, setLevelled] = useState(false);
  const planRef = useRef<SVGSVGElement>(null);
  const [tools, setTools] = useState<ToolTab | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pageRefs = useRef<Array<SVGSVGElement | null>>([]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ guests, hostName, hostTitle, layout, order, auto } satisfies Saved));
    } catch {
      /* private mode: the studio still works, it just does not remember */
    }
  }, [guests, hostName, hostTitle, layout, order, auto]);

  const maxGuests = MAX_SEATS[layout] - 1;

  // The order shown: suggested by precedence, or the user's own after a manual change.
  const ordered = useMemo(() => {
    if (auto) return sortByPrecedence(guests);
    const byId = new Map(guests.map((g) => [g.id, g]));
    const kept = order.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
    const rest = guests.filter((g) => !order.includes(g.id));
    return [...kept, ...rest];
  }, [auto, guests, order]);
  const shown = ordered.slice(0, maxGuests);
  const hidden = ordered.length - shown.length;

  const people: Array<Guest & { rank: number }> = useMemo(
    () => [{ id: 'host', name: hostName.trim() || (ar ? 'المضيف' : 'Host'), title: hostTitle.trim(), rank: 1 }, ...shown.map((g, i) => ({ ...g, rank: i + 2 }))],
    [hostName, hostTitle, shown, ar],
  );

  const plan = useMemo(() => planLayout(layout, people.length), [layout, people.length]);
  const floorSeats: FloorSeat[] = useMemo(
    () =>
      plan.seats.map((spot) => {
        const person = people[spot.rank - 1] ?? people[0];
        const pc = toPercent(spot.x, spot.y);
        return { id: person.id, label: person.name, role: person.title || undefined, rank: spot.rank, x: pc.x, y: pc.y };
      }),
    [plan, people],
  );

  const violations = useMemo(() => findViolations(shown), [shown]);
  const warnIds = violations.map((v) => v.lower);
  const nameOf = (id: string) => guests.find((g) => g.id === id);

  // «ميزان المقام»: leans toward the seat that is too high for its guest; levels itself once corrected.
  const firstViolation = violations[0];
  const offender = firstViolation ? floorSeats.find((s) => s.id === firstViolation.lower) : undefined;
  const tilt: -1 | 0 | 1 = offender ? tiltToward(offender.x * 8) : 0;
  const hadViolation = useRef(false);
  useEffect(() => {
    if (violations.length > 0) { hadViolation.current = true; setLevelled(false); return; }
    if (!hadViolation.current) return;
    hadViolation.current = false;
    setLevelled(true);
    const t = window.setTimeout(() => setLevelled(false), 3200);
    return () => window.clearTimeout(t);
  }, [violations.length]);
  const hiG = firstViolation ? nameOf(firstViolation.higher) : undefined;
  const loG = firstViolation ? nameOf(firstViolation.lower) : undefined;
  const balanceMsg = hiG && loG
    ? (ar ? `${loG.name} يجلس قبل ${hiG.name} الأعلى مقاماً.` : `${loG.name} sits before ${hiG.name}, who ranks higher.`)
    : levelled ? (ar ? 'تعادل الميزان: كلٌّ في مقامه.' : 'Level again: everyone in their place.') : '';

  const commitOrder = (next: Guest[]) => {
    setOrder(next.map((g) => g.id));
    setAuto(false);
  };
  const doSwap = (aId: string, bId: string) => {
    if (aId === 'host' || bId === 'host') {
      setStatus(tr(locale, 'مقعد المضيف ثابت في الموضع الأول.', "The host's seat is fixed in the first position."));
      return;
    }
    const ia = shown.findIndex((g) => g.id === aId);
    const ib = shown.findIndex((g) => g.id === bId);
    if (ia < 0 || ib < 0) return;
    commitOrder([...swap(shown, ia, ib), ...ordered.slice(maxGuests)]);
    setStatus('');
  };
  const move = (id: string, delta: -1 | 1) => {
    const i = shown.findIndex((g) => g.id === id);
    if (i < 0) return;
    commitOrder([...swap(shown, i, i + delta), ...ordered.slice(maxGuests)]);
  };

  const importList = (res: { guests: Guest[]; skipped: number }) => {
    if (res.guests.length === 0) {
      setStatus(tr(locale, 'لم أجد أسماء في هذا المحتوى.', 'No names were found in that content.'));
      return;
    }
    setGuests(res.guests);
    setAuto(true);
    setOrder([]);
    setSelected('');
    setPlayKey((n) => n + 1);
    setStatus(
      tr(locale, `تم استيراد ${res.guests.length} ضيفاً${res.skipped ? ` وتخطّي ${res.skipped}` : ''}.`, `Imported ${res.guests.length} guests${res.skipped ? `, skipped ${res.skipped}` : ''}.`),
    );
  };

  const updateGuest = (id: string, patch: Partial<Guest>) => setGuests((gs) => gs.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const addGuest = () => {
    if (guests.length >= MAX_GUESTS) return;
    const id = `g${Date.now().toString(36)}`;
    setGuests((gs) => [...gs, { id, name: '', title: '' }]);
  };

  const cardPeople: CardPerson[] = people.map((p) => ({ rank: p.rank, name: p.name, title: p.title }));
  const pages = Math.max(1, Math.ceil(cardPeople.length / CARDS_PER_PAGE));

  const downloadCsv = () => {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [[ar ? 'الترتيب' : 'Rank', ar ? 'الاسم' : 'Name', ar ? 'المنصب' : 'Title'], ...people.map((p) => [String(p.rank), p.name, p.title])];
    downloadBlob(new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'wijaha-seating-order.csv');
  };

  const btn = 'min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer transition-colors disabled:opacity-50';
  const btnPrimary = 'min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--primary)] bg-[var(--primary)] px-4 text-sm font-bold text-[var(--primary-fg)] cursor-pointer';

  return (
    <AppShell>
      <div className="wj-book max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-4">
        <header className="wj-page-head justify-between flex-wrap">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{ar ? 'مولّد الجلوس' : 'Seating studio'}</h1>
          <span className="inline-flex items-center gap-2 text-sm text-[var(--ink-3)]"><ShieldCheck className="w-5 h-5" aria-hidden="true" />{ar ? 'محلي في متصفحك' : 'Local to your browser'}</span>
        </header>

        <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2" role="toolbar" aria-label={ar ? 'أدوات المخطط' : 'Plan tools'}>
          <button type="button" className={`${btnPrimary} px-3! sm:px-4! whitespace-nowrap`} onClick={() => setTools('guests')} data-testid="studio-tools" aria-haspopup="dialog">
            <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
            {ar ? `الضيوف (${guests.length})` : `Guests (${guests.length})`}
          </button>
          <button type="button" className={`${btn} w-11 justify-center px-0! shrink-0`} onClick={() => setPlayKey((n) => n + 1)} data-testid="studio-play" aria-label={ar ? 'شغّل' : 'Play'}>
            <Play className="w-5 h-5" aria-hidden="true" />
          </button>
          <button type="button" className={`${btn} px-3! whitespace-nowrap`} onClick={() => { setAuto(true); setOrder([]); setStatus(tr(locale, 'أُعيد الترتيب المقترح بحسب المنصب.', 'Suggested order by title restored.')); }} disabled={auto} data-testid="studio-auto">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
            {ar ? 'المقترح' : 'Suggested'}
          </button>
          <button type="button" className={`${btn} w-11 justify-center px-0! shrink-0`} onClick={() => setTools('order')} data-testid="studio-more" aria-haspopup="dialog" aria-label={ar ? 'الترتيب والتصدير والبطاقات' : 'Order, export and cards'}>
            <Ellipsis className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label={ar ? 'نوع القاعة' : 'Room type'}>
                {(Object.keys(LAYOUT_NAMES) as LayoutKind[]).map((k) => (
                  <button key={k} type="button" role="tab" aria-selected={layout === k} className="wj-chip wj-chip-btn wj-chip-toggle" onClick={() => { setLayout(k); setPlayKey((n) => n + 1); }}>
                    {tr(locale, LAYOUT_NAMES[k].ar, LAYOUT_NAMES[k].en)}
                  </button>
                ))}
              </div>

        <section className="wj-plan space-y-3" aria-labelledby="plan-h">
          <h2 id="plan-h" className="sr-only">{ar ? 'المخطط' : 'The plan'}</h2>
              {hidden > 0 && (
                <p className="text-sm text-[var(--fx-wood)] flex items-start gap-1.5" role="alert">
                  <TriangleAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  {ar ? `لم يتّسع المخطط لـ ${hidden} من الضيوف الأخيرين في الترتيب.` : `${hidden} guest(s) at the end of the order do not fit in this room.`}
                </p>
              )}
              <MajlisBalance tilt={tilt} message={balanceMsg} restMessage={ar ? 'الميزان متعادل: المقامات في مواضعها.' : 'The balance is level: ranks are in place.'} />
              <div className="wj-floorplan -mx-3 sm:mx-0 rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-0 sm:p-3 overflow-hidden">
                <SeatingFloorplan ref={planRef} layout={layout} seats={floorSeats} locale={locale} selectedId={selected} onSelect={setSelected} animateKey={playKey} onSwap={doSwap} showNames warnIds={warnIds} tod={tod} thread={thread} ariaLabel={ar ? 'مخطط الجلوس القابل للسحب' : 'Draggable seating plan'} />
              </div>
              <div className="wj-mj-controls" role="group" aria-label={ar ? 'الضوء وخيط الفنجان' : 'Light and coffee thread'}>
                <MajlisTimeOfDay value={tod} onChange={setTod} ar={ar} />
                <MajlisThreadButton on={thread.on} ar={ar} onClick={() => setThread((t) => ({ on: !t.on, key: t.key + 1 }))} />
              </div>
              <p className="sr-only" role="status" aria-live="polite">{thread.on ? (ar ? 'يمرّ الفنجان بالضيوف بحسب ترتيب تقديم القهوة، من ضيف الشرف إلى المضيف.' : 'The coffee passes by service order, from the guest of honour to the host.') : ''}</p>
              {violations.length > 0 && (
                <div className="rounded-2xl border border-[var(--fx-gold-deep)]/50 bg-[var(--fx-ivory)] text-[var(--fx-wood)] p-3.5 space-y-2" data-testid="studio-warnings">
                  <p className="text-sm font-bold flex items-center gap-2">
                    <TriangleAlert className="w-5 h-5" aria-hidden="true" />
                    {ar ? 'تنبيهات الأسبقية' : 'Precedence warnings'}
                  </p>
                  <ul className="space-y-1.5">
                    {violations.map((v) => {
                      const hi = nameOf(v.higher);
                      const lo = nameOf(v.lower);
                      if (!hi || !lo) return null;
                      return (
                        <li key={`${v.higher}-${v.lower}`} className="text-xs leading-relaxed flex flex-wrap items-center gap-2">
                          <span>
                            {ar
                              ? `${lo.name} (${lo.title || 'بلا منصب'}) يجلس قبل ${hi.name} (${hi.title}) الأعلى مقاماً.`
                              : `${lo.name} (${lo.title || 'no title'}) sits before ${hi.name} (${hi.title}), who ranks higher.`}
                          </span>
                          <button type="button" onClick={() => doSwap(v.higher, v.lower)} className="rounded-full border border-[var(--fx-gold-deep)]/60 px-2.5 py-1 font-bold hover:bg-[var(--fx-cream)] cursor-pointer">
                            {ar ? 'بدّلهما' : 'Swap them'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

        </section>
      </div>

      <Sheet open={tools !== null} onClose={() => setTools(null)} title={ar ? 'أدوات المخطط' : 'Plan tools'} id="studio-drawer">
        <div className="space-y-6">
          <div className="wj-tablist" role="tablist" aria-label={ar ? 'الأدوات' : 'Tools'}>
            {TOOL_TABS.map(([k, a, e]) => (
              <button key={k} type="button" role="tab" aria-selected={tools === k} className="wj-tabbtn" onClick={() => setTools(k)} data-testid={`tools-tab-${k}`}>{ar ? a : e}</button>
            ))}
          </div>
          <div hidden={tools !== 'guests'} className="space-y-6">
            <section aria-labelledby="guests-h">
              <h2 id="guests-h" className="text-lg font-bold text-[var(--ink)]">{ar ? 'الضيوف' : 'Guests'}</h2>
              <p className="text-xs text-[var(--ink-3)] mt-1 leading-relaxed">
                {ar ? 'عمودان: الاسم ثم المنصب. يقبل Excel وCSV أو لصقاً مباشراً.' : 'Two columns: name then title. Accepts Excel, CSV or a direct paste.'}
              </p>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={4}
                placeholder={ar ? 'الضيف الأول\tوزير\nالضيف الثاني\tسفير' : 'First guest\tMinister\nSecond guest\tAmbassador'}
                aria-label={ar ? 'الصق قائمة الضيوف' : 'Paste the guest list'}
                className="mt-3 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm leading-relaxed"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => importList(parseGuestText(pasteText))} disabled={!pasteText.trim()} data-testid="import-paste">
                  {ar ? 'استيراد من النص' : 'Import text'}
                </button>
                <button type="button" className={btn} onClick={() => fileRef.current?.click()}>
                  <FileText className="w-5 h-5" aria-hidden="true" />
                  {ar ? 'رفع ملف' : 'Upload file'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  className="sr-only"
                  data-testid="guest-file"
                  aria-label={ar ? 'ملف الضيوف' : 'Guest file'}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      importList(await parseGuestFile(f));
                    } catch {
                      setStatus(tr(locale, 'تعذّرت قراءة الملف. جرّب CSV أو الصق النص.', 'The file could not be read. Try CSV or paste the text.'));
                    }
                  }}
                />
                <button type="button" className={btn} onClick={() => importList({ guests: ar ? SAMPLE_AR : SAMPLE_EN, skipped: 0 })}>
                  {ar ? 'مثال' : 'Example'}
                </button>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-2)] min-h-[1.25rem]" role="status" aria-live="polite" data-testid="studio-status">{status}</p>

              <ul className="mt-3 space-y-2" aria-label={ar ? 'قائمة الضيوف' : 'Guest list'}>
                {guests.map((g, i) => (
                  <li key={g.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                    <input className={field} value={g.name} onChange={(e) => updateGuest(g.id, { name: e.target.value.slice(0, 60) })} placeholder={ar ? `الاسم ${i + 1}` : `Name ${i + 1}`} aria-label={ar ? `اسم الضيف ${i + 1}` : `Guest ${i + 1} name`} />
                    <input className={field} value={g.title} onChange={(e) => updateGuest(g.id, { title: e.target.value.slice(0, 80) })} placeholder={ar ? 'المنصب' : 'Title'} aria-label={ar ? `منصب الضيف ${i + 1}` : `Guest ${i + 1} title`} />
                    <button type="button" onClick={() => setGuests((gs) => gs.filter((x) => x.id !== g.id))} className="w-11 h-11 rounded-xl border border-[var(--line)] flex items-center justify-center text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer" aria-label={ar ? `احذف الضيف ${i + 1}` : `Remove guest ${i + 1}`}>
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={addGuest} disabled={guests.length >= MAX_GUESTS}>
                  <Plus className="w-5 h-5" aria-hidden="true" />
                  {ar ? 'أضف ضيفاً' : 'Add guest'}
                </button>
                <button type="button" className={btn} onClick={() => { setGuests([]); setOrder([]); setAuto(true); }} disabled={guests.length === 0}>
                  <X className="w-5 h-5" aria-hidden="true" />
                  {ar ? 'مسح الكل' : 'Clear all'}
                </button>
              </div>
            </section>

            <section aria-labelledby="room-h">
              <h2 id="room-h" className="text-lg font-bold text-[var(--ink)]">{ar ? 'المضيف' : 'Host'}</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input className={field} value={hostName} onChange={(e) => setHostName(e.target.value.slice(0, 60))} placeholder={ar ? 'اسم المضيف' : 'Host name'} aria-label={ar ? 'اسم المضيف' : 'Host name'} />
                <input className={field} value={hostTitle} onChange={(e) => setHostTitle(e.target.value.slice(0, 80))} placeholder={ar ? 'منصب المضيف' : 'Host title'} aria-label={ar ? 'منصب المضيف' : 'Host title'} />
              </div>
              <p className="mt-2 text-xs text-[var(--ink-3)]">
                {ar ? `هذه القاعة تتسع لـ ${MAX_SEATS[layout]} مقعداً (المضيف + ${maxGuests} ضيفاً).` : `This room seats ${MAX_SEATS[layout]} (host + ${maxGuests} guests).`}
              </p>
            </section>
          </div>
          <div hidden={tools !== 'order'} className="space-y-4">
            <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} onClick={() => planRef.current && void downloadPng(planRef.current, 'wijaha-seating-plan')} data-testid="studio-png" aria-label={ar ? 'حمّل المخطط PNG' : 'Download plan PNG'}>
            <Download className="w-5 h-5" aria-hidden="true" />PNG
            </button>
            <button type="button" className={btn} onClick={downloadCsv} data-testid="studio-csv" aria-label={ar ? 'الترتيب CSV' : 'Order CSV'}>
            <FileText className="w-5 h-5" aria-hidden="true" />CSV
            </button>
            </div>
              <ol className="space-y-2" aria-label={ar ? 'ترتيب الجلوس' : 'Seating order'}>
                {people.map((p, i) => (
                  <li key={p.id} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${selected === p.id ? 'border-[var(--gold)] bg-[var(--surface-2)]' : 'border-[var(--line)] bg-[var(--bg)]'}`}>
                    <button type="button" onClick={() => setSelected(p.id)} className="flex items-center gap-3 flex-1 min-w-0 text-start cursor-pointer min-h-[44px]">
                      <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-bold tabular-nums ${p.rank === 1 ? 'bg-[var(--fx-navy)] text-[var(--fx-cream)]' : p.rank === 2 ? 'bg-[var(--fx-gold)] text-[var(--fx-navy)]' : 'bg-[var(--surface)] border border-[var(--ink-3)] text-[var(--ink)]'}`}>{p.rank}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-[var(--ink)] truncate">{p.name}</span>
                        <span className="block text-xs text-[var(--ink-3)] truncate">{p.title || (ar ? 'بلا منصب' : 'No title')}{p.id !== 'host' && ` · ${ar ? 'الفئة' : 'tier'} ${titleTier(p.title)}`}</span>
                      </span>
                    </button>
                    {p.id !== 'host' && (
                      <span className="flex gap-1 shrink-0">
                        <button type="button" onClick={() => move(p.id, -1)} disabled={i <= 1} className="w-10 h-10 rounded-lg border border-[var(--line)] flex items-center justify-center disabled:opacity-30 cursor-pointer" aria-label={ar ? `قدّم ${p.name}` : `Move ${p.name} earlier`}>
                          <ArrowUp className="w-5 h-5" />
                        </button>
                        <button type="button" onClick={() => move(p.id, 1)} disabled={i >= people.length - 1} className="w-10 h-10 rounded-lg border border-[var(--line)] flex items-center justify-center disabled:opacity-30 cursor-pointer" aria-label={ar ? `أخّر ${p.name}` : `Move ${p.name} later`}>
                          <ArrowDown className="w-5 h-5" />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ol>

          </div>
          <div hidden={tools !== 'majlis'}>
        <LiveMajlis
          guests={guests}
          hostName={hostName}
          ar={ar}
          maxGuests={MAX_SEATS.majlis - 1}
          onApply={() => {
            setTools(null);
            setLayout('majlis');
            setAuto(true);
            setOrder([]);
            setPlayKey((n) => n + 1);
            setStatus(tr(locale, 'اعتُمد ترتيب المجلس الحي في المخطط.', 'The live majlis order is now the plan.'));
            document.getElementById('plan-h')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
          }}
        />

          </div>
          <div hidden={tools !== 'cards'}>
        <section aria-labelledby="cards-h">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 id="cards-h" className="text-lg font-bold text-[var(--ink)]">{ar ? 'بطاقات الأسماء' : 'Name cards'}</h2>
              <p className="text-xs text-[var(--ink-3)] mt-1 leading-relaxed max-w-2xl">
                {ar ? 'ثمان بطاقات في كل صفحة A4، تُطوى من المنتصف فيُقرأ الاسم من الجهتين. تُقص على الخط المتقطع.' : 'Eight cards per A4 page, folded in the middle so the name reads from both sides. Cut along the dashed line.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: pages }, (_, i) => (
                <button key={i} type="button" className={btn} onClick={() => pageRefs.current[i] && void downloadPng(pageRefs.current[i]!, `wijaha-name-cards-${i + 1}`, 2)} data-testid="cards-png">
                  <Printer className="w-5 h-5" aria-hidden="true" />
                  {ar ? `صفحة ${i + 1} PNG` : `Page ${i + 1} PNG`}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: pages }, (_, i) => (
              <div key={i} className="rounded-xl overflow-hidden border border-[var(--line)] shadow-sm">
                <NameCardPage ref={(el) => { pageRefs.current[i] = el; }} people={cardPeople.slice(i * CARDS_PER_PAGE, (i + 1) * CARDS_PER_PAGE)} locale={locale} page={i + 1} pages={pages} />
              </div>
            ))}
          </div>
        </section>
          </div>
        </div>
      </Sheet>
    </AppShell>
  );
}
