import { TEMPLATES } from './live.ts';

/** Only catalogue slots explicitly designated as remarks are eligible. */
const SPEECH_SLOTS: Record<string, readonly number[]> = { conference: [4, 5], dinner: [3, 5] };
export function speechSlots(templateId: string) {
  const template = TEMPLATES.find((t) => t.id === templateId);
  return (SPEECH_SLOTS[templateId] ?? []).flatMap((index) => {
    const step = template?.steps[index];
    return step ? [{ index, step, seconds: step.mins * 60 }] : [];
  });
}

export type SpeechTimer = {
  runId: string;
  templateId: string;
  slot: number;
  duration: number;
  remaining: number;
  deadline: number | null;
};
export const remainingAt = (timer: SpeechTimer, now: number) =>
  timer.deadline === null ? timer.remaining : Math.max(0, Math.min(timer.duration, Math.ceil((timer.deadline - now) / 1000)));

export function startSpeech(runId: string, templateId: string, slot: number, now: number): SpeechTimer | null {
  const duration = speechSlots(templateId).find((s) => s.index === slot)?.seconds;
  if (!duration || !/^[A-Za-z0-9_-]{4,64}$/.test(runId)) return null;
  return { runId, templateId, slot, duration, remaining: duration, deadline: now + duration * 1000 };
}
export function pauseSpeech(timer: SpeechTimer, now: number): SpeechTimer {
  return { ...timer, remaining: remainingAt(timer, now), deadline: null };
}
export function resumeSpeech(timer: SpeechTimer, now: number): SpeechTimer {
  return { ...timer, deadline: now + timer.remaining * 1000 };
}
export function validSpeech(value: unknown): value is SpeechTimer {
  if (!value || typeof value !== 'object') return false;
  const t = value as SpeechTimer;
  const slot = speechSlots(t.templateId).find((s) => s.index === t.slot);
  return typeof t.runId === 'string' && /^[A-Za-z0-9_-]{4,64}$/.test(t.runId) && !!slot &&
    t.duration === slot.seconds && Number.isInteger(t.remaining) && t.remaining >= 0 && t.remaining <= t.duration &&
    (t.deadline === null || (typeof t.deadline === 'number' && Number.isFinite(t.deadline)));
}
