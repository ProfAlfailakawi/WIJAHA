import React from 'react';
import { Layers } from 'lucide-react';
import '../../design/stage.css';

/**
 * Drawn stand-in for the 3D scenes when WebGL is unavailable. It is a calm line illustration in the app's
 * ivory/navy/gold, so the frame never shows a blank dark rectangle. Decorative: the page text carries the meaning.
 */
export function StageFallback({ kind, ar, note = true }: { kind: 'table' | 'podium' | 'figure'; ar: boolean; note?: boolean }) {
  return (
    <div className="wj-stage-art" data-testid="stage-art">
      {kind === 'table' ? <TableArt ar={ar} /> : kind === 'podium' ? <PodiumArt /> : <FigureArt />}
      {note && (
        <div className="wj-stage-note">
          <span><Layers className="w-4 h-4" aria-hidden="true" />{ar ? 'رسم توضيحي بدل العرض ثلاثي الأبعاد' : 'An illustration in place of the 3D view'}</span>
        </div>
      )}
    </div>
  );
}

const line = { fill: 'none', stroke: 'var(--gold)', strokeWidth: 1.6 } as const;

function TableArt({ ar }: { ar: boolean }) {
  const fork = (x: number, h: number) => (
    <g key={x} stroke="var(--ink-3)" strokeWidth="2.4" strokeLinecap="round" fill="none">
      <path d={`M${x} 330 V${330 - h}`} />
      {[-6, -2, 2, 6].map((d) => <path key={d} d={`M${x + d} ${330 - h} v-30`} strokeWidth="1.6" />)}
    </g>
  );
  return (
    <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="stf-cloth" cx="50%" cy="46%" r="60%">
          <stop offset="0" stopColor="var(--surface)" />
          <stop offset="1" stopColor="var(--surface-2)" />
        </radialGradient>
      </defs>
      <ellipse cx="400" cy="300" rx="330" ry="196" fill="url(#stf-cloth)" stroke="var(--gold)" strokeWidth="2.4" />
      <ellipse cx="400" cy="300" rx="312" ry="180" {...line} strokeDasharray="2 7" />
      <ellipse cx="400" cy="312" rx="132" ry="78" fill="none" stroke="var(--gold)" strokeWidth="3" />
      <ellipse cx="400" cy="312" rx="104" ry="60" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.6" />
      <ellipse cx="400" cy="312" rx="74" ry="42" {...line} />
      <rect x="372" y="298" width="56" height="26" rx="6" fill="var(--fx-navy-2)" opacity=".9" />
      <rect x="396" y="298" width="8" height="26" fill="var(--gold)" />
      {fork(290, 66)}{fork(268, 58)}
      <g stroke="var(--ink-3)" strokeWidth="2.4" strokeLinecap="round" fill="none">
        <path d="M510 330 V250" /><path d="M532 330 V268" />
        <ellipse cx="532" cy="262" rx="7" ry="12" fill="var(--surface)" />
      </g>
      <ellipse cx="206" cy="268" rx="46" ry="26" fill="var(--surface)" stroke="var(--gold-soft)" strokeWidth="1.6" />
      <circle cx="560" cy="200" r="16" fill="none" stroke="var(--ink-3)" strokeWidth="1.6" />
      <circle cx="560" cy="200" r="9" fill="var(--fx-red)" opacity=".55" />
      <circle cx="608" cy="222" r="14" fill="none" stroke="var(--ink-3)" strokeWidth="1.6" />
      <rect x="318" y="196" width="164" height="54" rx="6" fill="var(--surface)" stroke="var(--gold)" strokeWidth="2" />
      <rect x="326" y="203" width="148" height="40" rx="3" fill="none" stroke="var(--gold-soft)" strokeWidth="1" />
      <text x="400" y="232" textAnchor="middle" fontFamily="Amiri, 'IBM Plex Sans Arabic', serif" fontSize="25" fontWeight="700" fill="var(--ink)">{ar ? 'الضيف الكريم' : 'Honoured Guest'}</text>
      {[-1, 1].map((s) => (
        <g key={s}>
          <rect x={400 + s * 150 - 5} y="150" width="10" height="26" rx="2" fill="var(--surface)" stroke="var(--ink-3)" strokeWidth="1.4" />
          <path d={`M${400 + s * 150} 146 q-6 -10 0 -18 q6 8 0 18z`} fill="var(--gold)" />
        </g>
      ))}
    </svg>
  );
}

function PodiumArt() {
  const flag = (x: number, c1: string, c2: string, c3: string) => (
    <g key={x}>
      <line x1={x} y1="86" x2={x} y2="330" stroke="var(--gold)" strokeWidth="3" />
      <circle cx={x} cy="82" r="5" fill="var(--gold)" />
      <rect x={x + 3} y="96" width="62" height="12" fill={c1} /><rect x={x + 3} y="108" width="62" height="12" fill={c2} /><rect x={x + 3} y="120" width="62" height="12" fill={c3} />
    </g>
  );
  return (
    <svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect x="60" y="40" width="680" height="300" rx="8" fill="var(--surface-2)" stroke="var(--line)" />
      {Array.from({ length: 24 }, (_, i) => <line key={i} x1={80 + i * 28} y1="44" x2={80 + i * 28} y2="336" stroke="var(--line)" strokeWidth="1.4" />)}
      <rect x="330" y="62" width="140" height="44" rx="4" fill="var(--surface)" stroke="var(--gold)" strokeWidth="1.6" />
      <circle cx="400" cy="84" r="10" fill="none" stroke="var(--gold)" strokeWidth="1.6" />
      {[-1, 1].map((s) => [1, 2, 3].map((i) => flag(s < 0 ? 400 - i * 90 - 30 : 400 + i * 90 - 30, 'var(--fx-navy-2)', 'var(--fx-gold)', i % 2 ? 'var(--fx-green)' : 'var(--fx-navy)')))}
      <rect x="40" y="330" width="720" height="34" rx="4" fill="var(--fx-wood)" opacity=".85" />
      <rect x="40" y="326" width="720" height="5" fill="var(--gold)" />
      <rect x="350" y="236" width="100" height="94" rx="4" fill="var(--fx-wood)" />
      <rect x="342" y="228" width="116" height="12" rx="3" fill="var(--gold-soft)" stroke="var(--gold)" strokeWidth="1.4" />
      <circle cx="400" cy="288" r="14" fill="none" stroke="var(--gold)" strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={110 + i * 80} y="400" width="42" height="40" rx="8" fill="var(--surface)" stroke="var(--ink-3)" strokeWidth="1.4" />)}
      <rect x="360" y="372" width="80" height="120" fill="var(--fx-red)" opacity=".55" />
      <rect x="360" y="372" width="80" height="120" fill="none" stroke="var(--gold)" strokeWidth="1.4" />
    </svg>
  );
}

function FigureArt() {
  return (
    <svg viewBox="0 0 400 520" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <ellipse cx="200" cy="452" rx="138" ry="26" fill="var(--surface)" stroke="var(--gold)" strokeWidth="2.4" />
      <ellipse cx="200" cy="452" rx="118" ry="19" fill="none" stroke="var(--gold-soft)" strokeWidth="1.2" />
      <g fill="var(--surface-2)" stroke="var(--ink-3)" strokeWidth="2.2" strokeLinejoin="round">
        <circle cx="200" cy="104" r="26" />
        <rect x="190" y="128" width="20" height="16" rx="6" />
        <path d="M150 154 q50 -12 100 0 l6 118 q-56 14 -112 0z" />
        <path d="M150 156 l-26 90 q-4 14 8 16 l18 -6 l22 -86z" />
        <path d="M250 156 l26 90 q4 14 -8 16 l-18 -6 l-22 -86z" />
        <path d="M162 272 h76 l8 150 h-30 l-14 -100 l-14 100 h-30z" />
      </g>
      <g fill="var(--gold)"><circle cx="150" cy="156" r="6" /><circle cx="250" cy="156" r="6" /><circle cx="162" cy="274" r="6" /><circle cx="238" cy="274" r="6" /></g>
    </svg>
  );
}
