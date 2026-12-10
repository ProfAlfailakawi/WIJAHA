import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Pause, Play, SkipForward } from 'lucide-react';
import '../../design/event.css';
import {
  CAR_Y, DOOR, GUEST_RANK, isSensitive, PHASES, phaseAt, SEATS, sceneAt, sensitiveTicks, stepIndexAt, TABLE_CENTER,
} from '../../shared/visuals/rehearsal.ts';
import { tr } from './svg-kit.tsx';

export interface RehearsalStep { at: number; mins: number; ar: string; en: string }

const SECONDS = 22;

function Person({ x, y, tone, label, visible = true }: { x: number; y: number; tone: 'host' | 'chief' | 'guest'; label?: string; visible?: boolean }) {
  const fill = tone === 'host' ? 'var(--fx-navy)' : tone === 'chief' ? 'var(--fx-gold)' : 'var(--fx-ivory)';
  const ink = tone === 'host' ? 'var(--fx-cream)' : 'var(--fx-navy)';
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} className="wj-rh-fig" opacity={visible ? 1 : 0}>
      <ellipse cy="4" rx="15" ry="8" fill="var(--fx-navy)" opacity="0.14" />
      <circle r="14" fill={fill} stroke={tone === 'guest' ? 'var(--fx-navy)' : 'var(--fx-gold-deep)'} strokeWidth="1.5" />
      <path d="M-7 -4 q7 -7 14 0" fill="none" stroke={ink} strokeWidth="1.5" strokeLinecap="round" opacity="0.7" />
      {label && <text textAnchor="middle" y="5" fontSize="13" fontWeight="700" fill={ink}>{label}</text>}
    </g>
  );
}

/** «البروفة»: the whole event seen from above; drag the slider to move through the programme. */
export function RehearsalStage({ steps, locale }: { steps: RehearsalStep[]; locale: string }) {
  const reduced = useReducedMotion();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  const ar = locale === 'ar';
  const scene = useMemo(() => sceneAt(t), [t]);
  const phase = phaseAt(t);
  const idx = stepIndexAt(steps, t);
  const step = steps[idx];
  const ticks = useMemo(() => sensitiveTicks(steps.map((s) => ({ at: s.at, mins: s.mins, title: s.ar, sensitive: isSensitive(s.ar) || isSensitive(s.en) }))), [steps]);
  const [a, b] = useMemo(() => [Math.min(...steps.map((s) => s.at)), Math.max(...steps.map((s) => s.at + s.mins))], [steps]);
  const nearTick = ticks.some((x) => Math.abs(x - t) < 0.035);

  useEffect(() => {
    if (!playing || reduced) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setT((v) => {
        const n = v + dt / SECONDS;
        if (n >= 1) {
          setPlaying(false);
          return 1;
        }
        return n;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, reduced]);

  const press = () => {
    if (reduced) {
      const next = PHASES.find((p) => p.to > t + 0.001);
      setT(next ? next.to : 0);
      return;
    }
    if (!playing && t >= 1) setT(0);
    setPlaying((v) => !v);
  };

  const phaseLabel = tr(locale, phase.ar, phase.en);
  const stepLabel = step ? tr(locale, step.ar, step.en) : '';
  const valueText = `${phaseLabel}${stepLabel ? `: ${stepLabel}` : ''}`;
  const rtl = ar;

  return (
    <div className="wj-rh" data-testid="rehearsal">
      <div className="wj-rh-scene">
        <svg viewBox="0 0 720 400" role="img" aria-label={tr(locale, 'مشهد البروفة من الأعلى', 'Rehearsal seen from above')} style={{ direction: 'ltr' }}>
          <rect x="0" y="0" width="720" height="400" fill="var(--surface)" />
          <rect x="24" y="24" width="672" height="276" rx="20" fill="var(--bg)" stroke="var(--ink-3)" strokeWidth="1.5" />
          <rect x="34" y="34" width="652" height="256" rx="14" fill="none" stroke="var(--gold)" strokeWidth="1" strokeDasharray="2 7" opacity="0.7" />
          {/* wall gap = the door */}
          <rect x={DOOR.x - 34} y="294" width="68" height="12" fill="var(--bg)" />
          <path d={`M${DOOR.x - 34} 300 a34 34 0 0 1 34 -34`} fill="none" stroke="var(--gold)" strokeWidth="1.5" opacity="0.8" />
          <text x={DOOR.x + 44} y="290" fontSize="13" fill="var(--ink-3)">{tr(locale, 'الباب', 'Door')}</text>
          {/* road */}
          <rect x="24" y="322" width="672" height="56" rx="14" fill="var(--surface-2)" />
          <path d="M40 350H680" stroke="var(--ink-3)" strokeWidth="1.5" strokeDasharray="10 12" opacity="0.5" />
          {/* table */}
          <circle cx={TABLE_CENTER.x} cy={TABLE_CENTER.y} r="58" fill="var(--fx-sand)" stroke="var(--fx-gold-deep)" strokeWidth="2" />
          <circle cx={TABLE_CENTER.x} cy={TABLE_CENTER.y} r="38" fill="none" stroke="var(--fx-taupe)" strokeWidth="1" strokeDasharray="2 6" />
          {SEATS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r="15" fill="none" stroke="var(--ink-3)" strokeWidth="1.2" strokeDasharray="3 4" opacity="0.7" />)}
          <circle cx={DOOR.x} cy={DOOR.y} r="30" className="wj-rh-halo" data-on={nearTick} />
          {/* cars */}
          {scene.cars.map((x, k) => (
            <g key={k} transform={`translate(${x.toFixed(1)} ${CAR_Y})`}>
              <rect x="-30" y="-14" width="60" height="28" rx="9" fill={k === 3 ? 'var(--fx-navy)' : 'var(--fx-slate)'} stroke="var(--fx-navy)" strokeWidth="1.5" />
              <rect x="2" y="-10" width="18" height="20" rx="5" fill="var(--fx-ivory)" opacity="0.55" />
              {k === 3 && <circle cx="-14" cy="0" r="4" fill="var(--fx-gold)" />}
            </g>
          ))}
          <Person x={scene.host.x} y={scene.host.y} tone="host" />
          {scene.guests.map((g, k) => (
            <Person key={k} x={g.x} y={g.y} visible={g.visible} tone={GUEST_RANK[k] === 1 ? 'chief' : 'guest'} label={String(GUEST_RANK[k])} />
          ))}
        </svg>
      </div>

      <div className="wj-rh-caption" aria-live="polite">
        <p className="text-[13px] font-bold text-[var(--gold-ink)]">{phaseLabel}</p>
        <p className="text-[19px] font-bold text-[var(--ink)] leading-snug">{stepLabel}</p>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={press} className="shrink-0 w-14 h-14 rounded-full bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center cursor-pointer" aria-label={reduced ? tr(locale, 'المرحلة التالية', 'Next phase') : playing ? tr(locale, 'إيقاف مؤقت', 'Pause') : tr(locale, 'تشغيل', 'Play')} data-testid="rehearsal-play">
          {reduced ? <SkipForward className="w-6 h-6" strokeWidth={1.5} /> : playing ? <Pause className="w-6 h-6" strokeWidth={1.5} /> : <Play className="w-6 h-6" strokeWidth={1.5} />}
        </button>
        <div className="wj-rh-track flex-1" style={{ ['--rh-p' as string]: `${t * 100}%`, ['--rh-end' as string]: rtl ? 'left' : 'right' }}>
          <div className="wj-rh-phases" aria-hidden="true">
            {PHASES.slice(1).map((p) => <span key={p.id} className="wj-rh-phase" style={{ insetInlineStart: `${p.from * 100}%` }} />)}
          </div>
          <div className="wj-rh-ticks" aria-hidden="true">
            {ticks.map((x, i) => <span key={i} className="wj-rh-tick" style={{ insetInlineStart: `${x * 100}%` }} />)}
          </div>
          <input
            type="range"
            min={0}
            max={1000}
            step={5}
            value={Math.round(t * 1000)}
            onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 1000); }}
            className="wj-rh-range"
            aria-label={tr(locale, 'البروفة: انتقل عبر البرنامج', 'Rehearsal: move through the programme')}
            aria-valuetext={valueText}
            dir={rtl ? 'rtl' : 'ltr'}
            data-testid="rehearsal-range"
          />
        </div>
      </div>
      <p className="mt-1 ms-[68px] flex justify-between text-[13px] text-[var(--ink-3)] tabular-nums">
        <bdi>{a} {tr(locale, 'د', 'min')}</bdi><bdi>{b} {tr(locale, 'د', 'min')}</bdi>
      </p>
    </div>
  );
}
