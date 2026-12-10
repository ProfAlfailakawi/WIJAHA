import React, { useMemo } from 'react';
import { pathFractions, smoothPath } from '../../shared/visuals/majlis-geometry.ts';
import '../../design/majlis.css';

/**
 * «خيط الفنجان»: one golden thread travelling seat to seat in the traditional coffee-service order, a small dallah
 * gliding along it and a tiny order number appearing under each seat as it is reached. Reduced motion (or a static
 * export) shows the finished thread.
 */

export interface ThreadStop { x: number; y: number; order: number }

/** Small dallah, drawn in a 32 x 32 box with its base at the bottom centre. */
function Dallah({ size }: { size: number }) {
  const s = size / 32;
  return (
    <g transform={`translate(${-16 * s} ${-31 * s}) scale(${s})`} aria-hidden="true">
      <path d="M24 17Q30 14 31 6" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="3" strokeLinecap="round" />
      <path d="M8 17Q1 18 3 26" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M7 30Q4 19 11 13L12.5 9.5Q16 7 19.5 9.5L21 13Q28 19 25 30Z" fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M10 22Q16 25 22 22" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="16" cy="6" r="2.2" fill="var(--fx-gold-deep)" />
    </g>
  );
}

export function MajlisThread({
  stops, playKey, animated, unit, perSeat = 0.85,
}: {
  stops: ThreadStop[];
  /** Changes on every (re)start so the animation replays. */
  playKey: number;
  animated: boolean;
  /** SVG units per CSS pixel, so numbers and the dallah keep a phone-readable size. */
  unit: number;
  perSeat?: number;
}) {
  const geo = useMemo(() => {
    const d = smoothPath(stops);
    const frac = pathFractions(stops);
    return { d, frac };
  }, [stops]);
  if (stops.length < 2) return null;
  const dur = Math.max(2.4, stops.length * perSeat);
  const fs = Math.max(11, 13.5 * unit);
  const br = fs * 0.78;
  const last = stops[stops.length - 1];
  return (
    <g key={playKey} style={{ ['--mj-dur' as string]: `${dur}s` }} data-testid="majlis-thread">
      <path className="wj-mj-thread-under" d={geo.d} pointerEvents="none" />
      <path className={`wj-mj-thread${animated ? ' wj-mj-thread--draw' : ''}`} d={geo.d} pathLength={1} pointerEvents="none" />
      {stops.map((s, i) => (
        <g key={s.order} pointerEvents="none" style={{ ['--mj-delay' as string]: `${(geo.frac[i] * dur).toFixed(2)}s` }} className={`wj-mj-badge${animated ? ' wj-mj-badge--pop' : ''}`}>
          <circle cx={s.x + 20} cy={s.y + 20} r={br} fill="var(--fx-navy)" stroke="var(--fx-gold)" strokeWidth="1.6" />
          <text x={s.x + 20} y={s.y + 20 + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight="700" fill="var(--fx-cream)" style={{ fontVariantNumeric: 'tabular-nums' }}>{i + 1}</text>
        </g>
      ))}
      {animated ? (
        <g pointerEvents="none">
          <Dallah size={Math.max(24, 30 * unit)} />
          <animateMotion dur={`${dur}s`} path={geo.d} rotate="0" fill="freeze" />
        </g>
      ) : (
        <g transform={`translate(${last.x} ${last.y})`} pointerEvents="none"><Dallah size={Math.max(24, 30 * unit)} /></g>
      )}
    </g>
  );
}
