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
type AndroidMoment = { syncEventDay?: (body: Record<string, unknown>) => Promise<unknown>; endEventDay?: (body: Record<string, unknown>) => Promise<unknown> };

function handler(): Handler | null {
  try {
    if (typeof window === 'undefined') return null;
    const h = (window as unknown as { webkit?: { messageHandlers?: { nativeMoment?: Handler } } }).webkit?.messageHandlers?.nativeMoment;
    return h && typeof h.postMessage === 'function' ? h : null;
  } catch {
    return null;
  }
}

function androidPlugin(): AndroidMoment | null {
  try {
    const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string; Plugins?: { WijahaMoment?: AndroidMoment } } }).Capacitor;
    return cap?.getPlatform?.() === 'android' ? cap.Plugins?.WijahaMoment ?? null : null;
  } catch { return null; }
}

export function momentAvailable(): boolean {
  return handler() !== null || androidPlugin() !== null;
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
  const body = {
    kind: 'eventday', op: 'sync', runId: r.runId, arabic: r.arabic, templateId: r.templateId, schedule: scheduleText(r.steps),
    titles: r.steps.map((s) => s.title), delayMin: Math.round(r.delayMin), emergency: r.emergency, eventAt: Math.round(r.eventAt.getTime() / 1000),
  };
  const android = androidPlugin();
  if (android?.syncEventDay) { void android.syncEventDay(body).catch(() => {}); return true; }
  return post(body);
}

export function endEventDay(runId: string): boolean {
  const android = androidPlugin();
  if (android?.endEventDay) { void android.endEventDay({ runId }).catch(() => {}); return true; }
  return post({ kind: 'eventday', op: 'end', runId });
}

// ---------------------------------------------------------------------------------------------------------------------
// What the page does about the card: a pure decision, and a small memory so the page remembers it after a route change
// ---------------------------------------------------------------------------------------------------------------------

export type PinAction = { type: 'end'; runId: string } | { type: 'sync'; runId: string };

/**
 * What to post now. Leaving the page is NOT an input: the card belongs to the person's day, not to this page, so unmounting
 * never ends it. It ends on an explicit unpin (`planUnpin`), when the run changes (old run first), or in the app/server.
 */
export function planPin(i: { pinned: boolean; sentRun: string | null; runId: string; stepsRun: string; bridge: boolean; skipSync?: boolean }): PinAction[] {
  if (!i.bridge || !i.pinned || i.stepsRun !== i.runId) return [];
  const actions: PinAction[] = [];
  if (i.sentRun && i.sentRun !== i.runId) actions.push({ type: 'end', runId: i.sentRun });
  // A page that only came back to a card the app already has (same run) does not push the same sheet again.
  if (!(i.skipSync && i.sentRun === i.runId)) actions.push({ type: 'sync', runId: i.runId });
  return actions;
}

export function planUnpin(sentRun: string | null): PinAction[] {
  return sentRun ? [{ type: 'end', runId: sentRun }] : [];
}

export interface PinnedRecord {
  runId: string;
  templateId: string;
  startStr: string;
  delayTotal: number;
  /** An emergency plan is open: a yes/no, never which one. */
  emergency: boolean;
  /** The REAL sheet at epoch milliseconds (delays already applied the way the page applied them), one pair per step. */
  steps: Array<[number, number]>;
  /** When the card was first pinned; a record older than the longest a card can live is dropped. */
  pinnedAt: number;
}

/** A pinned card is never older than this (the same bound the server uses). */
export const PIN_MAX_AGE_MS = 9 * 3_600_000;

const KEY = 'wj.live.pinned';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readPinned(): PinnedRecord | null {
  try {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<PinnedRecord>;
    const stepsOk = Array.isArray(r.steps) && r.steps.length > 0 && r.steps.length <= 24
      && r.steps.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] < p[1]);
    if (typeof r.runId !== 'string' || typeof r.templateId !== 'string' || typeof r.startStr !== 'string' || typeof r.delayTotal !== 'number'
      || typeof r.emergency !== 'boolean' || typeof r.pinnedAt !== 'number' || !stepsOk) return null;
    return { runId: r.runId, templateId: r.templateId, startStr: r.startStr, delayTotal: r.delayTotal, emergency: r.emergency, steps: r.steps as Array<[number, number]>, pinnedAt: r.pinnedAt };
  } catch {
    return null;
  }
}

/** Over (the last step ended) or too old: the record no longer describes a card worth keeping. */
export function pinnedExpired(r: PinnedRecord, now: number): boolean {
  return now >= Math.max(...r.steps.map((p) => p[1])) || now - r.pinnedAt >= PIN_MAX_AGE_MS;
}

export function savePinned(r: PinnedRecord | null): void {
  try {
    const s = storage();
    if (!s) return;
    if (r) s.setItem(KEY, JSON.stringify(r));
    else s.removeItem(KEY);
  } catch {
    /* private mode: the card still works, the page just forgets it */
  }
}

/** The remembered pin, or null. An expired record is dropped here AND its run is ended in the app (the card would otherwise be orphaned). */
export function loadPinned(now = Date.now()): PinnedRecord | null {
  const r = readPinned();
  if (!r) return null;
  if (!pinnedExpired(r, now)) return r;
  for (const act of planUnpin(r.runId)) endEventDay(act.runId);
  savePinned(null);
  return null;
}

/** The record to restore for the way the page was opened: no link, or a link to the SAME run. Any other link is another event. */
export function pickSaved(rec: PinnedRecord | null, t: string | null, s: string | null): PinnedRecord | null {
  if (!rec) return null;
  if (!t && !s) return rec;
  return t === rec.templateId && s === rec.startStr ? rec : null;
}

/** The page's steps from a record: the template's own names and notes with the recorded times, or null if the template changed. */
export function stepsFromRecord<T extends object>(defs: T[], r: PinnedRecord): Array<T & { start: Date; end: Date; index: number }> | null {
  if (defs.length !== r.steps.length) return null;
  return defs.map((d, index) => ({ ...d, start: new Date(r.steps[index]![0]), end: new Date(r.steps[index]![1]), index }));
}

/** A locally controlled timer for a fixed catalogue speech slot. No speaker data is sent. */
export function syncSpeechTimer(t: import('../shared/tools/speechTimer.ts').SpeechTimer, arabic: boolean): boolean {
  return post({ kind: 'speech', op: 'sync', runId: t.runId, templateId: t.templateId, slot: t.slot,
    remaining: t.remaining, paused: t.deadline === null, deadline: t.deadline === null ? null : Math.ceil(t.deadline / 1000), arabic });
}
export function endSpeechTimer(runId: string): boolean {
  return post({ kind: 'speech', op: 'end', runId });
}
