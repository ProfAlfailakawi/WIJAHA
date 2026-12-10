/**
 * Pure helpers for the majlis visuals: rank light, coffee-service order, time of day, the balance's tilt and
 * the narrow-phone compaction of the Gulf majlis plan. No React here, so every rule is unit-tested.
 */
import type { Furniture, LayoutKind } from './seating.ts';

export type TimeOfDay = 'morning' | 'asr' | 'night';

/** Clock-based default: before noon morning light, until sunset golden hour, then candle light. */
export function autoTimeOfDay(d: Date): TimeOfDay {
  const h = d.getHours();
  return h < 12 ? 'morning' : h < 18 ? 'asr' : 'night';
}

/**
 * How brightly the room's light falls on a seat, 0..1. Rank 2 (the host's right, head of the majlis) is brightest;
 * the host's own seat is almost as bright; the light then falls off smoothly with rank down to a soft floor.
 */
export function lightLevel(rank: number, count: number): number {
  if (rank <= 1) return 0.86;
  if (rank === 2) return 1;
  const span = Math.max(count - 2, 1);
  const t = Math.min(1, (rank - 2) / span);
  return Math.max(0.22, 1 - 0.78 * Math.pow(t, 0.85));
}

/**
 * Coffee-service order: the guest of honour on the host's right first, then round the room along the right
 * hand, back up the other wall, and the host last. For rooms where odd and even ranks form two arms of one ring
 * (majlis, U, round) that is: even ranks ascending, odd ranks (3+) descending, host. Elsewhere: rank order.
 */
export function coffeeOrder(layout: LayoutKind, ranks: number[]): number[] {
  const sorted = [...new Set(ranks)].sort((a, b) => a - b);
  const rest = sorted.filter((r) => r > 1);
  if (layout === 'majlis' || layout === 'u_shape' || layout === 'round') {
    const even = rest.filter((r) => r % 2 === 0);
    const odd = rest.filter((r) => r % 2 === 1).reverse();
    return [...even, ...odd, ...(sorted.includes(1) ? [1] : [])];
  }
  return [...rest, ...(sorted.includes(1) ? [1] : [])];
}

/** Beam direction for a seat: -1 leans to the screen-left, 1 to the screen-right. */
export function tiltToward(x: number, roomW = 800): -1 | 1 {
  return x < roomW / 2 ? -1 : 1;
}

/** Cumulative fraction (0..1) of the thread's length reached at each point (for timing the number badges). */
export function pathFractions(points: Array<{ x: number; y: number }>): number[] {
  const d: number[] = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = d[d.length - 1] || 1;
  return d.map((v) => v / total);
}

/** Catmull-Rom through the points as cubic Béziers: the thread passes exactly through every seat. */
export function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M${r(pts[0].x)} ${r(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${r(c1.x)} ${r(c1.y)} ${r(c2.x)} ${r(c2.y)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return d;
}

/* ---- Narrow phones: the Gulf majlis is drawn narrower and fills the width. ---- */

export const COMPACT_ROOM = { w: 540, h: 520 } as const;
const CX = 400;
const CC = COMPACT_ROOM.w / 2;

/** Maps a point of the 800 x 520 majlis plan into the 540 x 520 compact room. */
export function compactPoint(x: number, y: number): { x: number; y: number } {
  const dx = x - CX;
  // The side walls come in to 220; the head row keeps 62 of every 80.
  const nx = Math.abs(dx) > 250 ? Math.sign(dx) * 218 : dx * 0.78;
  return { x: CC + nx, y };
}

export function compactFurniture(list: Furniture[]): Furniture[] {
  return list.map((f): Furniture => {
    if (f.kind === 'rrect') {
      if (f.tone === 'sofa') {
        if (f.w > f.h) return { ...f, x: CC - 262, w: 524 };
        const left = f.x < CX;
        return { ...f, x: left ? CC - 218 - f.w / 2 : CC + 218 - f.w / 2 };
      }
      if (f.tone === 'rug') return { ...f, x: CC - 160, w: 320 };
      const c = compactPoint(f.x + f.w / 2, f.y);
      return { ...f, x: c.x - f.w / 2 };
    }
    if (f.kind === 'brazier' || f.kind === 'coffee') {
      const c = compactPoint(f.x, f.y);
      return { ...f, x: c.x, y: c.y };
    }
    return f;
  });
}
