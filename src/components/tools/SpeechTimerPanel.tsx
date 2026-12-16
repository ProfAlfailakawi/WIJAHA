import { useEffect, useState } from 'react';
import { endSpeechTimer, syncSpeechTimer } from '../../native/liveMoment.ts';
import { pauseSpeech, remainingAt, resumeSpeech, speechSlots, startSpeech, validSpeech, type SpeechTimer } from '../../shared/tools/speechTimer.ts';
import { TEMPLATES } from '../../shared/tools/live.ts';
import { btn, btnPrimary, input } from '../../pages/tools/ui';

const KEY = 'wj.live.speech';
function load(): SpeechTimer | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return validSpeech(value) ? value : null;
  } catch { return null; }
}
function save(t: SpeechTimer | null) {
  try {
    if (t) localStorage.setItem(KEY, JSON.stringify(t));
    else localStorage.removeItem(KEY);
  } catch { /* Storage can be unavailable in private browsing. */ }
}

export function SpeechTimerPanel({ templateId, eventRunId, available, ar, now }: {
  templateId: string; eventRunId: string; available: boolean; ar: boolean; now: number;
}) {
  const slots = speechSlots(templateId);
  const [selected, setSelected] = useState<number | null>(null);
  const [timer, setTimer] = useState<SpeechTimer | null>(load);
  const slot = slots.find((s) => s.index === selected) ?? slots[0];
  const left = timer ? remainingAt(timer, now) : 0;
  const activeStep = timer && TEMPLATES.find((t) => t.id === timer.templateId)?.steps[timer.slot];
  useEffect(() => {
    save(timer);
    if (timer && (timer.deadline === null || timer.deadline > Date.now())) syncSpeechTimer(timer, ar);
  }, [timer, ar]);
  const start = () => {
    if (!slot) return;
    const at = Date.now();
    const next = startSpeech(eventRunId.slice(0, 39) + '-sp-' + at, templateId, slot.index, at);
    if (!next) return;
    if (timer) endSpeechTimer(timer.runId);
    setTimer(next);
  };
  const end = () => {
    if (timer) endSpeechTimer(timer.runId);
    setTimer(null);
  };
  return (
    <section className="space-y-3 border-t border-[var(--line)] pt-4" aria-label={ar ? 'مؤقت الإلقاء' : 'Speech timer'}>
      <h2 className="font-bold text-[var(--ink)]">{ar ? 'مؤقت الإلقاء' : 'Speech timer'}</h2>
      {timer ? <>
        {activeStep && <p className="text-sm text-[var(--ink-2)]">{ar ? activeStep.ar : activeStep.en}</p>}
        <div dir="ltr" role="timer" aria-label={ar ? 'الوقت المتبقي' : 'Time remaining'}
          className="text-4xl font-bold tabular-nums text-[var(--ink)]">
          {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
        </div>
        <div className="flex flex-wrap gap-2">
          {left > 0 && <button type="button" className={btnPrimary}
            onClick={() => setTimer(timer.deadline === null ? resumeSpeech(timer, Date.now()) : pauseSpeech(timer, Date.now()))}>
            {timer.deadline === null ? (ar ? 'استئناف' : 'Resume') : (ar ? 'إيقاف مؤقت' : 'Pause')}
          </button>}
          {left === 0 && <span className="text-sm text-[var(--ink-2)]">{ar ? 'انتهى الوقت' : 'Time elapsed'}</span>}
          <button type="button" className={btn} onClick={end}>{ar ? 'إنهاء' : 'End'}</button>
        </div>
      </> : slot ? <>
        <p className="text-sm text-[var(--ink-2)]">{ar ? 'ابدأ المؤقت عند بدء الكلمة.' : 'Start the timer when the remarks begin.'}</p>
        <label className="block text-sm font-bold text-[var(--ink)]">
          {ar ? 'الكلمة' : 'Remarks'}
          <select className={input} value={slot.index} onChange={(e) => setSelected(Number(e.target.value))}>
            {slots.map((s) => <option key={s.index} value={s.index}>{ar ? s.step.ar : s.step.en}</option>)}
          </select>
        </label>
        <button type="button" className={btnPrimary} disabled={!available} onClick={start}>{ar ? 'ابدأ المؤقت' : 'Start timer'}</button>
      </> : <p className="text-sm text-[var(--ink-2)]">{ar ? 'لا توجد كلمة محددة في هذا الجدول.' : 'This schedule has no designated remarks slot.'}</p>}
    </section>
  );
}
