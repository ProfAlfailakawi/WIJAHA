import React, { useMemo } from 'react';
import { Stamp } from 'lucide-react';
import { naqshGrid } from '../shared/kit/naqsh-svg';
import { toneFor } from '../shared/design/country-tone';
import { useAuth } from '../lib/auth-client';
import '../design/kit.css';

/** CSS custom properties that carry a country's quiet accent in both themes (see kit.css). */
export const toneVars = (iso?: string | null): React.CSSProperties => {
  const t = toneFor(iso);
  return { ['--kit-tone-l' as string]: t.light, ['--kit-tone-d' as string]: t.dark };
};

/** «نقشة المناسبة» as a woven cloth: cover of a project card, band of the workspace, ribbon of the tent. */
export function KitCloth({ seed, iso, progress = 1, variant = 'cover', cols = 61, rows = 8, className = '' }: {
  seed: string; iso?: string | null; progress?: number; variant?: 'cover' | 'band' | 'ribbon'; cols?: number; rows?: number; className?: string;
}) {
  const n = cols % 2 ? cols : cols + 1;
  const paths = useMemo(() => {
    const grid = naqshGrid(seed, n, rows);
    const woven = Math.max(0, Math.min(1, progress)) * rows;
    const d: Record<number, string> = { 1: '', 2: '', 3: '' };
    const faint: string[] = [];
    grid.forEach((row, r) => {
      const o = Math.max(0, Math.min(1, woven - (rows - 1 - r)));
      if (o <= 0) return;
      // Whole-row ground thread so the cloth reads woven even between motifs.
      faint.push(`<rect x="0" y="${r * 10 + 4.4}" width="${n * 10}" height="1.2" class="kw-warp" opacity="${(0.55 * o).toFixed(2)}"/>`);
      row.forEach((v, c) => { if (v) d[v] += `M${c * 10} ${r * 10}h10v10h-10z`; });
    });
    return { d, faint: faint.join(''), rowsOpacity: woven };
  }, [seed, n, rows, progress]);
  const part = Math.max(0, Math.min(1, progress)) * rows;
  const frac = part % 1;
  return (
    <div className={`kit-cloth ${variant === 'cover' ? 'kit-cloth-cover' : variant === 'band' ? 'kit-cloth-band' : ''} ${className}`} style={toneVars(iso)}>
      <svg viewBox={`0 0 ${n * 10} ${rows * 10}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" data-naqsh="1" data-frac={frac.toFixed(2)}>
        <g dangerouslySetInnerHTML={{ __html: paths.faint }} />
        <path d={paths.d[1]} className="kw-a" />
        <path d={paths.d[2]} className="kw-b" />
        <path d={paths.d[3]} className="kw-g" />
      </svg>
    </div>
  );
}

export function KitRibbon({ iso, className = '' }: { iso?: string | null; className?: string }) {
  return <div className={`kit-ribbon ${className}`} style={toneVars(iso)} aria-hidden="true" />;
}

/** Quiet gold review seal: replaces raw «draft» wording while staying honest that experts have not approved yet. */
export function KitReviewSeal({ ar }: { ar: boolean }) {
  const { state } = useAuth();
  if (state.demoContentActive === false) return null;
  return (
    <span className="kit-seal" title={ar ? 'المحتوى لم يعتمده الخبراء بعد' : 'Not yet approved by the experts'}>
      <Stamp className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
      <span>{ar ? 'قيد مراجعة خبراء المراسم' : 'Under protocol experts’ review'}</span>
    </span>
  );
}
