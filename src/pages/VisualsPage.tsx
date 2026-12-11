import React, { useMemo, useRef, useState } from 'react';
import {
  Download, Minus, Play, Plus, Share2,
} from 'lucide-react';
import { Sheet } from '../components/ui/Sheet';
import { AppShell } from '../components/layout/AppShell';
import { downloadPng, downloadSvg, shareOrDownloadPng } from '../components/visuals/export.ts';
import { MistakeArt, MISTAKES } from '../components/visuals/MistakeArt';
import { TableSetter } from '../components/visuals/TableBuild';
import { PlaceSetting } from '../components/visuals/PlaceSetting';
import { PodiumFlags, SCENE_NAMES, type PodiumScene } from '../components/visuals/PodiumFlags';
import { ReceptionPath, type PathVariant } from '../components/visuals/ReceptionPath';
import { RuleDialog } from '../components/visuals/RuleDialog';
import { SeatingFloorplan, SeatLegend, LAYOUT_NAMES } from '../components/visuals/SeatingFloorplan';
import { ACCENTS, ShareCard, type CardAccent } from '../components/visuals/ShareCard';
import { tr } from '../components/visuals/svg-kit.tsx';
import { VisualTimeline, type VisualDay } from '../components/visuals/VisualTimeline';
import { useI18n } from '../lib/i18n';
import { buildSeatNodes } from '../shared/visuals/seat-nodes.ts';
import { MAX_SEATS, MIN_SEATS, type LayoutKind } from '../shared/visuals/seating.ts';

const LAYOUT_RULE: Record<LayoutKind, string> = {
  majlis: 'R-ARAB-023',
  round: 'R-DEMO-0011',
  rect: 'R-DEMO-0038',
  u_shape: 'R-ARAB-024',
  theatre: 'R-ARAB-024',
};

const LAYOUT_NOTE: Record<LayoutKind, { ar: string; en: string }> = {
  majlis: { ar: 'ضيف الشرف قرب صدر المجلس إلى يمين المضيف، ويتدرج الباقون على امتداد الجدارين بحسب المقام.', en: "The guest of honor sits near the head of the majlis on the host's right; the others follow along the two walls by rank." },
  round: { ar: 'المضيف يواجه المدخل، وضيف الشرف عن يمينه، ثم يتناوب الضيوف يميناً ويساراً بحسب الأسبقية.', en: 'The host faces the entrance with the chief guest on his right; guests then alternate right and left by precedence.' },
  rect: { ar: 'الرئيسان وجهاً لوجه في منتصف الضلعين الطويلين، والوفدان يتدرجان بالتناوب إلى الجانبين.', en: 'The two principals face each other at the centres of the long sides; the delegations step out alternately.' },
  u_shape: { ar: 'رأس الطاولة للمضيف، وضيف الشرف عن يمينه، ويتدرج الجلوس على الذراعين بالتناوب.', en: "The host takes the head of the table with the chief guest on his right; seating steps down the two arms alternately." },
  theatre: { ar: 'الصف الأول للأعلى مقاماً من منتصفه إلى الخارج، وضيف الشرف إلى جهة يمين المضيف.', en: "The front row is for the most senior, from the centre outward, with the guest of honor on the host's side." },
};

const SAMPLE_PROGRAM_AR: VisualDay[] = [
  {
    label: 'اليوم الأول: الزيارة الرسمية',
    items: [
      { time: '09:30', title: 'وصول الوفد إلى المطار', detail: 'استقبال منسّق المراسم بقائمة الأسماء كاملة وألقابها.', location: 'صالة كبار الزوار', ruleId: 'R-ARAB-017' },
      { time: '10:15', title: 'الانتقال بالمواكب إلى مقر الاجتماع', detail: 'السيارات بحسب الأسبقية ومرافق مع كل سيارة.', ruleId: 'R-ARAB-032' },
      { time: '11:00', title: 'القهوة والتمر والترحيب', detail: 'ضيافة عربية عند الوصول قبل الاجتماع.', ruleId: 'R-ARAB-005' },
      { time: '11:30', title: 'اجتماع المباحثات', detail: 'جلوس بحسب الأسبقية، المضيف أمام المدخل.', location: 'قاعة الاجتماعات', ruleId: 'R-ARAB-024' },
      { time: '13:00', title: 'صلاة الظهر واستراحة', detail: 'مصلّى مهيأ واستراحة قصيرة.', ruleId: 'R-ARAB-007' },
      { time: '13:30', title: 'غداء رسمي', detail: 'مخطط الجلوس معتمد من مكتب المراسم والقيود الغذائية محسومة.', ruleId: 'R-ARAB-012' },
      { time: '15:30', title: 'تبادل الهدايا والصورة التذكارية', detail: 'هدية مؤسسية رمزية بتنسيق مسبق.', ruleId: 'R-ARAB-015' },
      { time: '16:15', title: 'مغادرة الوفد', detail: 'توديع عند الباب كما كان الاستقبال.' },
    ],
  },
];

const SAMPLE_PROGRAM_EN: VisualDay[] = [
  {
    label: 'Day 1: Official visit',
    items: [
      { time: '09:30', title: 'Delegation arrives at the airport', detail: 'Protocol coordinator receives them with the full name list and titles.', location: 'VIP lounge', ruleId: 'R-ARAB-017' },
      { time: '10:15', title: 'Motorcade transfer to the venue', detail: 'Cars ordered by precedence, with a liaison in each.', ruleId: 'R-ARAB-032' },
      { time: '11:00', title: 'Coffee, dates and welcome', detail: 'Arabic hospitality on arrival before the meeting.', ruleId: 'R-ARAB-005' },
      { time: '11:30', title: 'Bilateral talks', detail: 'Seating by precedence, the host facing the entrance.', location: 'Meeting room', ruleId: 'R-ARAB-024' },
      { time: '13:00', title: 'Noon prayer and rest', detail: 'A prepared prayer room and a short break.', ruleId: 'R-ARAB-007' },
      { time: '13:30', title: 'Official lunch', detail: 'Seating plan approved by the protocol office; dietary needs settled.', ruleId: 'R-ARAB-012' },
      { time: '15:30', title: 'Gift exchange and group photo', detail: 'A symbolic institutional gift, coordinated in advance.', ruleId: 'R-ARAB-015' },
      { time: '16:15', title: 'Delegation departs', detail: 'Seen off at the door as they were received.' },
    ],
  },
];

function ExportBar({ getSvg, name, locale, share = false, scale = 2 }: { getSvg: () => SVGSVGElement | null; name: string; locale: string; share?: boolean; scale?: number }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const run = async (fn: (svg: SVGSVGElement) => Promise<unknown> | unknown) => {
    const svg = getSvg();
    if (!svg) return;
    setBusy(true);
    setNote('');
    try {
      await fn(svg);
    } catch {
      setNote(tr(locale, 'تعذّر إنشاء الصورة في هذا المتصفح.', 'The image could not be created in this browser.'));
    } finally {
      setBusy(false);
    }
  };
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  const btn = 'min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] disabled:opacity-50 cursor-pointer transition-colors';
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tr(locale, 'تصدير', 'Export')}>
      <button type="button" className={btn} disabled={busy} onClick={() => run((s) => downloadPng(s, name, scale))} data-testid="export-png">
        <Download className="w-5 h-5" aria-hidden="true" />
        {tr(locale, 'حمّل PNG', 'Download PNG')}
      </button>
      <button type="button" className={btn} disabled={busy} onClick={() => run((s) => downloadSvg(s, name))} data-testid="export-svg">
        <Download className="w-5 h-5" aria-hidden="true" />
        SVG
      </button>
      {share && canShare && (
        <button type="button" className={btn} disabled={busy} onClick={() => run((s) => shareOrDownloadPng(s, name, name, scale))}>
          <Share2 className="w-5 h-5" aria-hidden="true" />
          {tr(locale, 'مشاركة', 'Share')}
        </button>
      )}
      {note && <span className="text-xs text-[var(--ink-3)]">{note}</span>}
    </div>
  );
}

function Section({ id, desc, children }: { id: string; desc: string; children: React.ReactNode }) {
  return (
    <div id={id} className="space-y-4">
      <p className="text-sm text-[var(--ink-2)] leading-relaxed">{desc}</p>
      {children}
    </div>
  );
}

/* Gallery thumbnails: one pen (a 1.5 navy line, an ivory fill, one gold dot). */
const PEN = { stroke: 'var(--fx-navy)', strokeWidth: 1.5, fill: 'var(--fx-ivory)' } as const;
const DOT = 'var(--fx-gold)';
const THUMBS: Record<string, React.ReactNode> = {
  seating: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <rect x="40" y="20" width="80" height="60" rx="8" {...PEN} />
      {[[60, 12], [80, 12], [100, 12], [60, 88], [80, 88], [100, 88], [30, 50], [130, 50]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" {...PEN} fill={i === 1 ? DOT : PEN.fill} stroke={i === 1 ? DOT : PEN.stroke} />)}
    </svg>
  ),
  podium: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <path d="M40 86V22M120 86V22" {...PEN} fill="none" />
      <path d="M40 24h22l-4 8 4 8H40M120 24H98l4 8-4 8h18" {...PEN} />
      <path d="M66 86l4-34h20l4 34z" {...PEN} />
      <circle cx="80" cy="44" r="5" fill={DOT} />
      <path d="M24 88h112" stroke="var(--fx-navy)" strokeWidth="1.5" />
    </svg>
  ),
  reception: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <path d="M20 80C50 80 50 24 80 24s30 56 60 56" fill="none" stroke="var(--fx-navy)" strokeWidth="1.5" strokeDasharray="4 5" />
      {[[20, 80], [80, 24], [140, 80]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7" {...PEN} fill={i === 1 ? DOT : PEN.fill} stroke={i === 1 ? DOT : PEN.stroke} />)}
    </svg>
  ),
  table: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <circle cx="80" cy="54" r="26" {...PEN} />
      <circle cx="80" cy="54" r="16" {...PEN} />
      <path d="M40 30v48M46 30v48M114 30v48M122 30c6 8 6 16 0 22v26" fill="none" stroke="var(--fx-navy)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="126" cy="18" r="6" fill={DOT} />
    </svg>
  ),
  card: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <rect x="56" y="8" width="48" height="84" rx="6" {...PEN} />
      <circle cx="80" cy="26" r="5" fill={DOT} />
      {[44, 56, 68].map((y, i) => <path key={y} d={`M66 ${y}H${94 - i * 6}`} stroke="var(--fx-navy)" strokeWidth="1.5" strokeLinecap="round" />)}
    </svg>
  ),
  mistakes: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <circle cx="46" cy="56" r="14" {...PEN} strokeDasharray="3 4" />
      <circle cx="114" cy="56" r="14" {...PEN} fill={DOT} stroke={DOT} />
      <path d="M62 56h34M90 49l7 7-7 7" fill="none" stroke="var(--fx-navy)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  timeline: (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <path d="M24 50H136" stroke="var(--fx-navy)" strokeWidth="1.5" />
      {[24, 52, 80, 108, 136].map((x, i) => <circle key={x} cx={x} cy="50" r="7" {...PEN} fill={i === 0 ? DOT : PEN.fill} stroke={i === 0 ? DOT : PEN.stroke} />)}
    </svg>
  ),
};

/** The one chip style (phase 6-b); its state is read from aria-selected / aria-checked. */
const chip = (_active: boolean) => 'wj-chip wj-chip-toggle';

export function VisualsPage() {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [rule, setRule] = useState<string | null>(null);

  // 1. Seating
  const [layout, setLayout] = useState<LayoutKind>('majlis');
  const [count, setCount] = useState(8);
  const [selected, setSelected] = useState<string>('seat_2');
  const [playKey, setPlayKey] = useState(0);
  const seatRef = useRef<SVGSVGElement>(null);
  const seats = useMemo(() => buildSeatNodes(layout, count, ar ? 'ar' : 'en', layout === 'rect'), [layout, count, ar]);
  const max = MAX_SEATS[layout];

  // 2. Reception
  const [variant, setVariant] = useState<PathVariant>('majlis');
  const pathRef = useRef<SVGSVGElement>(null);
  const tableRef = useRef<SVGSVGElement>(null);

  // 4. Podium
  const [scene, setScene] = useState<PodiumScene>('signing');
  const podiumRef = useRef<SVGSVGElement>(null);

  // 5. Share card
  const [accent, setAccent] = useState<CardAccent>('gold');
  const [kicker, setKicker] = useState(ar ? 'قبل زيارة مجلس خليجي' : 'Before a Gulf majlis visit');
  const [title, setTitle] = useState(ar ? '5 أشياء لا تنساها قبل زيارة مجلس' : '5 things to remember before a majlis visit');
  const [pointsText, setPointsText] = useState(
    ar
      ? 'سلّم على الجميع بدءاً بالأكبر مقاماً\nخذ فنجان القهوة بيدك اليمنى، وهزّه برفق للاكتفاء\nلا تُظهر باطن قدمك، ولا تجلس قبل أن يُشار إليك\nابدأ بالحديث العام وأجّل العمل بصبر\nمرور البخور إشارة إلى قرب انتهاء الجلسة'
      : 'Greet everyone, starting with the most senior\nTake the coffee cup with your right hand; shake it gently for enough\nNever show the soles of your feet; sit only where you are shown\nStart with general conversation and leave business for later\nIncense passing signals the visit is ending',
  );
  const cardRef = useRef<SVGSVGElement>(null);
  const points = pointsText.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 5);

  const [open, setOpen] = useState<string | null>(null);
  const [cat, setCat] = useState<'all' | 'room' | 'host' | 'share'>('all');
  const CATS: Array<{ id: 'all' | 'room' | 'host' | 'share'; label: string }> = [
    { id: 'all', label: ar ? 'الكل' : 'All' },
    { id: 'room', label: ar ? 'القاعة' : 'Room' },
    { id: 'host', label: ar ? 'الضيافة' : 'Hosting' },
    { id: 'share', label: ar ? 'المشاركة' : 'Sharing' },
  ];
  const sections = [
    { id: 'seating', cat: 'room', label: ar ? 'الجلوس' : 'Seating' },
    { id: 'podium', cat: 'room', label: ar ? 'المنصة والأعلام' : 'Podium & flags' },
    { id: 'reception', cat: 'host', label: ar ? 'الاستقبال' : 'Reception' },
    { id: 'table', cat: 'host', label: ar ? 'المائدة' : 'Table' },
    { id: 'mistakes', cat: 'host', label: ar ? 'الخطأ والصواب' : 'Wrong and right' },
    { id: 'card', cat: 'share', label: ar ? 'بطاقة المشاركة' : 'Share card' },
    { id: 'timeline', cat: 'share', label: ar ? 'البرنامج' : 'Programme' },
  ];
  const close = () => setOpen(null);

  return (
    <AppShell>
      <div className="wj-book max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        <header className="wj-page-head">
          <h1 className="text-2xl sm:text-3xl text-[var(--ink)]">{ar ? 'المكتبة المرئية' : 'Visual library'}</h1>
        </header>

        <div className="wj-tablist" role="tablist" aria-label={ar ? 'الفئات' : 'Categories'}>
          {CATS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className="wj-tabbtn" onClick={() => setCat(c.id)}>{c.label}</button>
          ))}
        </div>

        <ul className="wj-gallery" aria-label={ar ? 'المرئيات' : 'Visuals'}>
          {sections.filter((x) => cat === 'all' || x.cat === cat).map((x) => (
            <li key={x.id}>
              <button type="button" className="wj-thumb" onClick={() => setOpen(x.id)} aria-haspopup="dialog" data-testid={`vis-open-${x.id}`}>
                <span className="wj-thumb-art">{THUMBS[x.id]}</span>
                <span className="wj-thumb-label">{x.label}</span>
              </button>
            </li>
          ))}
        </ul>

        {/* 1. Seating ------------------------------------------------------------------ */}
        <Sheet full open={open === 'seating'} onClose={close} title={ar ? 'مخططات الجلوس بالأسبقية' : 'Seating plans by precedence'} id="vis-seating">
          <Section id="seating" desc={ar ? 'اختر نوع القاعة وعدد الضيوف، وشاهد كل ضيف يأخذ مقعده بالترتيب الصحيح.' : 'Pick the room and guest count, and watch every guest take the right seat in order.'}>
          <div className="flex flex-wrap items-center gap-2 mb-4" role="tablist" aria-label={ar ? 'نوع التخطيط' : 'Layout'}>
            {(Object.keys(LAYOUT_NAMES) as LayoutKind[]).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={layout === k}
                type="button"
                className={chip(layout === k)}
                onClick={() => {
                  setLayout(k);
                  setCount((c) => Math.min(c, MAX_SEATS[k]));
                  setSelected('seat_2');
                  setPlayKey((n) => n + 1);
                }}
              >
                {tr(locale, LAYOUT_NAMES[k].ar, LAYOUT_NAMES[k].en)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--bg)] p-1" role="group" aria-label={ar ? 'عدد الضيوف' : 'Guest count'}>
              <button type="button" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-2)] cursor-pointer disabled:opacity-40" disabled={count <= MIN_SEATS} onClick={() => setCount((c) => Math.max(MIN_SEATS, c - 1))} aria-label={ar ? 'أنقص' : 'Fewer'}>
                <Minus className="w-5 h-5" />
              </button>
              <span className="min-w-[88px] text-center text-sm font-bold tabular-nums text-[var(--ink)]" aria-live="polite">
                {count} {ar ? 'ضيفاً' : 'guests'}
              </span>
              <button type="button" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--surface-2)] cursor-pointer disabled:opacity-40" disabled={count >= max} onClick={() => setCount((c) => Math.min(max, c + 1))} aria-label={ar ? 'أزِد' : 'More'}>
                <Plus className="w-5 h-5" />
              </button>
            </div>
            <button type="button" onClick={() => setPlayKey((n) => n + 1)} className="min-h-[44px] inline-flex items-center gap-2 rounded-full bg-[var(--primary)] px-5 text-sm font-bold text-[var(--bg)] cursor-pointer" data-testid="seat-play">
              <Play className="w-5 h-5" aria-hidden="true" />
              {ar ? 'شغّل الجلوس' : 'Play seating'}
            </button>
          </div>
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--bg)] p-2 sm:p-3">
            <SeatingFloorplan ref={seatRef} layout={layout} seats={seats} locale={locale} selectedId={selected} onSelect={setSelected} animateKey={playKey} />
          </div>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <p className="text-sm text-[var(--ink-2)] leading-relaxed max-w-2xl">
              {tr(locale, LAYOUT_NOTE[layout].ar, LAYOUT_NOTE[layout].en)}{' '}
              <button type="button" onClick={() => setRule(LAYOUT_RULE[layout])} className="font-mono text-xs underline text-[var(--ink-3)] hover:text-[var(--ink)] cursor-pointer" dir="ltr">
                {LAYOUT_RULE[layout]}
              </button>
            </p>
            <ExportBar getSvg={() => seatRef.current} name={`wijaha-seating-${layout}`} locale={locale} />
          </div>
          <div className="mt-4">
            <SeatLegend seats={seats} locale={locale} selectedId={selected} onSelect={setSelected} />
          </div>
        </Section>
        </Sheet>

        {/* 2. Reception ----------------------------------------------------------------- */}
        <Sheet full open={open === 'reception'} onClose={close} title={ar ? 'مسار الاستقبال' : 'The reception path'} id="vis-reception">
          <Section id="reception" desc={ar ? 'تابع الضيف خطوة بخطوة من الوصول إلى الوداع، مع ما يُقال ويُفعل في كل محطة.' : 'Follow the guest step by step from arrival to farewell, with what to say and do at each stop.'}>
          <div className="flex flex-wrap gap-2 mb-4" role="tablist">
            {([['majlis', ar ? 'زيارة مجلس خليجي' : 'Gulf majlis visit'], ['delegation', ar ? 'استقبال وفد رسمي' : 'Official delegation']] as Array<[PathVariant, string]>).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={variant === k} type="button" className={chip(variant === k)} onClick={() => setVariant(k)}>
                {label}
              </button>
            ))}
          </div>
          <ReceptionPath key={variant} ref={pathRef} variant={variant} locale={locale} onRuleClick={setRule} />
          <div className="mt-3">
            <ExportBar getSvg={() => pathRef.current} name={`wijaha-reception-${variant}`} locale={locale} />
          </div>
        </Section>
        </Sheet>

        {/* 3. Table --------------------------------------------------------------------- */}
        <Sheet full open={open === 'table'} onClose={close} title={ar ? 'المائدة الرسمية' : 'The formal table'} id="vis-table">
          <Section id="table" desc={ar ? 'اضغط على كل مرحلة لتضيء الأدوات المناسبة لها، أو شغّل العرض الكامل.' : 'Tap each course to light up the right cutlery, or play the full sequence.'}>
          <PlaceSetting ref={tableRef} locale={locale} onRuleClick={setRule} />
          <div className="mt-3">
            <ExportBar getSvg={() => tableRef.current} name="wijaha-place-setting" locale={locale} />
          </div>
          <TableSetter ar={ar} />
        </Section>
        </Sheet>

        {/* الخطأ والصواب ----------------------------------------------------------------- */}
        <Sheet full open={open === 'mistakes'} onClose={close} title={ar ? 'الخطأ والصواب' : 'Wrong and right'} id="vis-mistakes">
          <Section id="mistakes" desc={ar ? 'المس أي لوحة لتنتقل بين الخطأ والصواب.' : 'Touch any plate to flip between wrong and right.'}>
            <div className="wj-mistake-grid" data-testid="mistake-grid">
              {MISTAKES.map((m) => (
                <figure key={m.kind} className="space-y-2">
                  <MistakeArt kind={m.kind} locale={locale} />
                  <figcaption className="text-[15px] text-[var(--ink-2)] leading-snug">{ar ? m.rightAr : m.rightEn}</figcaption>
                </figure>
              ))}
            </div>
          </Section>
        </Sheet>

        {/* 4. Podium ---------------------------------------------------------------------- */}
        <Sheet full open={open === 'podium'} onClose={close} title={ar ? 'المنصة والأعلام' : 'Podium and flags'} id="vis-podium">
          <Section id="podium" desc={ar ? 'ثلاثة مشاهد بروتوكولية شائعة: توقيع اتفاقية، ومنصة كلمة، وصورة تذكارية.' : 'Three common protocol scenes: a signing, a speech stage and a commemorative photo.'}>
          <div className="flex flex-wrap gap-2 mb-4" role="tablist">
            {(Object.keys(SCENE_NAMES) as PodiumScene[]).map((k) => (
              <button key={k} role="tab" aria-selected={scene === k} type="button" className={chip(scene === k)} onClick={() => setScene(k)}>
                {tr(locale, SCENE_NAMES[k].ar, SCENE_NAMES[k].en)}
              </button>
            ))}
          </div>
          <PodiumFlags ref={podiumRef} scene={scene} locale={locale} onRuleClick={setRule} />
          <div className="mt-3">
            <ExportBar getSvg={() => podiumRef.current} name={`wijaha-${scene}`} locale={locale} />
          </div>
        </Section>
        </Sheet>

        {/* 5. Share card ------------------------------------------------------------------- */}
        <Sheet full open={open === 'card'} onClose={close} title={ar ? 'بطاقة المشاركة' : 'The share card'} id="vis-card">
          <Section id="card" desc={ar ? 'حوّل أي نصيحة إلى بطاقة أنيقة بمقاس 4:5 جاهزة لواتساب وإنستغرام.' : 'Turn any advice into an elegant 4:5 card ready for WhatsApp and Instagram.'}>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
            <div className="rounded-2xl overflow-hidden border border-[var(--line)] shadow-sm max-w-[420px] w-full mx-auto">
              <ShareCard ref={cardRef} locale={locale} kicker={kicker} title={title} points={points} accent={accent} />
            </div>
            <div className="space-y-4">
              <label className="block">
                <span className="text-xs font-bold text-[var(--ink-2)]">{ar ? 'الشارة العلوية' : 'Top label'}</span>
                <input value={kicker} onChange={(e) => setKicker(e.target.value.slice(0, 40))} className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[var(--ink-2)]">{ar ? 'العنوان' : 'Title'}</span>
                <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 90))} className="mt-1 w-full min-h-[44px] rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 text-sm" />
              </label>
              <label className="block">
                <span className="text-xs font-bold text-[var(--ink-2)]">{ar ? 'النقاط (سطر لكل نقطة، حتى 5)' : 'Points (one per line, up to 5)'}</span>
                <textarea value={pointsText} onChange={(e) => setPointsText(e.target.value.slice(0, 700))} rows={6} className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm leading-relaxed" />
              </label>
              <div>
                <span className="text-xs font-bold text-[var(--ink-2)] block mb-1.5">{ar ? 'اللون' : 'Accent'}</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={ar ? 'اللون' : 'Accent'}>
                  {(Object.keys(ACCENTS) as CardAccent[]).map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={accent === k} onClick={() => setAccent(k)} className={`${chip(accent === k)} inline-flex items-center gap-2`}>
                      <span className="w-3.5 h-3.5 rounded-full" style={{ background: ACCENTS[k].main }} aria-hidden="true" />
                      {tr(locale, ACCENTS[k].name.ar, ACCENTS[k].name.en)}
                    </button>
                  ))}
                </div>
              </div>
              <ExportBar getSvg={() => cardRef.current} name="wijaha-card" locale={locale} share scale={1} />
            </div>
          </div>
        </Section>
        </Sheet>

        {/* 6. Timeline ------------------------------------------------------------------------ */}
        <Sheet full open={open === 'timeline'} onClose={close} title={ar ? 'برنامج الزيارة' : 'The visit programme'} id="vis-timeline">
          <Section id="timeline" desc={ar ? 'كل بند يأخذ أيقونته ولونه تلقائياً، والبرنامج يظهر تدريجياً كما تتصفحه.' : 'Every item gets its icon and colour automatically, and the programme unfolds as you scroll.'}>
          <VisualTimeline days={ar ? SAMPLE_PROGRAM_AR : SAMPLE_PROGRAM_EN} locale={locale} onInspectRule={setRule} />
        </Section>
        </Sheet>
      </div>
      <RuleDialog ruleId={rule} locale={locale} onClose={() => setRule(null)} />
    </AppShell>
  );
}
