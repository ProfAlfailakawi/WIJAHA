import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, FileText, Minus, Plus } from 'lucide-react';
import { Sheet } from './Sheet';

/*
 * Phase 6-b: the app's own date, time and file fields, so they look and read the same on
 * iPhone, Android and desktop, in Arabic numerals and with ص / م.
 * The native input is kept, hidden from people and assistive tech, so automation can still fill it.
 */

const pad = (n: number) => String(n).padStart(2, '0');

function parse(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
}

function toValue(d: Date, withTime: boolean): string {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}

export function formatDateTime(value: string, ar: boolean, withTime = true): string {
  const d = parse(value);
  if (!d) return '';
  const loc = ar ? 'ar-KW-u-nu-arab' : 'en-GB';
  const date = d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (!withTime) return date;
  const time = d.toLocaleTimeString(ar ? 'ar-KW-u-nu-arab' : 'en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${date} · ${time}`;
}

export function DateTimeField({
  value,
  onChange,
  label,
  ar,
  testId,
  withTime = true,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  ar: boolean;
  testId?: string;
  withTime?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = parse(value) ?? new Date();
  const [month, setMonth] = useState(() => new Date(current.getFullYear(), current.getMonth(), 1));
  const id = useMemo(() => `dt-${Math.random().toString(36).slice(2, 8)}`, []);
  const num = (n: number) => n.toLocaleString(ar ? 'ar-KW-u-nu-arab' : 'en-US');

  const set = (patch: Partial<{ y: number; m: number; d: number; h: number; min: number }>) => {
    const b = parse(value) ?? new Date(current);
    const next = new Date(
      patch.y ?? b.getFullYear(), patch.m ?? b.getMonth(), patch.d ?? b.getDate(),
      patch.h ?? b.getHours(), patch.min ?? b.getMinutes(),
    );
    onChange(toValue(next, withTime));
  };

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 1) % 7; // weeks start on Saturday
    const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)] as (number | null)[];
  }, [month]);
  const weekdays = ar ? ['س', 'ح', 'ن', 'ث', 'ر', 'خ', 'ج'] : ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'];
  const sel = parse(value);
  const h24 = sel?.getHours() ?? 19;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const pm = h24 >= 12;
  const mins = sel?.getMinutes() ?? 0;
  const Prev = ar ? ChevronRight : ChevronLeft;
  const Next = ar ? ChevronLeft : ChevronRight;

  return (
    <div className="wj-dtfield">
      <span id={`${id}-l`} className="text-sm font-bold text-[var(--ink)]">{label}</span>
      <input
        type={withTime ? 'datetime-local' : 'date'} value={value} onChange={(e) => onChange(e.target.value)}
        className="sr-only" tabIndex={-1} aria-hidden="true" data-testid={testId}
      />
      <button type="button" className="wj-dtfield-btn" aria-labelledby={`${id}-l ${id}-v`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <CalendarDays className="w-5 h-5 text-[var(--gold-ink)]" aria-hidden="true" />
        <span id={`${id}-v`} className={value ? '' : 'text-[var(--ink-3)]'}>
          {value ? formatDateTime(value, ar, withTime) : (ar ? 'اختر الموعد' : 'Choose a date')}
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={label} id={`${id}-sheet`}>
        <div className="wj-cal">
          <div className="wj-cal-head">
            <button type="button" className="wj-icon-btn" aria-label={ar ? 'الشهر السابق' : 'Previous month'} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Prev className="w-5 h-5" aria-hidden="true" /></button>
            <p className="wj-cal-title" aria-live="polite">{month.toLocaleDateString(ar ? 'ar-KW-u-nu-arab' : 'en-GB', { month: 'long', year: 'numeric' })}</p>
            <button type="button" className="wj-icon-btn" aria-label={ar ? 'الشهر التالي' : 'Next month'} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Next className="w-5 h-5" aria-hidden="true" /></button>
          </div>
          <div className="wj-cal-grid" role="grid" aria-label={ar ? 'أيام الشهر' : 'Days of the month'}>
            {weekdays.map((w) => <span key={w} className="wj-cal-wd" aria-hidden="true">{w}</span>)}
            {days.map((d, i) => d === null ? <span key={`e${i}`} /> : (
              <button
                key={d} type="button" className="wj-cal-day"
                aria-pressed={!!sel && sel.getFullYear() === month.getFullYear() && sel.getMonth() === month.getMonth() && sel.getDate() === d}
                onClick={() => set({ y: month.getFullYear(), m: month.getMonth(), d })}
              >{num(d)}</button>
            ))}
          </div>
          {withTime && (
            <div className="wj-time" role="group" aria-label={ar ? 'الوقت' : 'Time'}>
              <Stepper label={ar ? 'الساعة' : 'Hour'} value={num(h12)} onDec={() => set({ h: (h24 + 23) % 24 })} onInc={() => set({ h: (h24 + 1) % 24 })} ar={ar} />
              <span className="wj-time-sep" aria-hidden="true">:</span>
              <Stepper label={ar ? 'الدقيقة' : 'Minute'} value={num(mins).padStart(2, ar ? '٠' : '0')} onDec={() => set({ min: (mins + 55) % 60 })} onInc={() => set({ min: (mins + 5) % 60 })} ar={ar} />
              <div className="wj-tablist" role="tablist" aria-label={ar ? 'صباحاً أو مساءً' : 'AM or PM'}>
                <button type="button" role="tab" aria-selected={!pm} className="wj-tabbtn" onClick={() => pm && set({ h: h24 - 12 })}>{ar ? 'ص' : 'AM'}</button>
                <button type="button" role="tab" aria-selected={pm} className="wj-tabbtn" onClick={() => !pm && set({ h: h24 + 12 })}>{ar ? 'م' : 'PM'}</button>
              </div>
            </div>
          )}
          <button type="button" className="wj-btn-primary-block" onClick={() => setOpen(false)}>{ar ? 'تم' : 'Done'}</button>
        </div>
      </Sheet>
    </div>
  );
}

function Stepper({ label, value, onDec, onInc, ar }: { label: string; value: string; onDec: () => void; onInc: () => void; ar: boolean }) {
  return (
    <div className="wj-stepper">
      <button type="button" className="wj-icon-btn" aria-label={`${ar ? 'أنقص' : 'Decrease'} ${label}`} onClick={onDec}><Minus className="w-5 h-5" aria-hidden="true" /></button>
      <span className="wj-stepper-val" aria-label={label}>{value}</span>
      <button type="button" className="wj-icon-btn" aria-label={`${ar ? 'زد' : 'Increase'} ${label}`} onClick={onInc}><Plus className="w-5 h-5" aria-hidden="true" /></button>
    </div>
  );
}

/** One file field for the whole app: a button, then the chosen file's name. */
export function FilePick({
  accept,
  label,
  emptyText,
  fileName,
  onFile,
  testId,
  icon,
}: {
  accept: string;
  label: string;
  emptyText: string;
  fileName?: string;
  onFile: (f: File | undefined) => void;
  testId?: string;
  icon?: React.ReactNode;
}) {
  return (
    <label className="wj-filepick">
      <input type="file" accept={accept} className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} data-testid={testId} />
      <span className="wj-filepick-btn">{icon ?? <FileText className="w-5 h-5" aria-hidden="true" />}{label}</span>
      <span className="wj-filepick-name">{fileName || emptyText}</span>
    </label>
  );
}
