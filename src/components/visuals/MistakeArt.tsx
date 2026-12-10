import React, { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import '../../design/event.css';

/** «الخطأ الأنيق»: small line-art plates (navy outline, ivory fill, one gold dot) that morph from wrong to right. */
export type MistakeKind = 'coffee-hand' | 'seat-side' | 'stand-elder' | 'flag-height' | 'sole' | 'door-first' | 'photo-ask';

export const MISTAKES: Array<{ kind: MistakeKind; wrongAr: string; rightAr: string; wrongEn: string; rightEn: string }> = [
  { kind: 'coffee-hand', wrongAr: 'القهوة باليد اليسرى', rightAr: 'القهوة باليد اليمنى', wrongEn: 'Coffee with the left hand', rightEn: 'Coffee with the right hand' },
  { kind: 'seat-side', wrongAr: 'ضيف الشرف عن يسار المضيف', rightAr: 'ضيف الشرف عن يمين المضيف', wrongEn: 'Guest of honour on the host’s left', rightEn: 'Guest of honour on the host’s right' },
  { kind: 'stand-elder', wrongAr: 'تبقى جالساً للكبير', rightAr: 'تقف وتصافح', wrongEn: 'Staying seated for an elder', rightEn: 'Standing to greet' },
  { kind: 'flag-height', wrongAr: 'العلم الوطني أدنى', rightAr: 'الأعلام بارتفاع واحد', wrongEn: 'National flag lower', rightEn: 'Flags at one height' },
  { kind: 'sole', wrongAr: 'باطن القدم نحو الضيف', rightAr: 'القدمان مضمومتان', wrongEn: 'Sole pointing at the guest', rightEn: 'Feet tucked in' },
  { kind: 'door-first', wrongAr: 'الأصغر يدخل أولاً', rightAr: 'الأكبر يتقدّم', wrongEn: 'The junior goes first', rightEn: 'The senior leads' },
  { kind: 'photo-ask', wrongAr: 'تصوير دون استئذان', rightAr: 'تستأذن ثم تصوّر', wrongEn: 'Photographing unasked', rightEn: 'Ask, then photograph' },
];

const S = { stroke: 'var(--fx-navy)', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const F = { ...S, fill: 'var(--fx-ivory)' } as const;
const N = { ...S, fill: 'none' } as const;
const GOLD = 'var(--fx-gold)';

/** A person drawn from the front: head, shoulders. `h` lifts the shoulders (standing taller). */
function Person({ x, y, gold, sit }: { x: number; y: number; gold?: boolean; sit?: boolean }) {
  return (
    <g>
      <circle cx={x} cy={y} r="8" {...F} />
      <path d={sit ? `M${x - 13} ${y + 30}v-12q0 -9 13 -9t13 9v12z` : `M${x - 13} ${y + 40}v-22q0 -9 13 -9t13 9v22z`} {...F} />
      {gold && <circle cx={x} cy={y + 20} r="3.2" fill={GOLD} />}
    </g>
  );
}

const mover = (x: number, y = 0) => ({ className: 'mk-mover', style: { transform: `translate(${x}px, ${y}px)` } as React.CSSProperties });

function Plate({ kind, right }: { kind: MistakeKind; right: boolean }) {
  switch (kind) {
    case 'coffee-hand':
      return (
        <>
          <Person x={100} y={34} />
          <g className="mk-wrong">
            <path d="M113 56l34 20" {...N} />
            <path d="M139 78h16l-2 14h-12z" {...F} /><path d="M155 81q7 0 7 5t-7 5" {...N} />
          </g>
          <g className="mk-right">
            <path d="M87 56l-34 20" {...N} />
            <path d="M45 78h16l-2 14h-12z" {...F} /><path d="M45 81q-7 0 -7 5t7 5" {...N} />
            <circle cx="53" cy="74" r="3.2" fill={GOLD} />
          </g>
          <path d="M20 104h160" {...N} opacity="0.5" />
        </>
      );
    case 'seat-side':
      return (
        <>
          <rect x="62" y="56" width="76" height="30" rx="10" {...F} />
          <Person x={100} y={14} gold={false} />
          <circle cx="100" cy="20" r="2.6" fill={GOLD} />
          <circle cx="40" cy="78" r="13" fill="none" stroke="var(--fx-slate)" strokeWidth="1.2" strokeDasharray="3 4" />
          <circle cx="160" cy="78" r="13" fill="none" stroke="var(--fx-slate)" strokeWidth="1.2" strokeDasharray="3 4" />
          <g {...mover(right ? 0 : 120)}>
            <circle cx="40" cy="78" r="11" fill={GOLD} stroke="var(--fx-navy)" strokeWidth="1.5" />
          </g>
          <g {...mover(right ? 0 : -120)}>
            <circle cx="160" cy="78" r="11" {...F} />
          </g>
        </>
      );
    case 'stand-elder':
      return (
        <>
          <Person x={160} y={32} gold />
          <g className="mk-wrong">
            <Person x={52} y={56} sit />
            <path d="M30 100h46" {...N} /><path d="M34 90v10M72 90v10" {...N} />
          </g>
          <g className="mk-right">
            <Person x={62} y={30} />
            <path d="M75 62l52 4" {...N} />
          </g>
          <path d="M16 104h168" {...N} opacity="0.5" />
        </>
      );
    case 'flag-height':
      return (
        <>
          <path d="M70 18v88M130 18v88M30 106h140" {...N} />
          <g {...mover(0, right ? 0 : 28)}>
            <path d="M70 22h34v22H70z" fill={GOLD} stroke="var(--fx-navy)" strokeWidth="1.5" />
          </g>
          <path d="M130 22h34v22h-34z" {...F} />
        </>
      );
    case 'sole':
      return (
        <>
          <Person x={32} y={28} gold={false} />
          <path d="M46 70l62 4" {...N} className="mk-wrong" />
          <g className="mk-wrong"><rect x="108" y="58" width="12" height="32" rx="6" {...F} /></g>
          <g className="mk-right"><path d="M44 70l14 24h26" {...N} /><rect x="76" y="90" width="34" height="12" rx="6" {...F} /></g>
          <Person x={166} y={28} gold />
          <path d="M16 106h168" {...N} opacity="0.5" />
        </>
      );
    case 'door-first':
      return (
        <>
          <path d="M20 54h60M120 54h60" {...N} />
          <path d="M80 54a20 20 0 0 1 20 -20" {...N} strokeDasharray="3 4" />
          <g {...mover(0, right ? 0 : 44)}>
            <circle cx="100" cy="76" r="11" fill={GOLD} stroke="var(--fx-navy)" strokeWidth="1.5" />
          </g>
          <g {...mover(0, right ? 0 : -44)}>
            <circle cx="100" cy="112" r="10" {...F} />
          </g>
        </>
      );
    case 'photo-ask':
      return (
        <>
          <Person x={52} y={34} />
          <Person x={150} y={34} gold />
          <g className="mk-wrong">
            <path d="M65 58l22-8" {...N} /><rect x="84" y="42" width="22" height="16" rx="3" {...F} /><circle cx="95" cy="50" r="4" {...N} />
            <path d="M110 50h22" stroke={GOLD} strokeWidth="1.5" strokeDasharray="2 4" strokeLinecap="round" />
          </g>
          <g className="mk-right">
            <path d="M65 62l18 20" {...N} /><rect x="72" y="82" width="22" height="16" rx="3" {...F} />
            <path d="M92 22h46q8 0 8 7t-8 7h-8l-6 7-2 -7h-30q-8 0 -8 -7t8 -7z" {...F} transform="translate(-10 -8) scale(0.85)" />
            <circle cx="100" cy="23" r="3" fill={GOLD} />
          </g>
          <path d="M16 106h168" {...N} opacity="0.5" />
        </>
      );
  }
}

/** state 'auto' loops wrong, right, wrong...; a tap pins whichever is shown and flips it. */
export function MistakeArt({ kind, locale, label, mode = 'auto', className }: { kind: MistakeKind; locale: string; label?: string; mode?: 'auto' | 'wrong' | 'right'; className?: string }) {
  const reduced = useReducedMotion();
  const ar = locale === 'ar';
  const [right, setRight] = useState(mode !== 'wrong');
  const [pinned, setPinned] = useState(mode !== 'auto');

  useEffect(() => {
    if (pinned || reduced) return;
    const id = window.setInterval(() => setRight((v) => !v), 2800);
    return () => window.clearInterval(id);
  }, [pinned, reduced]);

  const meta = MISTAKES.find((m) => m.kind === kind)!;
  const text = right ? (ar ? meta.rightAr : meta.rightEn) : ar ? meta.wrongAr : meta.wrongEn;
  return (
    <button
      type="button"
      className={`wj-mistake ${className ?? ''}`}
      data-state={right ? 'right' : 'wrong'}
      onClick={() => { setPinned(true); setRight((v) => !v); }}
      aria-label={`${label ?? ''} ${text}`.trim()}
      data-testid={`mistake-${kind}`}
    >
      <svg viewBox="0 -6 200 131" aria-hidden="true">
        <Plate kind={kind} right={right} />
      </svg>
      <span className="wj-mistake-tag">{right ? (ar ? 'الصواب' : 'Right') : ar ? 'الخطأ' : 'Wrong'}</span>
    </button>
  );
}
