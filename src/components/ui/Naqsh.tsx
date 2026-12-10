import React, { useMemo } from 'react';
import { buildNaqsh } from '../../shared/naqsh';
import { toneFor } from '../../shared/design/country-tone';

/**
 * «نقشة المناسبة» as inline SVG. `progress` (0..1) weaves rows in from the bottom, thread by thread:
 * pass the share of finished steps and the cloth grows as the event is prepared.
 * Decorative: always aria-hidden; the page names the event in text.
 */
export function Naqsh({ seed, country, cols = 13, rows = 12, progress = 1, className, rounded = true }: {
  seed: string; country?: string | null; cols?: number; rows?: number; progress?: number; className?: string; rounded?: boolean;
}) {
  const spec = useMemo(() => buildNaqsh(seed, { cols, rows }), [seed, cols, rows]);
  const tone = toneFor(country);
  const cell = 10;
  const w = spec.cols * cell, h = spec.rows * cell;
  const woven = Math.max(0, Math.min(1, progress)) * spec.rows;
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"
      style={{ ['--naqsh-tone' as string]: tone.light, borderRadius: rounded ? 12 : 0 }} data-naqsh={spec.motif}>
      <rect width={w} height={h} fill="var(--surface-2)" />
      {spec.cells.map((row, r) => {
        const fromBottom = spec.rows - 1 - r;
        const o = Math.max(0, Math.min(1, woven - fromBottom));
        if (o <= 0) return null;
        return row.map((v, c) => v === 0 ? null : (
          <rect key={`${r}-${c}`} x={c * cell + 1} y={r * cell + 1} width={cell - 2} height={cell - 2} rx={1.5}
            fill={v === 1 ? 'var(--ink)' : v === 2 ? 'var(--naqsh-tone-live, var(--naqsh-tone))' : 'var(--gold)'}
            opacity={(v === 1 ? 0.82 : 1) * o} />
        ));
      })}
    </svg>
  );
}
