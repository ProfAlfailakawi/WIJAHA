import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { fromPercent, planLayout, ROOM, type LayoutKind } from '../../shared/visuals/seating.ts';
import { layoutLabels, shortName, type Rect } from '../../shared/visuals/label-layout.ts';
import { coffeeOrder, compactFurniture, compactPoint, COMPACT_ROOM, type TimeOfDay } from '../../shared/visuals/majlis-geometry.ts';
import { anchorFor, Chair, Door, FurnitureView, makeMeasure, PersonDisc, Room, svgDir, tr, useSvgIds, VisualDefs, type Tone } from './svg-kit.tsx';
import { MajlisLightDefs, MajlisLightLayer } from './MajlisLight.tsx';
import { MajlisThread, type ThreadStop } from './MajlisThread.tsx';

export { shortName };

export interface FloorSeat {
  id: string;
  label: string;
  role?: string;
  rank?: number;
  /** Percent coordinates (5..95), as stored in SeatNode. */
  x: number;
  y: number;
}

const isAide = (s: FloorSeat) => /مترجم|interpreter|منسق|liaison|مسؤول المراسم|protocol lead/i.test(`${s.label} ${s.role ?? ''}`);

export function toneOf(seat: FloorSeat): Tone {
  if (seat.rank === 1) return 'host';
  if (seat.rank === 2) return 'chief';
  return isAide(seat) ? 'aide' : 'guest';
}

export const LAYOUT_NAMES: Record<LayoutKind, { ar: string; en: string }> = {
  majlis: { ar: 'المجلس الخليجي', en: 'Gulf majlis' },
  round: { ar: 'مائدة مستديرة', en: 'Round banquet' },
  rect: { ar: 'مباحثات ثنائية', en: 'Bilateral talks' },
  u_shape: { ar: 'حرف U', en: 'U-shape' },
  theatre: { ar: 'قاعة مسرح', en: 'Theatre' },
};

/** Below this rendered width the Gulf majlis is drawn narrower so it fills a phone screen. */
const COMPACT_BELOW = 560;

interface Props {
  layout: LayoutKind;
  seats: FloorSeat[];
  locale: string;
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Change this number to replay the "guests take their seats" animation. */
  animateKey?: number;
  /** Enables drag-and-drop: dropping a seat on another swaps them. */
  onSwap?: (fromId: string, toId: string) => void;
  /** Show a short name label under every seat. */
  showNames?: boolean;
  /** Seats to ring in amber (e.g. precedence warnings). They also stay dark under the room light. */
  warnIds?: string[];
  /** Room light («ضوء المقام»); omitted = no light. */
  tod?: TimeOfDay;
  /** Coffee thread («خيط الفنجان»): `key` changes to replay. */
  thread?: { on: boolean; key: number };
  className?: string;
  ariaLabel?: string;
}

export const SeatingFloorplan = forwardRef<SVGSVGElement, Props>(function SeatingFloorplan(
  { layout, seats, locale, selectedId, onSelect, animateKey = 0, className, ariaLabel, onSwap, showNames = false, warnIds = [], tod, thread },
  ref,
) {
  const innerRef = useRef<SVGSVGElement | null>(null);
  useImperativeHandle(ref, () => innerRef.current as SVGSVGElement);
  type Drag = { id: string; x: number; y: number; moved: boolean; target?: string };
  const [drag, setDragState] = useState<Drag | null>(null);
  // Pointer events can arrive faster than React re-renders, so the latest drag lives in a ref too.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDragState(next);
  };

  const [px, setPx] = useState(0);
  useEffect(() => {
    const el = innerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setPx(el.getBoundingClientRect().width));
    ro.observe(el);
    setPx(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const compact = layout === 'majlis' && px > 0 && px < COMPACT_BELOW;
  const room: { w: number; h: number } = compact ? COMPACT_ROOM : ROOM;
  /** SVG units per CSS pixel: how big one screen pixel is inside the drawing. */
  const unit = room.w / (px || room.w);
  const fs = Math.max(11.5, Math.min(34, 13.5 * unit));

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = innerRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p2 = pt.matrixTransform(ctm.inverse());
    return { x: p2.x, y: p2.y };
  };
  const p = useSvgIds();
  const reduced = useReducedMotion();
  const plan = useMemo(() => planLayout(layout, seats.length), [layout, seats.length]);
  const furniture = useMemo(() => (compact ? compactFurniture(plan.furniture) : plan.furniture), [compact, plan]);
  const ordered = useMemo(() => [...seats].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)), [seats]);
  const posOf = (s: { x: number; y: number }) => {
    const q = fromPercent(s.x, s.y);
    return compact ? compactPoint(q.x, q.y) : q;
  };
  const door = compact ? { ...plan.door, x: room.w / 2 } : plan.door;
  const host = ordered.find((s) => s.rank === 1);
  const chief = ordered.find((s) => s.rank === 2);
  const hp = host ? posOf(host) : null;
  const cp = chief ? posOf(chief) : null;
  const animate = animateKey > 0 && !reduced;
  const threadOn = !!thread?.on;

  const facingFor = (s: FloorSeat): number => {
    const spot = plan.seats.find((x) => x.rank === s.rank);
    if (spot) return spot.facing;
    const { x, y } = posOf(s);
    return (Math.atan2(255 - y, room.w / 2 - x) * 180) / Math.PI;
  };

  // The order the coffee is served (guest of honour first, host last), with the seat each stop belongs to.
  const stops: ThreadStop[] = useMemo(() => {
    if (!threadOn) return [];
    const byRank = new Map(ordered.map((s) => [s.rank ?? 0, s]));
    return coffeeOrder(layout, ordered.map((s) => s.rank ?? 0))
      .map((r) => byRank.get(r))
      .filter((s): s is FloorSeat => !!s)
      .map((s, i) => ({ ...posOf(s), order: i + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadOn, ordered, layout, compact]);

  // Name labels: placed so no label touches another label, a seat, the room captions or a coffee-order badge.
  const labels = useMemo(() => {
    if (!showNames) return null;
    const measure = makeMeasure(`700 ${fs}px Alexandria`);
    const avoid: Rect[] = [{ x: room.w / 2 - Math.max(70, fs * 4.6), y: 16, w: Math.max(140, fs * 9.2), h: 32 }, { x: door.x - door.w / 2 - 10, y: room.h - 66, w: door.w + 150, h: 56 }];
    const chosen = layoutLabels(
      ordered.map((s) => ({ id: s.id, ...posOf(s), text: s.label })),
      {
        fontSize: fs,
        seatRadius: layout === 'majlis' ? 23 : 24,
        bounds: { x: 14, y: 14, w: room.w - 28, h: room.h - 28 },
        // The rug is a keep-out too: a name printed across its pattern is hard to read and looks like it belongs to the rug.
        avoidRects: [...(layout === 'majlis' ? avoid : avoid.slice(1)), ...furniture.flatMap((f) => (f.kind === 'rrect' && f.tone === 'rug' ? [{ x: f.x, y: f.y, w: f.w, h: f.h }] : []))],
        avoidCircles: threadOn ? ordered.map((s) => ({ ...posOf(s), x: posOf(s).x + 20, y: posOf(s).y + 20, r: Math.max(11, 13.5 * unit) * 0.78 + 6 })) : [],
        edgeRects: furniture.flatMap((f) => (f.kind === 'rrect' ? [{ x: f.x, y: f.y, w: f.w, h: f.h }] : [])),
        measure,
      },
    );
    return chosen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showNames, ordered, fs, compact, layout, threadOn, room.w, furniture, unit]);

  const discFs = Math.max(15.5, 13.5 * unit);
  const discR = (base: number) => Math.max(base, discFs * 0.72);
  const hit = Math.max(26, 23 * unit);
  const capFs = Math.max(17, 13.5 * unit * 1.15);

  return (
    <svg
      ref={innerRef}
      viewBox={`0 0 ${room.w} ${room.h}`}
      role={onSelect ? 'group' : 'img'}
      aria-label={ariaLabel ?? tr(locale, 'مخطط الجلوس', 'Seating plan')}
      className={className ?? 'w-full h-auto select-none'}
      style={{ direction: svgDir(locale), maxHeight: 'none' }}
      onPointerMove={
        onSwap
          ? (e) => {
              const cur = dragRef.current;
              if (!cur) return;
              const { x, y } = toSvg(e);
              const moved = cur.moved || Math.hypot(x - cur.x, y - cur.y) > 8;
              let target: string | undefined;
              let best = Math.max(40, 30 * unit);
              for (const sd of ordered) {
                if (sd.id === cur.id) continue;
                const q = posOf(sd);
                const d = Math.hypot(q.x - x, q.y - y);
                if (d < best) {
                  best = d;
                  target = sd.id;
                }
              }
              setDrag({ ...cur, moved, target, x: moved ? x : cur.x, y: moved ? y : cur.y });
            }
          : undefined
      }
      onPointerUp={
        onSwap
          ? () => {
              const cur = dragRef.current;
              if (cur?.moved && cur.target) onSwap(cur.id, cur.target);
              setDrag(null);
            }
          : undefined
      }
      onPointerCancel={onSwap ? () => setDrag(null) : undefined}
    >
      <VisualDefs p={p} />
      {tod && <MajlisLightDefs p={p} />}
      <Room p={p} w={room.w} h={room.h} />

      {furniture.map((f, i) => (
        <FurnitureView key={i} f={f} p={p} />
      ))}

      {tod && <MajlisLightLayer p={p} tod={tod} room={room} seats={ordered.map((s) => ({ id: s.id, rank: s.rank ?? 99, lit: !warnIds.includes(s.id), ...posOf(s) }))} />}

      {layout === 'majlis' && (
        <text className="wj-mj-room" x={room.w / 2} y={Math.max(40, 24 + capFs * 0.8)} textAnchor="middle" fontSize={capFs} fontWeight="700" fill="var(--gold-ink, var(--gold))" letterSpacing="1">
          {tr(locale, 'صدر المجلس', 'HEAD OF THE MAJLIS')}
        </text>
      )}
      {layout === 'theatre' && (
        <text x={room.w / 2} y="138" textAnchor="middle" fontSize={capFs} fontWeight="700" fill="var(--ink-2)">
          {tr(locale, 'المنصة', 'Stage')}
        </text>
      )}
      {layout === 'round' && (
        <text x="400" y="262" textAnchor="middle" fontSize={Math.max(15, capFs * 0.9)} fontWeight="700" fill="var(--fx-cream)">
          {tr(locale, 'مائدة رسمية', 'Formal table')}
        </text>
      )}
      {layout === 'rect' && (
        <text x="400" y="262" textAnchor="middle" fontSize={Math.max(15, capFs * 0.9)} fontWeight="700" fill="var(--fx-cream)">
          {tr(locale, 'طاولة المباحثات', 'Negotiation table')}
        </text>
      )}

      <Door x={door.x} y={room.h - 10} w={door.w} label={tr(locale, 'المدخل', 'Entrance')} locale={locale} fontSize={Math.max(15, 13.5 * unit)} />

      {/* The host's right hand: a gold arc between rank 1 and rank 2. */}
      {hp && cp && (
        <g>
          <path
            d={`M${hp.x} ${hp.y}Q${(hp.x + cp.x) / 2} ${(hp.y + cp.y) / 2 + (layout === 'round' ? -26 : layout === 'majlis' || layout === 'u_shape' ? 34 : 22)} ${cp.x} ${cp.y}`}
            fill="none"
            stroke="var(--gold)"
            strokeWidth="2.2"
            strokeDasharray="2 6"
            strokeLinecap="round"
          />
          {!showNames && <text x={(hp.x + cp.x) / 2} y={layout === 'majlis' || layout === 'u_shape' ? Math.max(hp.y, cp.y) + 44 : Math.min(hp.y, cp.y) - (layout === 'round' ? 36 : 20)} textAnchor="middle" fontSize={Math.max(13, 13.5 * unit)} fontWeight="700" fill="var(--gold-ink, var(--gold))">
            {tr(locale, 'يمين المضيف', "Host's right")}
          </text>}
        </g>
      )}

      {threadOn && <MajlisThread stops={stops} playKey={thread?.key ?? 0} animated={!reduced && (thread?.key ?? 0) > 0} unit={unit} />}

      {ordered.map((seat, idx) => {
        const { x, y } = posOf(seat);
        const tone = toneOf(seat);
        const selected = selectedId === seat.id;
        const initial = animate ? { x: door.x - x, y: door.y - y - 10, opacity: 0, scale: 0.6 } : false;
        const lab = labels?.get(seat.id);
        return (
          <motion.g
            key={`${seat.id}-${animateKey}`}
            initial={initial}
            animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            transition={{ delay: animate ? 0.15 * idx : 0, duration: animate ? 0.7 : 0, type: 'spring', stiffness: 90, damping: 16 }}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={`${seat.rank ?? ''} ${seat.label}`}
            onClick={onSelect ? () => onSelect(seat.id) : undefined}
            onKeyDown={onSelect ? (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(seat.id)) : undefined}
            className={onSwap ? 'cursor-grab outline-none' : onSelect ? 'cursor-pointer outline-none' : undefined}
            onPointerDown={
              onSwap
                ? (e: React.PointerEvent) => {
                    innerRef.current?.setPointerCapture(e.pointerId);
                    const p0 = toSvg(e);
                    setDrag({ id: seat.id, x: p0.x, y: p0.y, moved: false });
                  }
                : undefined
            }
            style={{ transformBox: 'fill-box', transformOrigin: 'center', touchAction: onSwap ? 'none' : undefined, opacity: drag?.moved && drag.id === seat.id ? 0.35 : undefined }}
          >
            <title>{`${seat.rank ?? ''} · ${seat.label}${seat.role ? ` (${seat.role})` : ''}`}</title>
            <circle cx={x} cy={y} r={hit} fill="transparent" />
            {layout === 'majlis' ? (
              <rect x={x - 21} y={y - 21} width="42" height="42" rx="12" fill="var(--vz-cushion)" stroke="var(--vz-sofa-line)" strokeWidth="1.2" transform={`rotate(${facingFor(seat) - 90} ${x} ${y})`} />
            ) : (
              <Chair x={x} y={y} facing={facingFor(seat)} tone={tone} p={p} />
            )}
            {warnIds.includes(seat.id) && <circle cx={x} cy={y} r="25" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="3" />}
            {drag?.moved && drag.target === seat.id && <circle cx={x} cy={y} r="27" fill="none" stroke="var(--gold)" strokeWidth="3.5" />}
            <PersonDisc x={x} y={y} rank={seat.rank ?? '•'} tone={tone} selected={selected} p={p} r={discR(layout === 'majlis' ? 16 : 14)} fontSize={discFs} />
            {lab && (
              <text
                className="wj-mj-name"
                x={lab.x}
                y={lab.y}
                textAnchor={lab.align === 'center' ? 'middle' : anchorFor(locale, lab.align)}
                fontSize={fs}
                fontWeight="700"
                fill="var(--ink)"
                stroke="var(--bg)"
                strokeWidth={fs * 0.28}
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {lab.lines.map((line, i) => (
                  <tspan key={i} x={lab.x} dy={i === 0 ? 0 : lab.lineHeight}>{line}</tspan>
                ))}
              </text>
            )}
          </motion.g>
        );
      })}

      {drag?.moved && (() => {
        const src = ordered.find((q) => q.id === drag.id);
        if (!src) return null;
        return (
          <g pointerEvents="none" opacity="0.92">
            <PersonDisc x={drag.x} y={drag.y} rank={src.rank ?? '•'} tone={toneOf(src)} p={p} r={discR(19)} fontSize={discFs} />
          </g>
        );
      })()}

      {selectedId &&
        (() => {
          const seat = ordered.find((s) => s.id === selectedId);
          if (!seat) return null;
          const { x, y } = posOf(seat);
          const text = seat.label;
          const pf = Math.max(14, 13.5 * unit);
          const w = Math.max(96, text.length * pf * 0.62 + 24);
          const bx = Math.max(24, Math.min(room.w - 24 - w, x - w / 2));
          const by = y > 300 ? y - 62 - pf : y < 200 ? y + 66 : y + 30;
          return (
            <g pointerEvents="none">
              <rect x={bx} y={by} width={w} height={pf * 2.1} rx={pf} fill="var(--primary)" stroke="var(--gold)" strokeWidth="1.4" />
              <text x={bx + w / 2} y={by + pf * 1.45} textAnchor="middle" fontSize={pf} fontWeight="700" fill="var(--bg)">
                {text}
              </text>
            </g>
          );
        })()}
    </svg>
  );
});

/** Ordered legend that mirrors the plan; selecting a row highlights the seat. */
export function SeatLegend({
  seats,
  locale,
  selectedId,
  onSelect,
}: {
  seats: FloorSeat[];
  locale: string;
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const ordered = [...seats].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const bg: Record<Tone, string> = {
    host: 'bg-[var(--fx-navy)] text-[var(--fx-cream)]',
    chief: 'bg-[var(--fx-gold)] text-[var(--fx-navy)]',
    guest: 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--ink-3)]',
    aide: 'bg-[var(--fx-green)] text-[var(--fx-ivory)]',
  };
  return (
    <ol className="grid gap-2 sm:grid-cols-2" aria-label={tr(locale, 'ترتيب الأسبقية', 'Order of precedence')}>
      {ordered.map((s) => (
        <li key={s.id}>
          <button
            type="button"
            onClick={() => onSelect?.(s.id)}
            aria-pressed={selectedId === s.id}
            className={`w-full flex items-center gap-3 rounded-xl border px-3 py-2 text-start transition-colors cursor-pointer min-h-[48px] ${
              selectedId === s.id ? 'border-[var(--gold)] bg-[var(--surface-2)]' : 'border-[var(--line)] bg-[var(--bg)] hover:bg-[var(--surface-2)]/60'
            }`}
          >
            <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-bold tabular-nums ${bg[toneOf(s)]}`}>{s.rank ?? '•'}</span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[var(--ink)] truncate">{s.label}</span>
              {s.role && <span className="block text-xs text-[var(--ink-3)] truncate">{s.role}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
