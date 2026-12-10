import React, { useEffect, useRef, useState } from 'react';
import { trapFocus } from '../../lib/focusTrap';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import '../../design/event.css';
import { tr } from './svg-kit.tsx';

export interface NightStep { ar: string; en: string; time?: string; noteAr?: string; noteEn?: string }

type WakeSentinel = { release: () => Promise<void> };
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeSentinel> } };

/** «ليلة المناسبة»: one calm night-navy screen. The current step, the next one, a gold thread, two big buttons. */
export function EventNight({ steps, startIndex = 0, locale, onClose }: { steps: NightStep[]; startIndex?: number; locale: string; onClose: () => void }) {
  const [i, setI] = useState(Math.max(0, Math.min(steps.length - 1, startIndex)));
  const root = useRef<HTMLDivElement>(null);
  const ar = locale === 'ar';

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus();
    const releaseTrap = trapFocus(root.current);
    let lock: WakeSentinel | null = null;
    let alive = true;
    const ask = async () => {
      try {
        const l = await (navigator as WakeNav).wakeLock?.request('screen');
        if (l && alive) lock = l;
        else if (l) void l.release();
      } catch {
        /* unsupported or refused: the screen may dim, nothing else is lost */
      }
    };
    void ask();
    const vis = () => { if (document.visibilityState === 'visible') void ask(); };
    document.addEventListener('visibilitychange', vis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', vis);
      document.body.style.overflow = prevOverflow;
      releaseTrap();
      void lock?.release();
    };
  }, []);

  const go = (d: number) => setI((n) => Math.max(0, Math.min(steps.length - 1, n + d)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') go(ar ? 1 : -1);
      else if (e.key === 'ArrowRight') go(ar ? -1 : 1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ar, onClose]);

  if (!steps.length) return null;
  const cur = steps[i];
  const next = steps[i + 1];
  const Back = ar ? ArrowRight : ArrowLeft;
  const Fwd = ar ? ArrowLeft : ArrowRight;
  const note = tr(locale, cur.noteAr ?? '', cur.noteEn ?? '');

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr(locale, 'ليلة المناسبة', 'Event night')} className="wj-night" data-testid="event-night" dir={ar ? 'rtl' : 'ltr'}>
      <div className="wj-night-top">
        <span className="wj-night-count" aria-live="polite" dir="ltr">{i + 1} / {steps.length}</span>
        <button type="button" className="wj-night-close" onClick={onClose} aria-label={tr(locale, 'إغلاق', 'Close')} data-testid="night-close">
          <X className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      <div className="wj-night-main" aria-live="polite">
        {cur.time && <p className="wj-night-time" dir="ltr">{cur.time}</p>}
        <h2 key={i} className="wj-night-now wj-display" data-testid="night-now">{tr(locale, cur.ar, cur.en)}</h2>
        {note && <p className="wj-night-note">{note}</p>}
        {next && <p className="wj-night-next">{tr(locale, 'بعده', 'Next')}: <b>{tr(locale, next.ar, next.en)}</b></p>}
      </div>

      <div className="wj-night-thread" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={i + 1} aria-label={tr(locale, 'التقدم', 'Progress')}>
        <span style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
      </div>
      <div className="wj-night-ctl">
        <button type="button" className="wj-night-btn" onClick={() => go(-1)} disabled={i === 0} aria-label={tr(locale, 'الخطوة السابقة', 'Previous step')} style={{ maxWidth: 140 }} data-testid="night-prev">
          <Back className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button type="button" className="wj-night-btn" data-main="true" onClick={() => (i === steps.length - 1 ? onClose() : go(1))} data-testid="night-next">
          {i === steps.length - 1 ? tr(locale, 'انتهت الليلة', 'The night is done') : tr(locale, 'الخطوة التالية', 'Next step')}
          {i < steps.length - 1 && <Fwd className="w-6 h-6" strokeWidth={1.5} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
