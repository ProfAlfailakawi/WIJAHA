/**
 * Event day on the iPhone Lock Screen. The page tells the app (the WKScriptMessageHandler `nativeMoment`) the run sheet as times,
 * the delay, whether an emergency plan is open, and the step names in the page's language; the app draws one calm card and, for
 * the event-day card only, registers the sheet with the server so the card still moves while the app is asleep.
 * What is sent: step names from the page's own catalogue, times, a delay in minutes, a yes/no. Never a guest, a venue, a
 * title typed by the person, or which emergency is open. In a browser, on Android and on the Mac it does nothing and never throws.
 */
export interface MomentStep {
  start: Date;
  end: Date;
  title: string;
}

export interface EventDayReading {
  runId: string;
  templateId: string;
  steps: MomentStep[];
  delayMin: number;
  emergency: boolean;
  /** The start of the event itself (the one decisive moment). */
  eventAt: Date;
  arabic: boolean;
}

/** The longest a card can be pinned before the first step: the system ends a card after eight hours. */
export const PIN_WINDOW_MS = 6 * 3_600_000;

type Handler = { postMessage?: (body: unknown) => void };

function handler(): Handler | null {
  try {
    if (typeof window === 'undefined') return null;
    const h = (window as unknown as { webkit?: { messageHandlers?: { nativeMoment?: Handler } } }).webkit?.messageHandlers?.nativeMoment;
    return h && typeof h.postMessage === 'function' ? h : null;
  } catch {
    return null;
  }
}

export function momentAvailable(): boolean {
  return handler() !== null;
}

/** A page-made id for one run: letters, digits, `-`, `_`; it is never shown. */
export function runIdFor(templateId: string, startStr: string): string {
  return `ev-${templateId}-${startStr.replace(/[^0-9]/g, '')}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
}

/** True when a card makes sense: the first step is no more than six hours away and the sheet is not over. */
export function canPin(steps: MomentStep[], now: Date): boolean {
  if (steps.length === 0) return false;
  const first = Math.min(...steps.map((s) => s.start.getTime()));
  const last = Math.max(...steps.map((s) => s.end.getTime()));
  return now.getTime() >= first - PIN_WINDOW_MS && now.getTime() < last;
}

/** `s-e,s-e` in epoch seconds (the wire format the app and the server both parse). */
export function scheduleText(steps: MomentStep[]): string {
  return steps.map((s) => `${Math.round(s.start.getTime() / 1000)}-${Math.round(s.end.getTime() / 1000)}`).join(',');
}

function post(body: unknown): boolean {
  try {
    const h = handler();
    if (!h) return false;
    h.postMessage?.(body);
    return true;
  } catch {
    return false;
  }
}

export function syncEventDay(r: EventDayReading): boolean {
  if (r.steps.length === 0 || !canPin(r.steps, new Date(Date.now()))) return false;
  return post({
    kind: 'eventday', op: 'sync', runId: r.runId, arabic: r.arabic, templateId: r.templateId, schedule: scheduleText(r.steps),
    titles: r.steps.map((s) => s.title), delayMin: Math.round(r.delayMin), emergency: r.emergency, eventAt: Math.round(r.eventAt.getTime() / 1000),
  });
}

export function endEventDay(runId: string): boolean {
  return post({ kind: 'eventday', op: 'end', runId });
}
