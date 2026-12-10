import { trapFocus } from '../lib/focusTrap';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer, X } from 'lucide-react';
import type { KitEvent, KitGuest } from '../shared/kit/kit-data';
import { naqshFrameSvg, naqshSvgString, PAPER_PALETTE } from '../shared/kit/naqsh-svg';
import { toneFor } from '../shared/design/country-tone';
import { downloadBlob } from './visuals/export';
import '../design/kit.css';

const A4_PX = 793.7;

const nameSize = (n: string, en: boolean) => {
  const k = en ? 1.5 : 1;
  const l = n.length / k;
  return l <= 14 ? '23pt' : l <= 22 ? '19pt' : l <= 32 ? '15.5pt' : '13pt';
};

/** Crop marks as one SVG over the whole sheet (mm). */
function Crop({ xs, ys, x0, x1, y0, y1 }: { xs: number[]; ys: number[]; x0: number; x1: number; y0: number; y1: number }) {
  const L = 4, gap = 1.5;
  const lines: string[] = [];
  for (const x of xs) { lines.push(`M${x} ${y0 - gap - L}V${y0 - gap}`, `M${x} ${y1 + gap}V${y1 + gap + L}`); }
  for (const y of ys) { lines.push(`M${x0 - gap - L} ${y}H${x0 - gap}`, `M${x1 + gap} ${y}H${x1 + gap + L}`); }
  return (
    <svg className="kit-crop" viewBox="0 0 210 297" width="210mm" height="297mm" aria-hidden="true">
      <path d={lines.join('')} stroke="#0F1B33" strokeWidth=".18" fill="none" />
    </svg>
  );
}

function Strip({ seed, iso, cols = 45 }: { seed: string; iso?: string | null; cols?: number }) {
  const html = useMemo(() => naqshSvgString(seed, { cols, rows: 4, cell: 4, iso, palette: PAPER_PALETTE(iso) }), [seed, iso, cols]);
  return <div className="strip" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Half({ g, ev, back, en }: { g: KitGuest; ev: KitEvent; back?: boolean; en: boolean }) {
  return (
    <div className={`kit-half ${back ? 'is-back' : ''}`}>
      <div className="nm">
        <b className="kit-amiri" style={{ fontSize: nameSize(g.name, en) }}>{g.name}</b>
        <span className="gem" />
        {g.title && <span className="ti">{g.title}</span>}
      </div>
      <Strip seed={ev.seed} iso={ev.iso} />
    </div>
  );
}

function PlaceCards({ ev, guests, page, pages, en }: { ev: KitEvent; guests: KitGuest[]; page: number; pages: number; en: boolean }) {
  return (
    <section className={`kit-sheet ${en ? 'kit-en' : ''}`} dir={en ? 'ltr' : 'rtl'} aria-label={en ? 'Place cards' : 'بطاقات الأسماء'}>
      <div className="kit-label">{en ? `Place cards · fold on the dashed line · ${page}/${pages}` : `بطاقات الأسماء · اطوِ عند الخط المنقّط · ${page}/${pages}`}</div>
      <div className="kit-gridcards">
        {guests.map((g) => (
          <div className="kit-tent" key={g.id}>
            <Half g={g} ev={ev} back en={en} />
            <Half g={g} ev={ev} en={en} />
          </div>
        ))}
      </div>
      <Crop xs={[10, 105, 200]} ys={[16.5, 82.5, 148.5, 214.5, 280.5]} x0={10} x1={200} y0={16.5} y1={280.5} />
    </section>
  );
}

function CardShell({ ev, w, h, children, label, en }: { ev: KitEvent; w: number; h: number; children: React.ReactNode; label: string; en: boolean }) {
  const x = (210 - w) / 2, y = (297 - h) / 2;
  const frame = useMemo(() => naqshFrameSvg(ev.seed, w, h, { iso: ev.iso }), [ev.seed, ev.iso, w, h]);
  return (
    <section className={`kit-sheet ${en ? 'kit-en' : ''}`} dir={en ? 'ltr' : 'rtl'} aria-label={label}>
      <div className="kit-label">{label}</div>
      <div className="kit-card" style={{ left: `${x}mm`, top: `${y}mm`, width: `${w}mm`, height: `${h}mm` }}>
        <div className="frame" dangerouslySetInnerHTML={{ __html: frame }} />
        <div className="body">{children}</div>
      </div>
      <Crop xs={[x, x + w]} ys={[y, y + h]} x0={x} x1={x + w} y0={y} y1={y + h} />
    </section>
  );
}

function ToneFoot({ ev, en }: { ev: KitEvent; en: boolean }) {
  const tone = toneFor(ev.iso);
  return (
    <div className="tone">
      <i style={{ background: tone.light }} />
      <span>{ev.countryName ? (en ? `Delegation of ${ev.countryName}` : `وفد ${ev.countryName}`) : (en ? 'Wijaha · protocol' : 'وجاهة · المراسم')}</span>
    </div>
  );
}

function Menu({ ev, en }: { ev: KitEvent; en: boolean }) {
  const courses = en ? ['Welcome', 'First course', 'Main course', 'Sweets'] : ['الاستقبال', 'المقبّلات', 'الطبق الرئيسي', 'الحلويات'];
  const items = ev.menu.length ? ev.menu : null;
  return (
    <CardShell ev={ev} w={148} h={210} en={en} label={en ? 'Menu card' : 'بطاقة قائمة الطعام'}>
      <div className="eyebrow">{ev.title}</div>
      <h3 className="kit-amiri kit-foil">{en ? 'Menu' : 'قائمة الطعام'}</h3>
      <div className="diamond"><i /><u /><i /></div>
      <div className="items">
        {(items ?? courses).map((c, i) => (
          <div className="kit-dish" key={i}>
            {!items && <small>{c}</small>}
            {items ? <span>{c}</span> : <span className="blank" />}
          </div>
        ))}
      </div>
      <ToneFoot ev={ev} en={en} />
    </CardShell>
  );
}

function Programme({ ev, en }: { ev: KitEvent; en: boolean }) {
  const rows = ev.programme.slice(0, 8);
  return (
    <CardShell ev={ev} w={148} h={210} en={en} label={en ? 'Programme card' : 'بطاقة البرنامج'}>
      <div className="eyebrow">{ev.title}</div>
      <h3 className="kit-amiri kit-foil">{en ? 'Programme' : 'برنامج المناسبة'}</h3>
      <div className="diamond"><i /><u /><i /></div>
      <div className="items"><div className="kit-prog">
        {rows.length === 0 && <span style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#5A6377' }}>{en ? 'Add the running order here.' : 'يُكتب هنا تسلسل الفقرات.'}</span>}
        {rows.map((m, i) => (<React.Fragment key={i}><time>{m.time ?? '—'}</time><span>{m.title}</span></React.Fragment>))}
      </div></div>
      <ToneFoot ev={ev} en={en} />
    </CardShell>
  );
}

function Welcome({ ev, en }: { ev: KitEvent; en: boolean }) {
  const tone = toneFor(ev.iso);
  const frame = useMemo(() => naqshFrameSvg(ev.seed, 190, 277, { iso: ev.iso, band: 5 }), [ev.seed, ev.iso]);
  const greet = en ? tone.greeting.en : tone.greeting.ar;
  return (
    <section className={`kit-sheet kit-welcome ${en ? 'kit-en' : ''}`} dir={en ? 'ltr' : 'rtl'} aria-label={en ? 'Welcome board' : 'لوحة الترحيب'}>
      <div className="kit-label">{en ? 'Welcome board' : 'لوحة الترحيب'}</div>
      <div className="kit-card" style={{ left: '10mm', top: '10mm', width: '190mm', height: '277mm' }}>
        <div className="frame" dangerouslySetInnerHTML={{ __html: frame }} />
        <div className="body" style={{ justifyContent: 'center', inset: '30mm 24mm' }}>
          <div className="eyebrow">{ev.countryName ? (en ? `Delegation of ${ev.countryName}` : `وفد ${ev.countryName}`) : (en ? 'Our guests' : 'ضيوفنا الكرام')}</div>
          <div className="big kit-amiri kit-foil" style={{ marginTop: '10mm', fontSize: greet.length > 14 ? '46pt' : '68pt' }}>{greet}</div>
          <div className="diamond" style={{ marginTop: '10mm' }}><i /><u /><i /></div>
          <div className="ev kit-amiri">{ev.title}</div>
          <div className="wc">{en ? 'We are honoured by your presence.' : 'يشرّفنا حضوركم.'}</div>
          <div className="tone" style={{ marginTop: '16mm' }}><i style={{ background: tone.light, width: '60mm', height: '1.6mm' }} /></div>
        </div>
      </div>
      <Crop xs={[10, 200]} ys={[10, 287]} x0={10} x1={200} y0={10} y1={287} />
    </section>
  );
}

export function kitFontsReady(): Promise<unknown> {
  if (!document.fonts?.load) return Promise.resolve();
  return Promise.race([
    Promise.all([
      document.fonts.load('700 24px "Amiri"'), document.fonts.load('400 14px "IBM Plex Sans Arabic"'),
      document.fonts.load('700 14px "IBM Plex Sans Arabic"'), document.fonts.load('700 24px "Cormorant Garamond"'),
    ]).then(() => document.fonts.ready),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}

export default function KitPrint({ event, ar, onClose }: { event: KitEvent; ar: boolean; onClose: () => void }) {
  const en = !ar;
  const stage = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fit = () => { const w = stage.current?.clientWidth ?? window.innerWidth; setZoom(Math.min(1, Math.max(0.3, (w - 16) / A4_PX))); };
    fit();
    window.addEventListener('resize', fit);
    const overlay = document.querySelector<HTMLElement>('.kit-overlay');
    const release = trapFocus(overlay);
    overlay?.querySelector<HTMLElement>('button')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; release(); };
  }, [onClose]);

  const guests = event.guests.length ? event.guests : [];
  const pages: KitGuest[][] = [];
  for (let i = 0; i < Math.min(guests.length, 24); i += 8) pages.push(guests.slice(i, i + 8));

  const print = async () => {
    setBusy(true);
    try { await kitFontsReady(); } finally { setBusy(false); }
    document.body.classList.add('kit-printing');
    const done = () => { document.body.classList.remove('kit-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const saveCloth = () => {
    const svg = naqshSvgString(event.seed, { cols: 41, rows: 28, cell: 8, iso: event.iso, palette: PAPER_PALETTE(event.iso) });
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'wijaha-naqsh.svg');
  };

  return createPortal(
    <div className="kit-overlay" role="dialog" aria-modal="true" aria-label={ar ? 'طقم المناسبة' : 'Occasion kit'} style={{ ['--kit-zoom' as string]: zoom }}>
      <div className="kit-chrome">
        <h2>{ar ? 'طقم المناسبة' : 'Occasion kit'}</h2>
        <button type="button" className="wj-btn-text" onClick={saveCloth}><Download className="w-5 h-5" aria-hidden="true" />{ar ? 'النقشة SVG' : 'Cloth SVG'}</button>
        <button type="button" className="wj-btn-text" onClick={onClose}><X className="w-5 h-5" aria-hidden="true" />{ar ? 'إغلاق' : 'Close'}</button>
        <button type="button" onClick={() => void print()} disabled={busy}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl font-bold bg-[var(--primary)] text-[var(--primary-fg)]">
          <Printer className="w-5 h-5" aria-hidden="true" />{ar ? 'اطبع الطقم' : 'Print the kit'}
        </button>
      </div>
      <div className="kit-stage" ref={stage}>
        {pages.map((g, i) => <PlaceCards key={i} ev={event} guests={g} page={i + 1} pages={pages.length} en={en} />)}
        <Menu ev={event} en={en} />
        <Programme ev={event} en={en} />
        <Welcome ev={event} en={en} />
      </div>
    </div>,
    document.body,
  );
}
