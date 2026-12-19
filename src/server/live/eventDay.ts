/**
 * The event-day Live Activity («يوم الفعالية»), server side (pure: no network, no database).
 *
 * The organiser pins the run sheet of the event-day page to the Lock Screen. The app starts the card on the phone; the
 * server's job is the one thing a phone cannot do while it is locked and the app is asleep: move the card at each
 * step boundary. So it keeps, per card, the push token the system gave and the run sheet as a list of times
 * (start-end, in seconds), the template's id (a fixed catalogue key), the accumulated delay in minutes, whether a
 * contingency plan is open (a yes or no, never which), the language, and how many other moments wait. No account, no
 * name, no step title, no guest, no event details. The step titles are the app's own catalogue strings, which live in
 * the card's static attributes on the phone and never reach this server.
 *
 * The card is quiet: every push is priority 5 and silent, except one. The decisive moment is the instant the event itself
 * starts (the template step at minute 0); that push is priority 10 with a short alert, and only when the app said alerts
 * are allowed at that hour (quiet hours, the person's mute, the notification permission all live on the phone).
 *
 * Contract with Swift: `WijahaMomentState` (apple/ios/App/Shared/WijahaMoment.swift). Dates travel as seconds since
 * 2001-01-01. apple/NativeTests/Tests/NativeCoreTests/wijaha-eventday-contract.json is written from this file's output
 * and decoded by the Swift tests.
 */
import { createHash } from 'node:crypto';
import { TEMPLATES, type Template } from '../../shared/tools/live.ts';

const SECONDS_2001 = 978_307_200;

/** The system ends a Live Activity by itself after eight hours; a row older than this is certainly gone. */
export const EVENTDAY_MAX_AGE_MS = 9 * 60 * 60 * 1000;
/** «Done» stays on the Lock Screen this long, then the system removes it (charter rule 5). */
export const EVENTDAY_LINGER_MS = 10 * 60 * 1000;
/** A push later than this after a boundary leaves the card marked old: it never shows a frozen number as current. */
export const EVENTDAY_STALE_GRACE_MS = 30 * 1000;
/** The decisive sound is only made within this long of the step's start; later it would say «now» about the past. */
export const EVENTDAY_ALERT_WINDOW_MS = 2 * 60 * 1000;
/** A card may be pinned this long before the first step (the system ends a card after eight hours). */
export const EVENTDAY_PIN_WINDOW_MS = 6 * 60 * 60 * 1000;
export const EVENTDAY_MAX_CARDS = 500;
export const EVENTDAY_WAKE_BATCH = 100;
export const EVENTDAY_MAX_ATTEMPTS = 3;

export type EventPhase = 'before' | 'running' | 'between' | 'done';

export type EventReading = {
  templateId: string;
  /** Run sheet as `[startMs, endMs]` pairs, one per template step, in order. */
  steps: Array<[number, number]>;
  delayMin: number;
  emergency: boolean;
  arabic: boolean;
  /** How many other moments wait behind this card (the «+N» chip). */
  others: number;
  /** The app says the decisive sound is allowed at the decisive hour. */
  alertOk: boolean;
};

export type EventRegistration = EventReading & { activityId: string; token: string; androidToken?: string; androidDeviceHash?: string };

const TOKEN = /^[a-f0-9]{16,200}$/;
const ACTIVITY = /^[A-Za-z0-9-]{8,64}$/;
const SCHEDULE = /^\d{10}-\d{10}(,\d{10}-\d{10}){0,23}$/;

const wholeNumber = (value: unknown, min: number, max: number): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^-?\d{1,16}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
};
const flag = (value: unknown): boolean | null =>
  value === '1' || value === 1 || value === true ? true : value === '0' || value === 0 || value === false ? false : null;

export const templateById = (id: unknown): Template | undefined => TEMPLATES.find((t) => t.id === id);

/** Index of the decisive step: the one at minute 0 of the template, which is the event itself. */
export const decisiveIndex = (template: Template): number => template.steps.findIndex((s) => s.at === 0);

export function parseSchedule(text: unknown): Array<[number, number]> | null {
  if (typeof text !== 'string' || !SCHEDULE.test(text)) return null;
  return text.split(',').map((pair) => {
    const [s, e] = pair.split('-');
    return [Number(s) * 1000, Number(e) * 1000] as [number, number];
  });
}

export const scheduleText = (steps: Array<[number, number]>): string => steps.map(([s, e]) => `${Math.round(s / 1000)}-${Math.round(e / 1000)}`).join(',');

/** The registration the app posts. Anything else is refused as a whole: nothing partial is stored. */
export function parseEventRegistration(body: unknown, now: number): EventRegistration | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const token = typeof b.token === 'string' ? b.token.toLowerCase() : '';
  const androidToken = typeof b.androidToken === 'string' ? b.androidToken.trim() : '';
  const androidDeviceKey = typeof b.androidDeviceKey === 'string' ? b.androidDeviceKey.trim() : '';
  const activityId = typeof b.activityId === 'string' ? b.activityId : '';
  const validAndroid = androidToken.length >= 80 && androidToken.length <= 4096 && /^[A-Za-z0-9_:-]+$/.test(androidToken)
    && /^[a-f0-9]{48,128}$/.test(androidDeviceKey);
  if ((!TOKEN.test(token) && !validAndroid) || (androidToken && !validAndroid) || !ACTIVITY.test(activityId)) return null;
  const template = templateById(b.templateId);
  const steps = parseSchedule(b.schedule);
  if (!template || !steps || steps.length !== template.steps.length) return null;
  for (let i = 0; i < steps.length; i++) {
    const [s, e] = steps[i]!;
    if (!(s < e) || e - s > 6 * 3_600_000) return null;
    if (i > 0 && s < steps[i - 1]![0]) return null; // steps keep their order whatever the delays
  }
  const first = steps[0]![0];
  const last = Math.max(...steps.map(([, e]) => e));
  if (first < now - EVENTDAY_MAX_AGE_MS || first > now + EVENTDAY_PIN_WINDOW_MS || last - first > 20 * 3_600_000) return null;
  const delayMin = wholeNumber(b.delayMin, -240, 600);
  const others = wholeNumber(b.others, 0, 9);
  const emergency = flag(b.emergency);
  const arabic = flag(b.arabic);
  const alertOk = flag(b.alertOk);
  if (delayMin === null || others === null || emergency === null || arabic === null || alertOk === null) return null;
  return { activityId, token: TOKEN.test(token) ? token : '', ...(validAndroid ? { androidToken, androidDeviceHash: createHash('sha256').update(androidDeviceKey).digest('hex') } : {}),
    templateId: template.id, steps, delayMin, emergency, arabic, others, alertOk };
}

export const eventCardId = (activityId: string): string => createHash('sha256').update(`eventday:${activityId}`).digest('hex');

export type EventEvaluation = {
  phase: EventPhase;
  /** The current step while running; the next one before and between; the last one when done. */
  index: number;
  count: number;
  /** What the countdown counts to; null when done. */
  targetMs: number | null;
  sinceMs: number;
  untilMs: number;
  /** When the state changes next (the wake-up to book); null when done. */
  nextAtMs: number | null;
};

/** The same rule as `statusAt` in src/shared/tools/live.ts, over the stored times. */
export function evaluate(steps: Array<[number, number]>, now: number): EventEvaluation {
  const count = steps.length;
  const sinceMs = steps[0]![0];
  const untilMs = Math.max(...steps.map(([, e]) => e));
  const done = (): EventEvaluation => ({ phase: 'done', index: count - 1, count, targetMs: null, sinceMs, untilMs, nextAtMs: null });
  if (now >= untilMs) return done();
  const current = steps.findIndex(([s, e]) => s <= now && now < e);
  if (current >= 0) {
    const end = steps[current]![1];
    return { phase: 'running', index: current, count, targetMs: end, sinceMs, untilMs, nextAtMs: end };
  }
  const next = steps.findIndex(([s]) => s > now);
  if (next < 0) return done();
  const start = steps[next]![0];
  return { phase: now < sinceMs ? 'before' : 'between', index: next, count, targetMs: start, sinceMs, untilMs, nextAtMs: start };
}

const sec2001 = (ms: number) => ms / 1000 - SECONDS_2001;

/** `WijahaMomentState` as Swift decodes it. `target` is left out when there is none. */
export function eventContentState(reading: EventReading, ev: EventEvaluation) {
  return {
    phase: ev.phase,
    index: ev.index,
    count: ev.count,
    ...(ev.targetMs === null ? {} : { target: sec2001(ev.targetMs) }),
    since: sec2001(ev.sinceMs),
    until: sec2001(ev.untilMs),
    delayMin: reading.delayMin,
    emergency: reading.emergency,
    others: reading.others,
    arabic: reading.arabic,
  };
}

/**
 * The decisive words, fallback form: generic, no step, no template. Used only when the step numbers are unknown.
 * Since 2026-12-19 the alert says «the event started | step 1 of N» (see `alertWordsFor`): numbers only, never a step title,
 * a guest, a template or a name.
 */
export const ALERT_WORDS = {
  ar: { title: 'وجاهة', body: 'حان موعد بدء الفعالية' },
  en: { title: 'WIJAHA', body: 'It is time: the event starts now' },
} as const;

/** «🎬 بدأت الفعالية | الخطوة 1 من N»: the words plus the step number and the step count, nothing from the sheet's content. */
export function alertWordsFor(arabic: boolean, ev: Pick<EventEvaluation, 'index' | 'count'>): { title: string; body: string } {
  const fallback = arabic ? ALERT_WORDS.ar : ALERT_WORDS.en;
  const step = Math.round(Number(ev.index)) + 1, count = Math.round(Number(ev.count));
  if (!Number.isFinite(step) || !Number.isFinite(count) || step < 1 || count < step || count > 999) return { ...fallback };
  return arabic
    ? { title: '🎬 بدأت الفعالية', body: `الخطوة ${step} من ${count}` }
    : { title: '🎬 The event has started', body: `Step ${step} of ${count}` };
}

/**
 * A silent update (priority 5): no alert, no sound. `stale-date` makes the card say «old» instead of showing a number
 * that has passed, if this push is late.
 */
export function eventUpdatePayload(reading: EventReading, ev: EventEvaluation, nowSeconds: number) {
  return {
    aps: {
      timestamp: nowSeconds,
      event: 'update' as const,
      'content-state': eventContentState(reading, ev),
      ...(ev.targetMs === null ? {} : { 'stale-date': Math.floor((ev.targetMs + EVENTDAY_STALE_GRACE_MS) / 1000) }),
    },
  };
}

/** The one decisive push (priority 10): the event starts. */
export function eventAlertPayload(reading: EventReading, ev: EventEvaluation, nowSeconds: number) {
  const words = alertWordsFor(reading.arabic, ev);
  return {
    aps: {
      ...eventUpdatePayload(reading, ev, nowSeconds).aps,
      alert: { title: words.title, body: words.body, sound: 'default' },
    },
  };
}

/** The sheet is over: the final state stays a few minutes, then the system removes it. */
export function eventEndPayload(reading: EventReading, ev: EventEvaluation, nowSeconds: number) {
  return {
    aps: {
      timestamp: nowSeconds,
      event: 'end' as const,
      'content-state': eventContentState(reading, ev),
      'dismissal-date': nowSeconds + Math.floor(EVENTDAY_LINGER_MS / 1000),
    },
  };
}

export type EventRow = EventReading & {
  id: string;
  token: string;
  androidToken?: string | null;
  androidDeviceHash?: string | null;
  revision?: number;
  /** When the state changes next; 0 once there is nothing left to push. */
  nextAt: number;
  alerted: boolean;
  createdAt: number;
  usedAt: number;
  attempts: number;
  claimUntil: number;
};

export type EventAction =
  | { kind: 'wait' }
  | { kind: 'update'; priority: 5; payload: ReturnType<typeof eventUpdatePayload>; ev: EventEvaluation }
  | { kind: 'alert'; priority: 10; payload: ReturnType<typeof eventAlertPayload>; ev: EventEvaluation }
  | { kind: 'end'; priority: 5; payload: ReturnType<typeof eventEndPayload>; ev: EventEvaluation };

/** What a wake-up does for one row at `now`: nothing yet, a silent update, the one alert, or the end. */
export function planEventRow(row: EventRow, now: number): EventAction {
  if (row.nextAt > now) return { kind: 'wait' };
  const ev = evaluate(row.steps, now);
  const seconds = Math.floor(now / 1000);
  if (ev.phase === 'done') return { kind: 'end', priority: 5, payload: eventEndPayload(row, ev, seconds), ev };
  const template = templateById(row.templateId);
  const decisive = template ? decisiveIndex(template) : -1;
  if (row.alertOk && !row.alerted && ev.phase === 'running' && ev.index === decisive && now - (row.steps[ev.index]?.[0] ?? 0) <= EVENTDAY_ALERT_WINDOW_MS) {
    return { kind: 'alert', priority: 10, payload: eventAlertPayload(row, ev, seconds), ev };
  }
  return { kind: 'update', priority: 5, payload: eventUpdatePayload(row, ev, seconds), ev };
}

/** When the first wake-up for a fresh registration is due: the next change, never in the past. */
export function firstWakeAt(steps: Array<[number, number]>, now: number): number {
  const ev = evaluate(steps, now);
  return ev.nextAtMs === null ? now + 1000 : Math.max(ev.nextAtMs, now + 1000);
}
