import React from 'react';
import type { ResultBlock, SeatNode, WijahaResult } from '../../shared/types';

/*
 * Result dashboard tiles (phase 2). Every tile is: a small drawing, a number, a two-word title.
 * The drawings share one pen: a 1.5 navy line (ink), an ivory fill (surface) and one gold dot
 * for the element that matters most.
 */

const PEN = { stroke: 'var(--ink)', strokeWidth: 1.5, fill: 'var(--surface)' } as const;
const DOT = 'var(--gold)';

export function SeatingArt({ seats }: { seats: SeatNode[] }) {
  const top = [...seats].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))[0];
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      <rect x="4" y="4" width="112" height="64" rx="8" fill="none" stroke="var(--line)" strokeWidth="1.5" />
      {seats.slice(0, 40).map((s) => (
        <circle key={s.id} cx={4 + (s.x / 100) * 112} cy={4 + (s.y / 100) * 64} r={s.id === top?.id ? 4.5 : 3.5}
          {...PEN} fill={s.id === top?.id ? DOT : PEN.fill} stroke={s.id === top?.id ? DOT : PEN.stroke} />
      ))}
    </svg>
  );
}

export function GaugeArt({ done, total }: { done: number; total: number }) {
  const pct = total ? done / total : 0;
  const R = 26, C = 2 * Math.PI * R;
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      <circle cx="60" cy="36" r={R} fill="none" stroke="var(--line)" strokeWidth="5" />
      <circle cx="60" cy="36" r={R} fill="none" stroke="var(--success)" strokeWidth="5" strokeLinecap="round"
        strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 60 36)" />
      <circle cx="60" cy={36 - R} r="4" fill={DOT} />
    </svg>
  );
}

export function TimelineArt({ n }: { n: number }) {
  const k = Math.max(2, Math.min(n, 6));
  const xs = Array.from({ length: k }, (_, i) => 12 + (i * 96) / (k - 1));
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      <path d="M12 36H108" stroke="var(--ink)" strokeWidth="1.5" />
      {xs.map((x, i) => <circle key={i} cx={x} cy="36" r="5" {...PEN} fill={i === 0 ? DOT : PEN.fill} stroke={i === 0 ? DOT : PEN.stroke} />)}
    </svg>
  );
}

export function ChecklistArt({ groups }: { groups: number }) {
  const rows = Math.max(1, Math.min(groups, 4));
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => {
        const y = 36 - ((rows - 1) * 14) / 2 + i * 14;
        return (
          <g key={i}>
            <rect x="24" y={y - 5} width="10" height="10" rx="2" {...PEN} />
            <path d={`M42 ${y}H${96 - i * 8}`} stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="round" />
            {i === 0 && <circle cx="29" cy={y} r="2.5" fill={DOT} />}
          </g>
        );
      })}
    </svg>
  );
}

export function InviteArt() {
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      <rect x="30" y="12" width="60" height="44" rx="4" {...PEN} />
      <path d="M30 16l30 22 30-22" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
      <circle cx="60" cy="40" r="6" fill={DOT} />
    </svg>
  );
}

export function PointsArt({ n }: { n: number }) {
  const rows = Math.max(1, Math.min(n, 4));
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => {
        const y = 36 - ((rows - 1) * 14) / 2 + i * 14;
        return (
          <g key={i}>
            <circle cx="28" cy={y} r="3.5" fill={i === 0 ? DOT : 'var(--ink)'} />
            <path d={`M38 ${y}H${98 - (i % 2) * 14}`} stroke="var(--ink)" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      })}
    </svg>
  );
}

export function SealArt() {
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      <circle cx="60" cy="32" r="18" {...PEN} strokeDasharray="3 3" />
      <circle cx="60" cy="32" r="10" fill={DOT} />
      <path d="M52 48l-6 16 14-7 14 7-6-16" fill="none" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

export function SummaryArt({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 120 72" aria-hidden="true">
      {Array.from({ length: Math.max(1, Math.min(n, 3)) }, (_, i) => (
        <g key={i}>
          <circle cx={30 + i * 30} cy="36" r="11" {...PEN} fill={i === 0 ? DOT : PEN.fill} stroke={i === 0 ? DOT : PEN.stroke} />
        </g>
      ))}
    </svg>
  );
}

/** The two-word title of a block tile. */
export function blockTileLabel(block: ResultBlock, ar: boolean): string {
  const L = (a: string, e: string) => (ar ? a : e);
  switch (block.type) {
    case 'answer': return L('الإرشادات', 'Guidance');
    case 'checklist': return L('قائمة التجهيز', 'Checklist');
    case 'timeline': return L('البرنامج الزمني', 'Timeline');
    case 'draft': {
      const k = { invitation: L('صياغة الدعوة', 'Invitation'), letter: L('صياغة الخطاب', 'Letter'), speech: L('صياغة الكلمة', 'Speech'), message: L('صياغة الرسالة', 'Message') };
      return k[block.kind];
    }
    case 'seating': return L('مخطط الجلوس', 'Seating');
    case 'expert_review': return L('مراجعة خبير', 'Expert review');
  }
}

/** The number on a block tile, with a screen-reader phrase for it. */
export function blockTileValue(block: ResultBlock, ar: boolean): { value: string; sr: string } {
  switch (block.type) {
    case 'answer': return { value: String(block.points.length), sr: ar ? 'نقاط' : 'points' };
    case 'checklist': {
      const n = block.groups.reduce((s, g) => s + g.items.length, 0);
      return { value: String(n), sr: ar ? 'بنود' : 'items' };
    }
    case 'timeline': {
      const n = block.days.reduce((s, d) => s + d.items.length, 0);
      return { value: String(n), sr: ar ? 'محطات' : 'stops' };
    }
    case 'draft': return { value: block.language.toUpperCase().slice(0, 2), sr: ar ? 'اللغة' : 'language' };
    case 'seating': return { value: String(block.seats.length), sr: ar ? 'مقاعد' : 'seats' };
    case 'expert_review': return { value: '1', sr: ar ? 'توصية' : 'recommendation' };
  }
}

export function blockTileArt(block: ResultBlock): React.ReactNode {
  switch (block.type) {
    case 'answer': return <PointsArt n={block.points.length} />;
    case 'checklist': return <ChecklistArt groups={block.groups.length} />;
    case 'timeline': return <TimelineArt n={block.days.reduce((s, d) => s + d.items.length, 0)} />;
    case 'draft': return <InviteArt />;
    case 'seating': return <SeatingArt seats={block.seats} />;
    case 'expert_review': return <SealArt />;
  }
}

export function checklistTotals(result: Pick<WijahaResult, 'blocks'>): number {
  return result.blocks.reduce((s, b) => s + (b.type === 'checklist' ? b.groups.reduce((t, g) => t + g.items.length, 0) : 0), 0);
}

/** One summary line of at most `max` words. */
export function clampWords(text: string, max = 20): string {
  const words = text.trim().split(/\s+/);
  return words.length <= max ? text.trim() : `${words.slice(0, max).join(' ')}…`;
}

export function Tile({ art, value, sr, label, onOpen, busy = false, selected = false }: {
  art: React.ReactNode; value: string; sr?: string; label: string; onOpen?: () => void; busy?: boolean; selected?: boolean;
}) {
  if (busy) {
    return (
      <div className="wj-tile wj-tile-busy" aria-hidden="true">
        <span className="wj-tile-art wj-skel" />
        <span className="wj-skel h-6 w-10" />
        <span className="wj-skel h-4 w-20" />
      </div>
    );
  }
  return (
    <button type="button" className="wj-tile" onClick={onOpen} aria-haspopup="dialog" aria-current={selected || undefined}>
      <span className="wj-tile-art">{art}</span>
      <span className="wj-tile-value tabular-nums">{value}{sr && <span className="sr-only"> {sr}</span>}</span>
      <span className="wj-tile-label">{label}</span>
    </button>
  );
}
