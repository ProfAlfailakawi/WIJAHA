import React, { useCallback, useEffect, useState } from 'react';
import { Coffee, Moon, Sunrise, Sunset } from 'lucide-react';
import { autoTimeOfDay, type TimeOfDay } from '../../shared/visuals/majlis-geometry.ts';
import '../../design/majlis.css';

const KEY = 'wijaha.majlis.tod';
const isTod = (v: unknown): v is TimeOfDay => v === 'morning' || v === 'asr' || v === 'night';

/** Time of day for the majlis light: the user's choice if any, otherwise the clock. */
export function useTimeOfDay(): [TimeOfDay, (t: TimeOfDay) => void] {
  const [tod, setTod] = useState<TimeOfDay>(() => {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
      if (isTod(v)) return v;
    } catch { /* private mode */ }
    return autoTimeOfDay(new Date());
  });
  const set = useCallback((t: TimeOfDay) => {
    setTod(t);
    try { localStorage.setItem(KEY, t); } catch { /* private mode */ }
  }, []);
  useEffect(() => {
    const onStore = (e: StorageEvent) => { if (e.key === KEY && isTod(e.newValue)) setTod(e.newValue); };
    window.addEventListener('storage', onStore);
    return () => window.removeEventListener('storage', onStore);
  }, []);
  return [tod, set];
}

const OPTIONS: Array<[TimeOfDay, string, string, typeof Moon]> = [
  ['morning', 'صباح', 'Morning', Sunrise],
  ['asr', 'عصر', 'Asr', Sunset],
  ['night', 'ليل', 'Night', Moon],
];

export function MajlisTimeOfDay({ value, onChange, ar }: { value: TimeOfDay; onChange: (t: TimeOfDay) => void; ar: boolean }) {
  return (
    <div className="wj-mj-seg" role="radiogroup" aria-label={ar ? 'ضوء المجلس' : 'Majlis light'} data-testid="majlis-tod">
      {OPTIONS.map(([k, a, e, Icon]) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          onKeyDown={(ev) => {
            const i = OPTIONS.findIndex((o) => o[0] === value);
            const dir = ev.key === 'ArrowRight' ? (ar ? -1 : 1) : ev.key === 'ArrowLeft' ? (ar ? 1 : -1) : 0;
            if (dir) { ev.preventDefault(); onChange(OPTIONS[(i + dir + OPTIONS.length) % OPTIONS.length][0]); }
          }}
          data-testid={`tod-${k}`}
        >
          <Icon className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
          {ar ? a : e}
        </button>
      ))}
    </div>
  );
}

export function MajlisThreadButton({ on, onClick, ar }: { on: boolean; onClick: () => void; ar: boolean }) {
  return (
    <button type="button" className="wj-mj-thread-btn" aria-pressed={on} onClick={onClick} data-testid="majlis-thread-btn">
      <Coffee className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
      {ar ? 'خيط الفنجان' : 'Coffee thread'}
    </button>
  );
}
