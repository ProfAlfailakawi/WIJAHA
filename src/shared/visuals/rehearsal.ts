/** «البروفة»: pure geometry and timing for the scrubbable rehearsal of an event, seen from above (t runs 0..1). */
import { normalizeArabic } from '../arabic.ts';

export interface Pt { x: number; y: number }

export const PHASES = [
  { id: 'cars', from: 0, to: 0.2, ar: 'وصول السيارات', en: 'Cars arrive' },
  { id: 'host', from: 0.2, to: 0.4, ar: 'المضيف إلى الباب', en: 'Host walks to the door' },
  { id: 'enter', from: 0.4, to: 0.64, ar: 'دخول الضيوف بحسب الرتبة', en: 'Guests enter by rank' },
  { id: 'table', from: 0.64, to: 0.84, ar: 'الانتقال إلى المائدة', en: 'Move to the table' },
  { id: 'farewell', from: 0.84, to: 1, ar: 'التوديع', en: 'Farewell' },
] as const;

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
/** Progress of t inside [a, b], eased. */
export function seg(t: number, a: number, b: number): number {
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}

export function phaseAt(t: number) {
  const x = clamp01(t);
  return PHASES.find((p) => x < p.to) ?? PHASES[PHASES.length - 1];
}

/** Point at fraction u (0..1) of the polyline's length. */
export function along(points: Pt[], u: number): Pt {
  if (points.length === 1) return points[0];
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const l = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lens.push(l);
    total += l;
  }
  let d = clamp01(u) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] === 0 ? 0 : Math.min(1, d / lens[i]);
      return { x: points[i].x + (points[i + 1].x - points[i].x) * f, y: points[i].y + (points[i + 1].y - points[i].y) * f };
    }
    d -= lens[i];
  }
  return points[points.length - 1];
}

/* ------------------------------------------------------------------ the scene */
export const DOOR: Pt = { x: 130, y: 262 };
const TABLE: Pt = { x: 480, y: 150 };
export const CAR_X = [100, 200, 300, 400];
export const CAR_Y = 352;
/** Rank 1 is the most senior. Guests enter junior first, so index k has rank 4 - k. */
export const GUEST_RANK = [4, 3, 2, 1];
const SEAT_ANGLE: Record<number, number> = { 1: 220, 2: 320, 3: 150, 4: 30 };
const HOST_ANGLE = 270;
export const seatPoint = (deg: number): Pt => ({ x: TABLE.x + 84 * Math.cos((deg * Math.PI) / 180), y: TABLE.y + 84 * Math.sin((deg * Math.PI) / 180) });
export const TABLE_CENTER = TABLE;
export const SEATS = [HOST_ANGLE, ...Object.values(SEAT_ANGLE)].map(seatPoint);

export interface Figure { x: number; y: number; visible: boolean }
export interface Scene { cars: number[]; host: Figure; guests: Figure[]; meet: number }

export function sceneAt(t: number): Scene {
  const cars = CAR_X.map((cx, k) => 780 + (cx - 780) * seg(t, k * 0.035, k * 0.035 + 0.095));
  const hostSeat = seatPoint(HOST_ANGLE);
  const hostStart: Pt = { x: hostSeat.x, y: hostSeat.y - 10 };
  const hostWalk: Pt[] = [hostStart, { x: 250, y: 118 }, { x: 150, y: 232 }, { x: 118, y: 256 }];
  const hostToTable: Pt[] = [{ x: 118, y: 256 }, { x: 300, y: 150 }, hostStart];
  const hostBack: Pt[] = [hostStart, { x: 250, y: 118 }, { x: 150, y: 232 }, { x: 118, y: 256 }];
  let host: Pt;
  if (t < 0.64) host = along(hostWalk, seg(t, 0.2, 0.4));
  else if (t < 0.84) host = along(hostToTable, seg(t, 0.64, 0.78));
  else host = along(hostBack, seg(t, 0.84, 0.94));

  const guests: Figure[] = GUEST_RANK.map((rank, k) => {
    const carPt: Pt = { x: CAR_X[k], y: 332 };
    const wait: Pt = { x: 182 + k * 34, y: 226 };
    const seat = seatPoint(SEAT_ANGLE[rank]);
    const exitCar: Pt[] = [{ x: DOOR.x, y: 322 }, { x: CAR_X[k], y: 332 }];
    const enterStart = 0.4 + k * 0.04;
    if (t < enterStart) return { ...carPt, visible: false };
    if (t < 0.64) return { ...along([carPt, { x: DOOR.x, y: 322 }, { x: DOOR.x, y: 268 }, wait], seg(t, enterStart, enterStart + 0.1)), visible: true };
    if (t < 0.84) {
      const s0 = rank === 1 ? 0.64 : 0.66 + k * 0.02;
      return { ...along([wait, { x: 250, y: 200 }, seat], seg(t, s0, s0 + 0.12)), visible: true };
    }
    if (rank === 1) return { ...along([seat, { x: 250, y: 200 }, { x: 152, y: 256 }], seg(t, 0.84, 0.94)), visible: true };
    const s1 = 0.86 + k * 0.03;
    return { ...along([seat, { x: 250, y: 200 }, { x: DOOR.x, y: 268 }, ...exitCar], seg(t, s1, s1 + 0.12)), visible: true };
  });
  return { cars, host: { ...host, visible: true }, guests, meet: t >= 0.4 && t < 0.64 ? 1 : 0 };
}

/* ------------------------------------------------------------------ programme data */
export interface RehearsalStep { at: number; mins: number; title: string; sensitive: boolean }

const SENSITIVE = /الضيف الرئيسي|الاصطفاف|الاصطحاب|التوديع|الجلوس|النشيد|principal|line-?up|escort|farewell|anthem|seat/u;
export const isSensitive = (text: string) => SENSITIVE.test(normalizeArabic(text)) || SENSITIVE.test(text);

export function minuteRange(steps: Array<{ at: number; mins: number }>): [number, number] {
  if (!steps.length) return [0, 1];
  return [Math.min(...steps.map((s) => s.at)), Math.max(...steps.map((s) => s.at + s.mins))];
}

/** Index of the programme step running at slider position t. */
export function stepIndexAt(steps: Array<{ at: number; mins: number }>, t: number): number {
  if (!steps.length) return -1;
  const [a, b] = minuteRange(steps);
  const m = a + clamp01(t) * (b - a);
  let idx = 0;
  steps.forEach((s, i) => { if (s.at <= m + 1e-9) idx = i; });
  return idx;
}

/** Slider positions (0..1) of the sensitive protocol moments. */
export function sensitiveTicks(steps: RehearsalStep[]): number[] {
  const [a, b] = minuteRange(steps);
  return steps.filter((s) => s.sensitive).map((s) => (s.at - a) / Math.max(1, b - a));
}
