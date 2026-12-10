/**
 * Collision-free name labels for seat plans (pure, shared by the studio plan and the home majlis).
 * Every label is tried below, beside and above its seat, on one to three lines, and the first position that
 * touches no other seat, no other label and none of the keep-out areas wins. Names are never shortened.
 */

export interface Rect { x: number; y: number; w: number; h: number }
export interface Circle { x: number; y: number; r: number }

export interface LabelSeat { id: string; x: number; y: number; text: string }

export interface LabelPlacement {
  id: string;
  lines: string[];
  /** Physical edge the text hugs: centred on x, or starting at the left / right edge. */
  align: 'center' | 'left' | 'right';
  /** x of the anchor (centre, or the hugged edge). */
  x: number;
  /** Baseline y of the first line. */
  y: number;
  lineHeight: number;
  box: Rect;
  /** True when no clear position existed and the least-bad one was used. */
  crowded: boolean;
}

export interface LabelOptions {
  fontSize: number;
  /** Half the size of a seat (the disc plus its cushion). */
  seatRadius: number;
  bounds: Rect;
  avoidRects?: Rect[];
  avoidCircles?: Circle[];
  measure?: (s: string) => number;
  gap?: number;
}

/** Width estimate for bold Arabic/Latin text; the browser passes a real canvas measure instead. */
export function estimateWidth(s: string, fontSize: number): number {
  let w = 0;
  for (const ch of s) {
    if (ch === ' ') w += 0.3;
    else if (/[؀-ۿ]/.test(ch)) w += /[ًٌٍَُِّْٰ]/.test(ch) ? 0 : 0.5;
    else if (/[A-Z]/.test(ch)) w += 0.68;
    else if (/[0-9]/.test(ch)) w += 0.58;
    else if (/[ilIj.,'|:;!]/.test(ch)) w += 0.3;
    else w += 0.58;
  }
  return w * fontSize * 1.06;
}

/** All ways to break a name into 1..3 lines, keeping the widest line as narrow as possible per line count. */
export function lineOptions(text: string, width: (s: string) => number): string[][] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [['']];
  const options: string[][] = [[words.join(' ')]];
  const best = (parts: number): string[] | null => {
    if (words.length < parts) return null;
    // Exhaustive split points (names are short): minimise the widest line.
    let bestLines: string[] | null = null;
    let bestW = Infinity;
    const rec = (start: number, left: number, acc: string[]) => {
      if (left === 1) {
        const lines = [...acc, words.slice(start).join(' ')];
        const w = Math.max(...lines.map(width));
        if (w < bestW) { bestW = w; bestLines = lines; }
        return;
      }
      for (let i = start + 1; i <= words.length - left + 1; i++) rec(i, left - 1, [...acc, words.slice(start, i).join(' ')]);
    };
    rec(0, parts, []);
    return bestLines;
  };
  for (const n of [2, 3]) {
    const o = best(n);
    if (o) options.push(o);
  }
  return options;
}

const overlapArea = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};
const circleHits = (r: Rect, c: Circle): number => {
  const nx = Math.max(r.x, Math.min(c.x, r.x + r.w));
  const ny = Math.max(r.y, Math.min(c.y, r.y + r.h));
  const d = Math.hypot(nx - c.x, ny - c.y);
  return d < c.r ? (c.r - d) * Math.min(r.w, r.h) + 1 : 0;
};
const outside = (r: Rect, b: Rect): number => {
  const dx = Math.max(0, b.x - r.x) + Math.max(0, r.x + r.w - (b.x + b.w));
  const dy = Math.max(0, b.y - r.y) + Math.max(0, r.y + r.h - (b.y + b.h));
  return dx + dy > 0 ? 400 + (dx + dy) * 4 : 0;
};

export function layoutLabels(seats: LabelSeat[], opts: LabelOptions): Map<string, LabelPlacement> {
  const { fontSize: f, seatRadius: R, bounds } = opts;
  const gap = opts.gap ?? 5;
  const measure = opts.measure ?? ((s: string) => estimateWidth(s, f));
  const lh = f * 1.18;
  const seatCircles: Array<Circle & { id: string }> = seats.map((s) => ({ id: s.id, x: s.x, y: s.y, r: R + 1 }));
  const placed: Rect[] = [];
  const out = new Map<string, LabelPlacement>();

  // Pass 1 places labels in the order given (rank order); pass 2 lets every seat re-choose with all others fixed,
  // which untangles seats that were squeezed out by an earlier, greedier neighbour.
  const order = [...seats, ...seats];
  for (let oi = 0; oi < order.length; oi++) {
    const seat = order[oi];
    if (oi >= seats.length) {
      const old = out.get(seat.id);
      if (old) placed.splice(placed.indexOf(old.box), 1);
    }
    let bestScore = Infinity;
    let best = null as LabelPlacement | null;
    const variants = lineOptions(seat.text, measure);
    for (let vi = 0; vi < variants.length; vi++) {
      const lines = variants[vi];
      const w = Math.max(...lines.map(measure)) + 4;
      const h = lh * lines.length + 2;
      const cands: Array<{ align: LabelPlacement['align']; rect: Rect; pen: number }> = [
        { align: 'center', rect: { x: seat.x - w / 2, y: seat.y + R + gap, w, h }, pen: 0 },
        { align: 'left', rect: { x: seat.x + R + gap, y: seat.y - h / 2, w, h }, pen: 2 },
        { align: 'right', rect: { x: seat.x - R - gap - w, y: seat.y - h / 2, w, h }, pen: 2 },
        { align: 'center', rect: { x: seat.x - w / 2, y: seat.y - R - gap - h, w, h }, pen: 4 },
      ];
      for (const c of cands) {
        // Keep inside the room: slide sideways before giving up.
        const r = { ...c.rect };
        if (r.x < bounds.x) r.x = bounds.x;
        if (r.x + r.w > bounds.x + bounds.w) r.x = bounds.x + bounds.w - r.w;
        let score = c.pen + vi * 6 + w * 0.06 + outside(r, bounds);
        const hit = (area: number) => (area > 0 ? 400 + area * 2 : 0);
        for (const o of placed) score += hit(overlapArea(r, { x: o.x - 3, y: o.y - 2, w: o.w + 6, h: o.h + 4 }));
        for (const k of seatCircles) if (k.id !== seat.id) score += hit(circleHits(r, k));
        // Sliding sideways must not push the text over its own seat.
        score += hit(circleHits(r, { x: seat.x, y: seat.y, r: R - 4 }));
        for (const a of opts.avoidRects ?? []) score += hit(overlapArea(r, a));
        for (const a of opts.avoidCircles ?? []) score += hit(circleHits(r, a));
        if (score < bestScore) {
          bestScore = score;
          const x = c.align === 'center' ? r.x + r.w / 2 : c.align === 'left' ? r.x : r.x + r.w;
          best = { id: seat.id, lines, align: c.align, x, y: r.y + f * 0.92, lineHeight: lh, box: r, crowded: false };
        }
      }
    }
    if (best) {
      best.crowded = bestScore >= 400;
      placed.push(best.box);
      out.set(seat.id, best);
    }
  }
  return out;
}

/** Honorifics removed, nothing truncated (kept for the few callers that want a compact form). */
export function shortName(name: string, max = 11): string {
  const bare = name.replace(/^(معالي|سعادة|الدكتور|الدكتورة|المهندس|المهندسة|د\.|م\.|Dr\.?|Eng\.?|H\.E\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, '').trim() || name;
  return bare.length > max ? `${bare.slice(0, max - 1)}…` : bare;
}
