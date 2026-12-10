import React from 'react';
import { lightLevel, type TimeOfDay } from '../../shared/visuals/majlis-geometry.ts';
import '../../design/majlis.css';

/** «ضوء المقام»: a lantern glow above the head of the majlis, brightest on the host's right, falling off with rank. */

export function MajlisLightDefs({ p }: { p: string }) {
  // Pool colours come from majlis.css (--mj-core / --mj-glow) so the same lantern reads gold on ivory and candle-warm on navy.
  return (
    <defs>
      <radialGradient id={`${p}-lamp`} cx="0.5" cy="0" r="1">
        <stop offset="0" style={{ stopColor: 'var(--mj-core)', stopOpacity: 0.9 }} />
        <stop offset="0.38" style={{ stopColor: 'var(--mj-glow)', stopOpacity: 0.5 }} />
        <stop offset="1" style={{ stopColor: 'var(--mj-glow)', stopOpacity: 0 }} />
      </radialGradient>
      <radialGradient id={`${p}-halo`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" style={{ stopColor: 'var(--mj-core)', stopOpacity: 0.95 }} />
        <stop offset="0.45" style={{ stopColor: 'var(--mj-glow)', stopOpacity: 0.6 }} />
        <stop offset="1" style={{ stopColor: 'var(--mj-glow)', stopOpacity: 0 }} />
      </radialGradient>
    </defs>
  );
}

const TINT: Record<TimeOfDay, { lamp: number; halo: number }> = {
  morning: { lamp: 0.5, halo: 0.7 },
  asr: { lamp: 0.85, halo: 0.9 },
  night: { lamp: 1, halo: 1 },
};

export interface LightSeat { id: string; x: number; y: number; rank: number; lit: boolean }

export function MajlisLightLayer({
  p, seats, tod, room, lampX, lampY = 0,
}: {
  p: string;
  seats: LightSeat[];
  tod: TimeOfDay;
  room: { w: number; h: number };
  /** Centre of the lantern above the room; defaults to the host's right (rank 2) seat. */
  lampX?: number;
  lampY?: number;
}) {
  const t = TINT[tod];
  const count = seats.length;
  const chief = seats.find((s) => s.rank === 2) ?? seats[0];
  const lx = lampX ?? chief?.x ?? room.w / 2;
  return (
    <g pointerEvents="none" aria-hidden="true" clipPath={`url(#${p}-roomclip)`}>
      <clipPath id={`${p}-roomclip`}><rect x="10" y="10" width={room.w - 20} height={room.h - 20} rx="22" /></clipPath>
      {/* Inline var() styles, not classes: the PNG export has no stylesheet and inlines only these. */}
      <rect className="wj-mj-tint" x="10" y="10" width={room.w - 20} height={room.h - 20} rx="22" style={{ fill: `var(--mj-${tod})`, fillOpacity: `var(--mj-${tod}-o)` }} />
      <ellipse className="wj-mj-lamp" cx={lx} cy={lampY} rx={room.w * 0.62} ry={room.h * 0.56} fill={`url(#${p}-lamp)`} opacity={t.lamp} />
      {seats.map((s) => {
        const lv = lightLevel(s.rank, count);
        const r = 34 + 40 * lv;
        return (
          <circle key={s.id} className={`wj-mj-halo${s.lit ? ' is-lit' : ''}`} cx={s.x} cy={s.y} r={r} fill={`url(#${p}-halo)`} opacity={(s.lit ? 0.18 + 0.62 * lv : 0.05) * t.halo} />
        );
      })}
    </g>
  );
}
