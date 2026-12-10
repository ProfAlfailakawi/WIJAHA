import React from 'react';
import '../../design/polish.css';

/**
 * Small drawn pieces shared by the practice, experts and account pages:
 * scenario scenes, level stars, monogram and rank seals, ledger sections, drawn empty and loading states.
 * Colours come from theme tokens and --fx-* only. All art is decorative (aria-hidden).
 */

export type SceneKind = 'table' | 'door' | 'mic' | 'gift' | 'flags' | 'dallah';
const SCENE_ORDER: SceneKind[] = ['door', 'table', 'mic', 'gift', 'flags', 'dallah'];

/** Pick a scene from the scenario's words; fall back to its position so neighbours never repeat. */
export function sceneFor(title: string, index: number): SceneKind {
  const s = title.toLowerCase();
  if (/مجلس|majlis|قهوة|coffee/.test(s)) return 'dallah';
  if (/هدية|gift/.test(s)) return 'gift';
  if (/وفد|delegation|أعلام|flags/.test(s)) return 'flags';
  if (/مبكر|early|كلمة|speech|مؤتمر|ميكروفون|mic/.test(s)) return 'mic';
  if (/مأدبة|عشاء|مائدة|إفطار|dinner|table|iftar|banquet/.test(s)) return 'table';
  if (/استقبال|reception|وصول|arriv/.test(s)) return 'door';
  return SCENE_ORDER[index % SCENE_ORDER.length];
}

const line = { fill: 'none', stroke: 'var(--gold)', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Person({ x, tone }: { x: number; tone: 'navy' | 'gold' }) {
  const body = tone === 'navy' ? 'var(--fx-navy-2)' : 'var(--fx-gold-deep)';
  return (
    <g>
      <path d={`M${x - 11} 80 C${x - 11} 58 ${x - 7} 52 ${x} 52 C${x + 7} 52 ${x + 11} 58 ${x + 11} 80 Z`} fill={body} />
      <circle cx={x} cy="44" r="7" fill="var(--fx-cream)" stroke="var(--fx-wood)" strokeWidth="1" />
      <path d={`M${x - 7} 42 C${x - 5} 34 ${x + 5} 34 ${x + 7} 42`} fill={tone === 'navy' ? 'var(--fx-ivory)' : 'var(--fx-ivory)'} opacity=".9" />
    </g>
  );
}

function SceneBody({ kind }: { kind: SceneKind }) {
  switch (kind) {
    case 'table':
      return (
        <g>
          <rect x="22" y="40" width="9" height="30" rx="3" fill="var(--fx-navy-2)" />
          <rect x="129" y="40" width="9" height="30" rx="3" fill="var(--fx-navy-2)" />
          <path d="M34 58 H126 L120 80 H40 Z" fill="var(--fx-ivory)" stroke="var(--gold)" strokeWidth="1.2" />
          <path d="M34 58 H126" stroke="var(--fx-gold-deep)" strokeWidth="2.2" />
          <ellipse cx="80" cy="58" rx="48" ry="9" fill="var(--fx-ivory)" stroke="var(--gold)" strokeWidth="1.4" />
          {[48, 80, 112].map((x) => (
            <g key={x}>
              <ellipse cx={x} cy="58" rx="9" ry="3.2" fill="var(--fx-sand)" stroke="var(--gold)" strokeWidth=".9" />
              <ellipse cx={x} cy="57.4" rx="4.6" ry="1.6" fill="var(--fx-ivory)" />
            </g>
          ))}
          <rect x="77" y="38" width="6" height="18" rx="2" fill="var(--fx-cream)" stroke="var(--fx-wood)" strokeWidth=".8" />
          <path d="M80 28 C76 33 77 36 80 38 C83 36 84 33 80 28 Z" fill="var(--fx-gold)" />
          <path d="M58 80 V88 M102 80 V88" stroke="var(--fx-wood)" strokeWidth="1.6" />
        </g>
      );
    case 'door':
      return (
        <g>
          <path d="M52 80 V34 C52 14 108 14 108 34 V80 Z" fill="var(--fx-wood)" stroke="var(--gold)" strokeWidth="1.8" />
          <path d="M60 80 V35 C60 22 100 22 100 35 V80 Z" fill="var(--fx-navy-2)" opacity=".92" />
          <path d="M80 24 V80" stroke="var(--gold)" strokeWidth="1" opacity=".8" />
          <circle cx="75" cy="56" r="1.8" fill="var(--fx-gold)" /><circle cx="85" cy="56" r="1.8" fill="var(--fx-gold)" />
          <path d="M64 46 L70 40 L76 46 L70 52 Z M84 46 L90 40 L96 46 L90 52 Z" {...line} strokeWidth="1" />
          <rect x="30" y="80" width="100" height="7" rx="2" fill="var(--fx-red)" />
          <path d="M34 83.5 H126" stroke="var(--fx-gold)" strokeWidth=".9" strokeDasharray="2 4" />
          <Person x={58} tone="navy" />
          <Person x={102} tone="gold" />
          <circle cx="80" cy="64" r="3.4" fill="var(--fx-cream)" stroke="var(--gold)" strokeWidth="1.2" />
          <path d="M69 62 Q80 66 91 62" {...line} strokeWidth="2.6" stroke="var(--fx-cream)" />
        </g>
      );
    case 'mic':
      return (
        <g>
          <circle cx="116" cy="34" r="14" fill="var(--fx-ivory)" stroke="var(--gold)" strokeWidth="1.6" />
          <path d="M116 34 V25 M116 34 L122 38" stroke="var(--fx-navy)" strokeWidth="1.8" strokeLinecap="round" />
          {[0, 90, 180, 270].map((a) => <circle key={a} cx={116 + 11 * Math.cos((a * Math.PI) / 180)} cy={34 + 11 * Math.sin((a * Math.PI) / 180)} r="1" fill="var(--fx-gold-deep)" />)}
          <path d="M30 80 L36 52 H84 L90 80 Z" fill="var(--fx-navy-2)" stroke="var(--gold)" strokeWidth="1.4" />
          <path d="M42 62 H78" stroke="var(--gold)" strokeWidth="1" opacity=".7" />
          <path d="M60 52 V30" stroke="var(--fx-navy)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M60 30 C60 22 52 22 52 18" fill="none" stroke="var(--fx-navy)" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="47" y="9" width="10" height="16" rx="5" fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.2" transform="rotate(-22 52 17)" />
          <path d="M38 22 q-5 -4 0 -9 M34 25 q-9 -7 0 -16" {...line} strokeWidth="1.1" opacity=".7" />
          <rect x="100" y="80" width="30" height="7" rx="2" fill="var(--fx-red)" />
        </g>
      );
    case 'gift':
      return (
        <g>
          <ellipse cx="80" cy="82" rx="46" ry="6" fill="var(--fx-red)" />
          <ellipse cx="80" cy="82" rx="46" ry="6" fill="none" stroke="var(--fx-gold)" strokeWidth=".9" />
          <rect x="52" y="46" width="56" height="34" rx="4" fill="var(--fx-navy-2)" stroke="var(--gold)" strokeWidth="1.4" />
          <rect x="48" y="38" width="64" height="12" rx="4" fill="var(--fx-navy)" stroke="var(--gold)" strokeWidth="1.4" />
          <rect x="75" y="38" width="10" height="42" fill="var(--fx-gold)" />
          <path d="M80 38 C68 22 56 28 62 36 C66 40 76 38 80 38 Z M80 38 C92 22 104 28 98 36 C94 40 84 38 80 38 Z" fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.1" />
          <circle cx="80" cy="37" r="3.4" fill="var(--fx-gold-deep)" />
          <path d="M122 28 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 Z M34 38 l1.4 3.4 l3.4 1.4 l-3.4 1.4 l-1.4 3.4 l-1.4 -3.4 l-3.4 -1.4 l3.4 -1.4 Z" fill="var(--fx-gold)" />
        </g>
      );
    case 'flags':
      return (
        <g>
          <rect x="36" y="80" width="88" height="7" rx="2" fill="var(--fx-wood)" />
          {[
            { x: 50, c: 'var(--fx-red)', h: 58 },
            { x: 80, c: 'var(--fx-navy-2)', h: 66 },
            { x: 110, c: 'var(--fx-green)', h: 58 },
          ].map((f) => (
            <g key={f.x}>
              <path d={`M${f.x} 80 V${80 - f.h}`} stroke="var(--fx-gold-deep)" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx={f.x} cy={80 - f.h - 2} r="2.6" fill="var(--fx-gold)" />
              <path d={`M${f.x} ${80 - f.h + 2} C${f.x + 10} ${80 - f.h - 2} ${f.x + 14} ${80 - f.h + 8} ${f.x + 24} ${80 - f.h + 4} V${80 - f.h + 26} C${f.x + 14} ${80 - f.h + 30} ${f.x + 10} ${80 - f.h + 20} ${f.x} ${80 - f.h + 24} Z`} fill={f.c} stroke="var(--gold)" strokeWidth=".9" />
              <path d={`M${f.x + 3} ${80 - f.h + 13} H${f.x + 21}`} stroke="var(--fx-ivory)" strokeWidth="1.1" opacity=".75" />
            </g>
          ))}
        </g>
      );
    default:
      return (
        <g>
          <path d="M34 82 H126" stroke="var(--fx-red)" strokeWidth="7" strokeLinecap="round" />
          <path d="M34 82 H126" stroke="var(--fx-gold)" strokeWidth=".9" strokeDasharray="2 4" />
          <path d="M66 74 C60 62 62 50 70 44 H92 C100 50 102 62 96 74 Z" fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.4" />
          <path d="M70 44 C70 36 76 34 81 34 C86 34 92 36 92 44" fill="var(--fx-gold-deep)" />
          <path d="M81 34 V28" stroke="var(--fx-gold-deep)" strokeWidth="2" strokeLinecap="round" /><circle cx="81" cy="26" r="2.6" fill="var(--fx-gold-deep)" />
          <path d="M96 54 C112 48 118 38 124 30 C120 42 116 52 98 62" fill="var(--fx-gold)" stroke="var(--fx-gold-deep)" strokeWidth="1.2" />
          <path d="M66 52 C54 54 50 64 56 70" fill="none" stroke="var(--fx-gold-deep)" strokeWidth="3" strokeLinecap="round" />
          <path d="M70 58 H92 M69 64 H93" stroke="var(--fx-gold-deep)" strokeWidth="1" opacity=".8" />
          {[34, 44].map((x) => (
            <g key={x}>
              <path d={`M${x - 5} 70 H${x + 5} L${x + 4} 80 H${x - 4} Z`} fill="var(--fx-ivory)" stroke="var(--gold)" strokeWidth="1" />
              <path d={`M${x - 4} 73 H${x + 4}`} stroke="var(--fx-wood)" strokeWidth="1.4" />
            </g>
          ))}
          <ellipse cx="136" cy="80" rx="12" ry="3.6" fill="var(--fx-ivory)" stroke="var(--gold)" strokeWidth="1" />
          {[131, 136, 141].map((x) => <ellipse key={x} cx={x} cy="77.6" rx="2.6" ry="1.8" fill="var(--fx-wood)" />)}
        </g>
      );
  }
}

/** One 160×100 drawn scene on warm paper with a gold floor line. */
export function ScenarioScene({ kind, className = '' }: { kind: SceneKind; className?: string }) {
  return (
    <svg className={`pl-scene ${className}`} viewBox="0 0 160 100" aria-hidden="true" focusable="false">
      <rect width="160" height="100" fill="var(--surface-2)" />
      <path d="M0 80 H160 V100 H0 Z" fill="var(--gold-tint)" />
      <path d="M0 80 H160" stroke="var(--gold)" strokeWidth="1" opacity=".7" />
      <path d="M12 14 H148" stroke="var(--gold-soft)" strokeWidth="1" strokeDasharray="2 6" />
      <SceneBody kind={kind} />
    </svg>
  );
}

function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M10 2 L12.4 7.4 L18 8 L13.8 11.8 L15 17.4 L10 14.5 L5 17.4 L6.2 11.8 L2 8 L7.6 7.4 Z"
        fill={on ? 'var(--gold)' : 'none'} stroke="var(--gold)" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** 1–3 gold stars followed by the written level (the text always stays). */
export function LevelStars({ level, label }: { level: number; label: string }) {
  return (
    <span className="pl-level">
      <span className="pl-stars" aria-hidden="true">{[1, 2, 3].map((n) => <Star key={n} on={n <= level} />)}</span>
      <span>{label}</span>
    </span>
  );
}

/** Gold monogram seal: double ring, serif initials. */
export function Monogram({ text, size = 'md' }: { text: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`pl-seal pl-seal-${size}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">
        <circle cx="32" cy="32" r="30" fill="var(--gold-tint)" stroke="var(--gold)" strokeWidth="1.6" />
        <circle cx="32" cy="32" r="25" fill="none" stroke="var(--gold)" strokeWidth=".8" strokeDasharray="1.5 3" />
        <circle cx="32" cy="32" r="22" fill="var(--surface)" stroke="var(--gold-soft)" strokeWidth="1" />
      </svg>
      <b>{text}</b>
    </span>
  );
}

/** Gold seal with a short value in the middle (count, tier mark). */
export function RankSeal({ value, caption }: { value: string; caption?: string }) {
  return (
    <span className="pl-rank">
      <svg viewBox="0 0 72 72" aria-hidden="true" focusable="false">
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i * Math.PI * 2) / 16;
          return <circle key={i} cx={36 + 32 * Math.cos(a)} cy={36 + 32 * Math.sin(a)} r="3.4" fill="var(--gold)" />;
        })}
        <circle cx="36" cy="36" r="29" fill="var(--gold)" opacity=".92" />
        <circle cx="36" cy="36" r="24" fill="none" stroke="var(--fx-cream)" strokeWidth="1.2" />
        <circle cx="36" cy="36" r="20.5" fill="none" stroke="var(--fx-cream)" strokeWidth=".7" strokeDasharray="1.5 2.5" />
      </svg>
      <b className="tabular-nums">{value}</b>
      {caption && <small>{caption}</small>}
    </span>
  );
}

/** Ivory ledger section: double gold rule on top, optional title row and a small seal. */
export function Ledger({
  title, icon, aside, children, className = '', testId,
}: {
  title?: React.ReactNode;
  icon?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={`pl-ledger ${className}`} data-testid={testId}>
      {(title || aside) && (
        <header className="pl-ledger-head">
          {icon && <span className="pl-ledger-ico" aria-hidden="true">{icon}</span>}
          {title && <h2>{title}</h2>}
          {aside && <span className="pl-ledger-aside">{aside}</span>}
        </header>
      )}
      {children}
    </section>
  );
}

/** Drawn empty state in the same line language; text carries the meaning. */
export function PolishEmpty({
  kind, title, hint, action,
}: { kind: 'scenarios' | 'experts' | 'members'; title: string; hint?: string; action?: React.ReactNode }) {
  const g = { fill: 'none', stroke: 'var(--gold)', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const ink = { fill: 'none', stroke: 'var(--ink-3)', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <div className="pl-empty" role="status">
      <svg viewBox="0 0 200 110" aria-hidden="true" focusable="false">
        <ellipse cx="100" cy="98" rx="70" ry="6" fill="var(--surface-2)" />
        {kind === 'scenarios' && (
          <g>
            <rect x="62" y="22" width="76" height="62" rx="6" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.6" />
            <path d="M74 40 H126 M74 52 H112 M74 64 H120" {...ink} opacity=".6" />
            <circle cx="132" cy="30" r="12" {...g} fill="var(--gold-tint)" />
            <path d="M126 30 l4 4 l8 -9" {...g} strokeWidth={2} />
          </g>
        )}
        {kind === 'experts' && (
          <g>
            <circle cx="100" cy="44" r="26" {...g} fill="var(--gold-tint)" />
            <circle cx="100" cy="44" r="20" fill="var(--surface)" stroke="var(--gold-soft)" strokeWidth="1" />
            <circle cx="100" cy="38" r="7" {...ink} />
            <path d="M86 58 C88 48 112 48 114 58" {...ink} />
            <path d="M88 72 H112 M92 80 H108" {...g} />
          </g>
        )}
        {kind === 'members' && (
          <g>
            <circle cx="76" cy="44" r="10" {...ink} fill="var(--surface)" /><path d="M58 76 C60 60 92 60 94 76" {...ink} fill="var(--surface)" />
            <circle cx="126" cy="44" r="10" {...g} fill="var(--gold-tint)" /><path d="M108 76 C110 60 142 60 144 76" {...g} fill="var(--gold-tint)" />
          </g>
        )}
      </svg>
      <p className="pl-empty-title">{title}</p>
      {hint && <p className="pl-empty-hint">{hint}</p>}
      {action}
    </div>
  );
}

/** Loading shimmer: card-shaped paper with a slow gold sweep (still when reduced motion is on). */
export function PolishShimmer({ count = 2, tall = false }: { count?: number; tall?: boolean }) {
  return (
    <div className="pl-shimmer-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`pl-shimmer${tall ? ' pl-shimmer-tall' : ''}`}>
          <i /><i /><i />
        </div>
      ))}
    </div>
  );
}
