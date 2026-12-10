import React from 'react';
import '../../design/stage.css';

/**
 * Drawn empty states for the tool pages: a line illustration in ivory and gold instead of a grey icon in a dashed box.
 * Decorative (aria-hidden); the page's own text says what to do.
 */
export function StageEmpty({ kind, className = '' }: { kind: 'photo' | 'book' | 'certificate'; className?: string }) {
  const g = { fill: 'none', stroke: 'var(--gold)', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const ink = { fill: 'none', stroke: 'var(--ink-3)', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <div className={`wj-empty-art ${className}`} aria-hidden="true">
      <svg viewBox="0 0 320 180" focusable="false">
        <ellipse cx="160" cy="164" rx="108" ry="8" fill="var(--surface-2)" />
        {kind === 'photo' && (
          <g>
            <rect x="92" y="28" width="136" height="104" rx="8" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.6" />
            <rect x="102" y="38" width="116" height="74" rx="3" fill="var(--surface-2)" />
            <path d="M102 104 l34 -34 l24 24 l18 -16 l40 40" {...ink} />
            <circle cx="190" cy="58" r="8" {...g} />
            {[[100, 36, 1, 1], [220, 36, -1, 1], [100, 114, 1, -1], [220, 114, -1, -1]].map(([x, y, sx, sy], i) => (
              <path key={i} d={`M${x} ${y + sy * 14} V${y} H${x + sx * 14}`} {...g} strokeWidth={2.2} />
            ))}
            <path d="M160 120 v8" {...ink} />
          </g>
        )}
        {kind === 'book' && (
          <g>
            <path d="M160 40 C136 30 106 30 84 38 V134 C106 126 136 126 160 136 C184 126 214 126 236 134 V38 C214 30 184 30 160 40 Z" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.6" />
            <path d="M160 40 V136" {...g} />
            {[54, 68, 82, 96].map((y) => <path key={y} d={`M100 ${y} h46`} {...ink} opacity=".6" />)}
            {[54, 68, 82].map((y) => <path key={y} d={`M174 ${y} h46`} {...ink} opacity=".6" />)}
            <path d="M206 30 V70 l8 -7 l8 7 V34" fill="var(--gold)" stroke="var(--gold)" strokeWidth="1" opacity=".9" />
          </g>
        )}
        {kind === 'certificate' && (
          <g>
            <rect x="70" y="26" width="180" height="116" rx="6" fill="var(--surface)" stroke="var(--gold)" strokeWidth="1.8" />
            <rect x="78" y="34" width="164" height="100" rx="3" fill="none" stroke="var(--gold-soft)" strokeWidth="1.2" />
            <path d="M110 62 h100" {...ink} /><path d="M126 78 h68" {...ink} opacity=".6" /><path d="M120 94 h80" {...ink} opacity=".6" />
            <circle cx="160" cy="118" r="14" {...g} fill="var(--gold-tint)" />
            <path d="M154 118 l5 5 l9 -10" {...g} strokeWidth={2} />
          </g>
        )}
      </svg>
    </div>
  );
}
