import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Armchair, Building2, Camera, Clock, DoorOpen, Gift, Handshake, MapPin, Moon, PenLine, Pause, Plane, Play, SkipForward, Users, Utensils,
} from 'lucide-react';
import '../../design/event.css';
import { isSensitive } from '../../shared/visuals/rehearsal.ts';
import { inferTimelineKind, type TimelineKind } from '../../shared/visuals/timeline.ts';
import { RuleLevelTag } from '../ui/Primitives';

type IconType = React.ComponentType<React.SVGProps<SVGSVGElement> & { size?: number | string }>;

const KIND: Record<TimelineKind, { icon: IconType; tint: string; color: string }> = {
  arrival: { icon: Plane, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
  welcome: { icon: Handshake, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  coffee: { icon: Utensils, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  meeting: { icon: Users, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
  meal: { icon: Utensils, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  prayer: { icon: Moon, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  gift: { icon: Gift, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
  photo: { icon: Camera, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
  signing: { icon: PenLine, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
  transfer: { icon: Plane, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  departure: { icon: DoorOpen, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  rest: { icon: Armchair, tint: 'var(--gold-tint)', color: 'var(--gold-ink)' },
  generic: { icon: Building2, tint: 'var(--surface-2)', color: 'var(--ink-2)' },
};

export interface VisualDay {
  label: string;
  items: Array<{ time?: string; title: string; detail?: string; location?: string; ruleId?: string }>;
}

/** Illustrated programme: an animated rail with a coloured icon node per item. */
export function VisualTimeline({ days, onInspectRule, locale, unsourcedLabel }: { days: VisualDay[]; onInspectRule?: (id: string) => void; locale?: string; unsourcedLabel?: string }) {
  const reduced = useReducedMotion();
  const rtl = locale === 'ar';
  const flat = days.flatMap((d) => d.items);
  const [active, setActive] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing || reduced) return;
    const id = window.setTimeout(() => {
      setActive((a) => {
        const n = (a ?? -1) + 1;
        if (n >= flat.length) { setPlaying(false); return a; }
        return n;
      });
    }, active === null ? 200 : 2400);
    return () => window.clearTimeout(id);
  }, [playing, reduced, active, flat.length]);

  useEffect(() => {
    if (active === null) return;
    listRef.current?.querySelector<HTMLElement>(`[data-item="${active}"]`)?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }, [active, reduced]);

  const press = () => {
    if (reduced) { setActive((a) => Math.min(flat.length - 1, (a ?? -1) + 1)); return; }
    if (!playing && active !== null && active >= flat.length - 1) setActive(null);
    setPlaying((v) => !v);
  };
  const valueText = active === null ? '' : `${flat[active].time ? flat[active].time + ' ' : ''}${flat[active].title}`;
  let base = 0;
  return (
    <div className="space-y-9" ref={listRef}>
      {flat.length > 1 && (
        <div className="sticky top-0 z-10 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2" data-testid="timeline-player">
          <button type="button" onClick={press} className="shrink-0 w-12 h-12 rounded-full bg-[var(--primary)] text-[var(--primary-fg)] flex items-center justify-center cursor-pointer" aria-label={reduced ? (rtl ? 'البند التالي' : 'Next item') : playing ? (rtl ? 'إيقاف مؤقت' : 'Pause') : rtl ? 'تشغيل البرنامج' : 'Play the programme'} data-testid="timeline-play">
            {reduced ? <SkipForward className="w-6 h-6" strokeWidth={1.5} /> : playing ? <Pause className="w-6 h-6" strokeWidth={1.5} /> : <Play className="w-6 h-6" strokeWidth={1.5} />}
          </button>
          <input
            type="range"
            className="wj-rh-range flex-1"
            min={0}
            max={flat.length - 1}
            step={1}
            value={active ?? 0}
            dir={rtl ? 'rtl' : 'ltr'}
            style={{ ['--rh-p' as string]: `${((active ?? 0) / Math.max(1, flat.length - 1)) * 100}%`, ['--rh-end' as string]: rtl ? 'left' : 'right' }}
            onChange={(e) => { setPlaying(false); setActive(Number(e.target.value)); }}
            aria-label={rtl ? 'تنقّل في البرنامج' : 'Move through the programme'}
            aria-valuetext={valueText || undefined}
            data-testid="timeline-range"
          />
        </div>
      )}
      {days.map((day, di) => {
        const off = base;
        base += day.items.length;
        return (
        <div key={di}>
          <div className="flex items-center gap-3 mb-5">
            <span className="v2-kicker">
              <Clock className="w-5 h-5" aria-hidden="true" />
              {day.label}
            </span>
            <span className="h-px flex-1 bg-[var(--line)]" aria-hidden="true" />
          </div>

          <ol className="relative">
            <motion.span
              aria-hidden="true"
              className="absolute top-5 bottom-5 start-[23px] w-[3px] rounded-full origin-top"
              style={{ background: 'linear-gradient(to bottom, var(--gold), var(--line))' }}
              initial={reduced ? false : { scaleY: 0 }}
              whileInView={{ scaleY: 1 }}
              viewport={{ once: true, amount: 0.05 }}
              transition={{ duration: reduced ? 0 : 1.1, ease: 'easeOut' }}
            />
            {day.items.map((item, ii) => {
              const kind = inferTimelineKind(`${item.title} ${item.detail ?? ''}`.trim());
              const meta = KIND[kind];
              const Icon = meta.icon;
              const gi = off + ii;
              const on = active === gi;
              const sens = isSensitive(`${item.title} ${item.detail ?? ''}`);
              return (
                <motion.li
                  key={ii}
                  data-item={gi}
                  data-active={on}
                  style={{ opacity: active !== null && !on ? 0.55 : 1, transition: reduced ? 'none' : 'opacity .4s ease' }}
                  className="relative ps-16 pb-6 last:pb-0"
                  initial={reduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: reduced ? 0 : 0.45, delay: reduced ? 0 : Math.min(ii * 0.05, 0.25) }}
                >
                  <span
                    aria-hidden="true"
                    className="absolute start-0 top-0 w-12 h-12 rounded-2xl flex items-center justify-center shadow-sm border border-[var(--line)]"
                    style={{ background: meta.tint, color: meta.color }}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  {sens && <span aria-hidden="true" className="wj-rh-tick" style={{ position: 'absolute', top: -3, insetInlineStart: 40 }} />}
                  <div className="rounded-2xl border bg-[var(--bg)] px-4 py-3.5" style={{ borderColor: on ? 'var(--gold)' : 'var(--line)', boxShadow: on ? '0 0 0 2px color-mix(in srgb, var(--gold) 35%, transparent)' : 'none' }}>
                    <div className="flex flex-wrap items-center gap-2">
                      {item.time && (
                        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums font-mono" style={{ background: meta.tint, color: meta.color }} dir="ltr">
                          {item.time}
                        </span>
                      )}
                      <p className="text-base font-bold text-[var(--ink)]">{item.title}</p>
                    </div>
                    {item.detail && <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-2)]">{item.detail}</p>}
                    {(item.location || (item.ruleId && onInspectRule) || unsourcedLabel) && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-3)]">
                        {!item.ruleId && unsourcedLabel && <RuleLevelTag level="advisory" label={unsourcedLabel} />}
                        {item.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-5 h-5" aria-hidden="true" />
                            {item.location}
                          </span>
                        )}
                        {item.ruleId && onInspectRule && (
                          <button type="button" onClick={() => onInspectRule(item.ruleId!)} className="text-xs hover:text-[var(--ink)] underline cursor-pointer">
                            {rtl ? 'المصدر' : 'Source'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </div>
        );
      })}
    </div>
  );
}
