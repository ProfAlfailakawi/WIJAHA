import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Check, RotateCcw, Sparkles,
} from 'lucide-react';
import { planLayout, ROOM, type SeatSpot } from '../../shared/visuals/seating.ts';
import { sortByPrecedence, titleTier, type Guest } from '../../shared/visuals/precedence.ts';
import { anchorFor, Door, FurnitureView, makeMeasure, PersonDisc, useSvgIds, VisualDefs } from './svg-kit.tsx';
import { layoutLabels } from '../../shared/visuals/label-layout.ts';
import { tiltToward } from '../../shared/visuals/majlis-geometry.ts';
import { MajlisLightDefs, MajlisLightLayer } from './MajlisLight.tsx';
import { MajlisBalance } from './MajlisBalance.tsx';
import { useTimeOfDay } from './MajlisControls.tsx';

/**
 * «المجلس الحي» — a top-down Gulf majlis. Drag (or tap) a guest chip onto a seat: the seat that fits the
 * guest's rank glows, the chip snaps there, and a short note explains the protocol reason. Uses the same
 * majlis geometry and title-based precedence as the seating studio, so the result can be applied to the plan.
 * The precedence is a suggestion from titles; the host's protocol office has the final word.
 */

const TIER_AR: Record<number, string> = {
  10: 'رأس الدولة', 9: 'ولي العهد ورؤساء الحكومة والمجالس', 8: 'نواب رئيس الوزراء وأصحاب السمو', 7: 'الوزراء',
  6: 'السفراء', 5: 'الوكلاء ورؤساء الهيئات والجامعات', 4: 'الوكلاء المساعدون والمديرون العامّون', 3: 'المديرون والعمداء', 2: 'المستشارون وأصحاب الألقاب المهنية', 1: 'ضيوف بلا منصب محدد',
};
const TIER_EN: Record<number, string> = {
  10: 'heads of state', 9: 'crown princes, heads of government and parliament', 8: 'deputy PMs and highnesses', 7: 'ministers',
  6: 'ambassadors', 5: 'undersecretaries, heads of authorities and universities', 4: 'assistant undersecretaries and directors general', 3: 'directors and deans', 2: 'advisers and professional titles', 1: 'guests without a set office',
};

/** Why a seat of this rank sits where it does (majlis geometry from shared/visuals/seating.ts). */
function seatReason(spot: SeatSpot, ar: boolean): string {
  const r = spot.rank;
  if (r === 2) return ar ? 'يمين المضيف في صدر المجلس: أرفع مقعد بعد المضيف، يُخصّ به أعلى الضيوف مقاماً.' : "The host's right at the head of the majlis: the highest seat after the host, kept for the highest-ranking guest.";
  if (r === 3) return ar ? 'يسار المضيف: المقعد الثاني في الشرف، للضيف التالي في المقام.' : "The host's left: the second seat of honour, for the next guest in rank.";
  if (spot.y < 150) return ar ? 'بقية صدر المجلس: يتناوب المقام يميناً ثم يساراً مبتعداً عن المضيف.' : 'The rest of the head row: rank alternates right then left, moving away from the host.';
  const right = spot.x < ROOM.w / 2;
  return ar
    ? `الجانب ${right ? 'الأيمن' : 'الأيسر'} للمضيف: كلما اقترب المقعد من صدر المجلس علا مقامه، والتناوب بين الجانبين يبدأ باليمين.`
    : `The host's ${right ? 'right' : 'left'} wall: the closer to the head, the higher the seat; the sides alternate starting on the right.`;
}

interface Placed { [seatRank: number]: string }

export function LiveMajlis({
  guests,
  hostName,
  ar,
  maxGuests,
  onApply,
}: {
  guests: Guest[];
  hostName: string;
  ar: boolean;
  maxGuests: number;
  onApply?: () => void;
}) {
  const p = useSvgIds();
  const reduced = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const pool = useMemo(() => guests.filter((g) => g.name.trim()).slice(0, maxGuests), [guests, maxGuests]);
  const ideal = useMemo(() => sortByPrecedence(pool), [pool]);
  const plan = useMemo(() => planLayout('majlis', pool.length + 1), [pool.length]);
  const seats = plan.seats.slice(0, pool.length + 1);
  /** Seat rank → the tier that belongs there (ties: any guest of that tier fits). */
  const tierFor = (rank: number) => (ideal[rank - 2] ? titleTier(ideal[rank - 2].title) : 1);

  const [placed, setPlaced] = useState<Placed>({});
  const [picked, setPicked] = useState<string>('');
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; moved: boolean; sx: number; sy: number } | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [justPlaced, setJustPlaced] = useState<number>(0);
  const [tod] = useTimeOfDay();
  // «ميزان المقام»: tips toward a seat that is wrong for the guest, then levels as the guest moves to the right one.
  const [bal, setBal] = useState<{ show: boolean; tilt: -1 | 0 | 1; msg: string }>({ show: false, tilt: 0, msg: '' });
  const balTimers = useRef<number[]>([]);
  const [px, setPx] = useState(0);
  useEffect(() => () => balTimers.current.forEach((t) => window.clearTimeout(t)), []);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setPx(el.getBoundingClientRect().width));
    ro.observe(el);
    setPx(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);
  const VB_W = 712;
  const unit = VB_W / (px || VB_W);
  const fs = Math.max(16, Math.min(34, 13.5 * unit));
  const dragRef = useRef(drag);
  dragRef.current = drag;

  // A new guest list starts a fresh majlis.
  const key = pool.map((g) => `${g.id}:${g.title}`).join('|');
  useEffect(() => {
    setPlaced({});
    setPicked('');
    setNote(null);
  }, [key]);

  const seatedIds = new Set(Object.values(placed));
  const waiting = pool.filter((g) => !seatedIds.has(g.id));
  const active = drag?.id || picked;
  const activeGuest = pool.find((g) => g.id === active);

  /** The free seat this guest belongs in: the highest free rank whose tier matches the guest's tier. */
  const rightSeatFor = (g: Guest): SeatSpot | undefined => {
    const t = titleTier(g.title);
    return seats.find((s) => s.rank > 1 && !placed[s.rank] && tierFor(s.rank) === t);
  };
  const target = activeGuest ? rightSeatFor(activeGuest) : undefined;

  const seat = (g: Guest, dropRank?: number) => {
    const right = rightSeatFor(g);
    if (!right) return;
    const ok = dropRank === undefined || dropRank === right.rank;
    setPlaced((pl) => ({ ...pl, [right.rank]: g.id }));
    setJustPlaced(right.rank);
    setPicked('');
    if (!ok) {
      const wrongSeat = seats.find((x) => x.rank === dropRank);
      balTimers.current.forEach((t) => window.clearTimeout(t));
      const msg = ar ? `${g.name} أعلى من هذا المقعد؛ مقامه يرجّح كفّة مقعد آخر.` : `${g.name} outranks that seat, so the balance leans.`;
      setBal({ show: true, tilt: 0, msg });
      balTimers.current = [
        window.setTimeout(() => setBal({ show: true, tilt: wrongSeat ? tiltToward(wrongSeat.x) : 1, msg }), 60),
        window.setTimeout(() => setBal({ show: true, tilt: 0, msg: ar ? 'تعادل الميزان.' : 'Level again.' }), 2100),
        window.setTimeout(() => setBal({ show: false, tilt: 0, msg: '' }), 3400),
      ];
    }
    const tierName = (ar ? TIER_AR : TIER_EN)[titleTier(g.title)];
    const who = `${g.name}${g.title ? ` (${g.title})` : ''}`;
    setNote({
      ok,
      text: ar
        ? `${ok ? 'أحسنت' : 'انتقل إلى مقعده'}: ${who} في المقعد ${right.rank}. ${seatReason(right, true)} الفئة: ${tierName}.`
        : `${ok ? 'Well placed' : 'Moved to the right seat'}: ${who} in seat ${right.rank}. ${seatReason(right, false)} Group: ${tierName}.`,
    });
  };

  const toSvg = (cx: number, cy: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = cx;
    pt.y = cy;
    return pt.matrixTransform(ctm.inverse());
  };
  const seatAt = (cx: number, cy: number): number | undefined => {
    const q = toSvg(cx, cy);
    if (!q) return undefined;
    let best: number | undefined;
    let dist = 70;
    for (const s of seats) {
      if (s.rank === 1 || placed[s.rank]) continue;
      const d = Math.hypot(s.x - q.x, s.y - q.y);
      if (d < dist) { dist = d; best = s.rank; }
    }
    return best;
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const moved = cur.moved || Math.hypot(e.clientX - cur.sx, e.clientY - cur.sy) > 6;
      setDrag({ ...cur, x: e.clientX, y: e.clientY, moved });
    };
    const up = (e: PointerEvent) => {
      const cur = dragRef.current;
      setDrag(null);
      if (!cur) return;
      const g = pool.find((x) => x.id === cur.id);
      if (!g) return;
      if (!cur.moved) { setPicked((pk) => (pk === g.id ? '' : g.id)); return; }
      const rank = seatAt(e.clientX, e.clientY);
      if (rank !== undefined) seat(g, rank);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', () => setDrag(null), { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.id]);

  const labels = useMemo(() => {
    const items = seats.flatMap((s) => {
      const gid = s.rank === 1 ? 'host' : placed[s.rank];
      const g = pool.find((x) => x.id === gid);
      const text = s.rank === 1 ? (hostName || (ar ? 'المضيف' : 'Host')) : g?.name;
      return text ? [{ id: String(s.rank), x: s.x, y: s.y, text }] : [];
    });
    return layoutLabels(items, {
      fontSize: fs,
      seatRadius: 25,
      bounds: { x: 54, y: 46, w: 650, h: 456 },
      avoidRects: [{ x: ROOM.w / 2 - Math.max(80, fs * 4.6), y: 40, w: Math.max(160, fs * 9.2), h: 28 }],
      edgeRects: plan.furniture.flatMap((f) => (f.kind === 'rrect' ? [{ x: f.x, y: f.y, w: f.w, h: f.h }] : [])),
      measure: makeMeasure(`700 ${fs}px Alexandria`),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats.length, placed, pool, hostName, fs, ar]);

  const done = pool.length > 0 && waiting.length === 0;
  const hover = drag?.moved ? seatAt(drag.x, drag.y) : undefined;

  return (
    <section className="wj-majlis rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-4" aria-labelledby="live-majlis-h" data-testid="live-majlis">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--gold-ink)]"><Sparkles className="w-5 h-5" aria-hidden="true" />{ar ? 'جديد' : 'New'}</p>
          <h2 id="live-majlis-h" className="text-xl font-bold text-[var(--ink)]">{ar ? 'المجلس الحي' : 'The live majlis'}</h2>
          <p className="text-sm text-[var(--ink-2)] leading-relaxed mt-1 max-w-2xl">
            {ar ? 'اسحب كل ضيف إلى مقعد في المجلس، أو المسه ثم المس المقعد. يتوهّج المقعد المناسب لمقامه، ونخبرك بالسبب.' : 'Drag each guest onto a seat, or tap the guest then the seat. The seat that fits their rank glows, and we tell you why.'}
          </p>
        </div>
      </div>

      {bal.show && <MajlisBalance tilt={bal.tilt} message={bal.msg} restMessage="" />}

      <div className="wj-majlis-stage rounded-2xl border border-[var(--line)] bg-[var(--bg)] overflow-hidden">
        <svg ref={svgRef} viewBox="44 40 712 470" className="w-full h-auto select-none block" role="group" aria-label={ar ? 'مجلس خليجي من الأعلى، مقاعد الضيوف' : 'Top-down Gulf majlis, guest seats'} style={{ direction: ar ? 'rtl' : 'ltr' }}>
          <VisualDefs p={p} />
          <MajlisLightDefs p={p} />
          <rect x="10" y="10" width={ROOM.w - 20} height={ROOM.h - 20} rx="22" fill={`url(#${p}-floor)`} stroke="var(--ink-3)" strokeWidth="2" />
          {plan.furniture.map((f, i) => <FurnitureView key={i} f={f} p={p} />)}
          <MajlisLightLayer p={p} tod={tod} room={ROOM} seats={seats.map((s) => ({ id: String(s.rank), rank: s.rank, x: s.x, y: s.y, lit: s.rank === 1 || !!placed[s.rank] }))} />
          <text x={ROOM.w / 2} y="62" textAnchor="middle" fontSize={Math.max(19, fs * 1.1)} fontWeight="700" fill="var(--gold-ink, var(--gold))">{ar ? 'صدر المجلس' : 'Head of the majlis'}</text>
          <Door x={plan.door.x} y={ROOM.h - 10} w={plan.door.w} label={ar ? 'المدخل' : 'Entrance'} locale={ar ? 'ar' : 'en'} fontSize={Math.max(15, fs)} />

          {seats.map((s) => {
            const gid = s.rank === 1 ? 'host' : placed[s.rank];
            const g = pool.find((x) => x.id === gid);
            const isTarget = target?.rank === s.rank;
            const free = s.rank > 1 && !gid;
            const lab = labels.get(String(s.rank));
            const label = lab ? lab.lines.join(' ') : '';
            const discFs = Math.max(15.5, fs);
            return (
              <g
                key={s.rank}
                role={free ? 'button' : undefined}
                tabIndex={free && activeGuest ? 0 : undefined}
                aria-label={free ? (isTarget && activeGuest ? (ar ? `مقعد ${s.rank}، المقعد المناسب لـ${activeGuest.name}` : `Seat ${s.rank}, the matching seat for ${activeGuest.name}`) : ar ? `مقعد ${s.rank}` : `Seat ${s.rank}`) : `${s.rank} ${label}`}
                onClick={free && activeGuest ? () => seat(activeGuest, s.rank) : undefined}
                onKeyDown={free && activeGuest ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), seat(activeGuest, s.rank)) : undefined}
                style={{ cursor: free && activeGuest ? 'pointer' : undefined }}
              >
                <circle cx={s.x} cy={s.y} r="34" fill="transparent" />
                <rect x={s.x - 25} y={s.y - 25} width="50" height="50" rx="13" fill="var(--vz-cushion)" stroke="var(--vz-sofa-line)" strokeWidth="1.2" />
                {isTarget && <circle cx={s.x} cy={s.y} r="31" className="wj-majlis-glow" />}
                {hover === s.rank && !isTarget && <circle cx={s.x} cy={s.y} r="31" fill="none" stroke="var(--ink-3)" strokeWidth="2.5" strokeDasharray="4 4" />}
                {gid ? (
                  <motion.g
                    key={`${s.rank}-${gid}`}
                    initial={justPlaced === s.rank && !reduced ? { scale: 0.4, opacity: 0 } : false}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                  >
                    <PersonDisc x={s.x} y={s.y} rank={s.rank} tone={s.rank === 1 ? 'host' : s.rank === 2 ? 'chief' : 'guest'} p={p} r={Math.max(20, discFs * 0.72)} fontSize={discFs} />
                  </motion.g>
                ) : (
                  <text x={s.x} y={s.y + discFs * 0.36} textAnchor="middle" fontSize={Math.max(19, fs * 1.1)} fontWeight="700" fill="var(--ink-3)" style={{ fontVariantNumeric: 'tabular-nums' }}>{s.rank}</text>
                )}
                {lab && (
                  <text
                    x={lab.x}
                    y={lab.y}
                    textAnchor={lab.align === 'center' ? 'middle' : anchorFor(ar ? 'ar' : 'en', lab.align)}
                    fontSize={fs} fontWeight="700" fill="var(--ink)" stroke="var(--bg)" strokeWidth={fs * 0.28} paintOrder="stroke" strokeLinejoin="round"
                  >
                    {lab.lines.map((line, k) => <tspan key={k} x={lab.x} dy={k === 0 ? 0 : lab.lineHeight}>{line}</tspan>)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Screen readers hear where the picked guest belongs, with the seat number, before they choose a seat. */}
      <p className="sr-only" aria-live="polite" data-testid="majlis-hint">
        {activeGuest && target ? (ar ? `${activeGuest.name}: المقعد المناسب رقم ${target.rank}. اختر مقعداً في المجلس.` : `${activeGuest.name}: the matching seat is number ${target.rank}. Choose a seat in the majlis.`) : ''}
      </p>
      <div className="min-h-[3.5rem]" aria-live="polite" data-testid="majlis-note">
        {note ? (
          <motion.p
            key={note.text}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex items-start gap-2 rounded-2xl border px-3.5 py-3 text-sm leading-relaxed ${note.ok ? 'border-[var(--success)]/40 text-[var(--ink)] bg-[var(--surface-2)]' : 'border-[var(--gold)]/60 text-[var(--ink)] bg-[var(--surface-2)]'}`}
          >
            <Check className={`w-5 h-5 shrink-0 mt-1 ${note.ok ? 'text-[var(--success)]' : 'text-[var(--gold-ink)]'}`} aria-hidden="true" />
            <span>{note.text}</span>
          </motion.p>
        ) : (
          <p className="text-sm text-[var(--ink-3)]">{activeGuest ? (ar ? `المقعد المتوهّج هو مكان ${activeGuest.name}.` : `The glowing seat is where ${activeGuest.name} belongs.`) : ar ? 'اختر ضيفاً من الأسفل للبدء.' : 'Pick a guest below to start.'}</p>
        )}
      </div>

      <div>
        <p className="text-xs font-bold text-[var(--ink-3)] mb-2">{done ? (ar ? 'اكتمل المجلس. الترتيب اقتراح من المناصب؛ القرار لمراسم الجهة المضيفة.' : 'The majlis is complete. This order is a suggestion from titles; the host’s protocol office decides.') : ar ? `ينتظرون مقاعدهم (${waiting.length})` : `Waiting for a seat (${waiting.length})`}</p>
        <ul className="flex flex-wrap gap-2" aria-label={ar ? 'الضيوف' : 'Guests'}>
          {waiting.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                className={`wj-majlis-chip ${picked === g.id ? 'is-picked' : ''} ${drag?.id === g.id && drag.moved ? 'is-dragging' : ''}`}
                aria-pressed={picked === g.id}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
                  setDrag({ id: g.id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false });
                }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked((pk) => (pk === g.id ? '' : g.id)); } }}
                data-testid={`majlis-chip-${g.id}`}
              >
                <span className="wj-majlis-chip-name">{g.name}</span>
                <span className="wj-majlis-chip-title">{g.title || (ar ? 'بلا منصب' : 'No title')}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2 pt-1 border-t border-[var(--line)]">
        <button type="button" className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-2)] cursor-pointer disabled:opacity-50" onClick={() => { setPlaced({}); setNote(null); setPicked(''); }} disabled={Object.keys(placed).length === 0} data-testid="majlis-reset">
          <RotateCcw className="w-5 h-5" aria-hidden="true" />{ar ? 'ابدأ من جديد' : 'Start over'}
        </button>
        {onApply && (
          <button type="button" className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--primary)] bg-[var(--primary)] px-3.5 text-sm font-bold text-[var(--bg)] hover:opacity-90 cursor-pointer disabled:opacity-50" onClick={onApply} disabled={!done} data-testid="majlis-apply">
            <Sparkles className="w-5 h-5" aria-hidden="true" />{ar ? 'اعتمد هذا الترتيب في المخطط' : 'Use this order in the plan'}
          </button>
        )}
      </div>

      {drag?.moved && activeGuest && (
        <div className="wj-majlis-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">{activeGuest.name}</div>
      )}
    </section>
  );
}
