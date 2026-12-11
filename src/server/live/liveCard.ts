/**
 * The practice-simulation Live Activity, server side (pure: no network, no database).
 *
 * The card is started and moved by the app itself while the person is inside a simulation. The server only ever does one
 * thing for it: end a card the person walked away from (a force quit leaves nothing running to end it). So it keeps, per
 * card, the push token the system gave and the last reading the app sent, and nothing else: no account, no name, no
 * answer, no score, no scenario title. A card is identified by a hash of the system's activity id.
 *
 * Contract with Swift: `WijahaLiveState` (apple/ios/App/Shared/WijahaLive.swift). Dates travel as seconds since
 * 2001-01-01, which is what Swift's default `JSONDecoder` reads. The test writes the payloads this file builds to
 * apple/NativeTests/Tests/NativeCoreTests/wijaha-live-contract.json and the Swift tests decode that file.
 */
import { createHash } from 'node:crypto';

/** The system ends a Live Activity by itself after eight hours; a row older than this is certainly gone. */
export const LIVE_MAX_AGE_MS = 9 * 60 * 60 * 1000;
/** The app marks a card stale after 30 minutes without a step (WijahaLiveRules.staleAfter); a card unused this long is ended. */
export const LIVE_ABANDON_AFTER_MS = 45 * 60 * 1000;
/** Wake-ups are booked on a 5-minute grid, so one task name covers every card due in the same slot. */
export const LIVE_WAKE_SLOT_MS = 5 * 60 * 1000;
/** Every row is a pushable address: the table stays small whatever arrives. */
export const LIVE_MAX_CARDS = 2000;
/** Rows read per wake-up; the rest is the next wake-up's (the chain books itself again). */
export const LIVE_WAKE_BATCH = 100;
/** A card whose end push failed this many times is dropped; the system ends it by itself anyway. */
export const LIVE_MAX_ATTEMPTS = 3;

const SECONDS_2001 = 978_307_200;

export type LiveReading = {
  position: number;
  total: number;
  /** Epoch milliseconds. */
  startedAtMs: number;
  arabic: boolean;
};

export type LiveRegistration = LiveReading & { activityId: string; token: string };

const TOKEN = /^[a-f0-9]{16,200}$/;
const ACTIVITY = /^[A-Za-z0-9-]{8,64}$/;

const wholeNumber = (value: unknown, min: number, max: number): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,16}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
};

/** The registration the app posts. Anything else is refused as a whole: nothing partial is stored. */
export function parseRegistration(body: unknown, now: number): LiveRegistration | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const token = typeof b.token === 'string' ? b.token.toLowerCase() : '';
  const activityId = typeof b.activityId === 'string' ? b.activityId : '';
  if (!TOKEN.test(token) || !ACTIVITY.test(activityId)) return null;
  const total = wholeNumber(b.total, 1, 200);
  const position = wholeNumber(b.position, 1, 200);
  const startedAtMs = wholeNumber(b.startedAtMs, now - LIVE_MAX_AGE_MS, now + 5 * 60 * 1000);
  const arabic = b.arabic === '1' || b.arabic === 1 || b.arabic === true ? true : b.arabic === '0' || b.arabic === 0 || b.arabic === false ? false : null;
  if (total === null || position === null || position > total || startedAtMs === null || arabic === null) return null;
  return { activityId, token, position, total, startedAtMs, arabic };
}

/** The unregister body: the system's activity id and the token the server was given for it. */
export function parseUnregistration(body: unknown): { activityId: string; token: string } | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const token = typeof b.token === 'string' ? b.token.toLowerCase() : '';
  const activityId = typeof b.activityId === 'string' ? b.activityId : '';
  return TOKEN.test(token) && ACTIVITY.test(activityId) ? { activityId, token } : null;
}

export const cardId = (activityId: string): string => createHash('sha256').update(activityId).digest('hex');

/** `WijahaLiveState` as Swift decodes it. */
export function contentState(reading: LiveReading) {
  return {
    phase: 'playing' as const,
    position: reading.position,
    total: reading.total,
    startedAt: reading.startedAtMs / 1000 - SECONDS_2001,
    arabic: reading.arabic,
  };
}

/**
 * The only push this server sends: ending a card nobody is using. Priority 5 (nothing here is urgent), no alert and no
 * sound. `dismissal-date` is now, so it leaves the Lock Screen at once instead of lingering.
 */
export function endPayload(reading: LiveReading, nowSeconds: number) {
  return {
    aps: {
      timestamp: nowSeconds,
      event: 'end' as const,
      'content-state': contentState(reading),
      'dismissal-date': nowSeconds,
    },
  };
}

export type LiveRow = LiveReading & {
  id: string;
  token: string;
  createdAt: number;
  usedAt: number;
  attempts: number;
  claimUntil: number;
};

/** What a wake-up does with the rows it was given. */
export function planWake(rows: LiveRow[], now: number): { expired: string[]; end: LiveRow[]; keep: LiveRow[] } {
  const expired: string[] = [];
  const end: LiveRow[] = [];
  const keep: LiveRow[] = [];
  for (const row of rows) {
    if (now - row.createdAt >= LIVE_MAX_AGE_MS) expired.push(row.id);
    else if (row.claimUntil > now) keep.push(row); // another run is sending this one
    else if (now - row.usedAt >= LIVE_ABANDON_AFTER_MS) end.push(row);
    else keep.push(row);
  }
  return { expired, end, keep };
}

/** The next time a wake-up has something to do: when the least recently used card becomes abandoned. */
export function nextWakeAt(oldestUsedAt: number | null, now: number): number | null {
  if (oldestUsedAt === null) return null;
  const due = Math.max(oldestUsedAt + LIVE_ABANDON_AFTER_MS, now + 60_000);
  return Math.ceil(due / LIVE_WAKE_SLOT_MS) * LIVE_WAKE_SLOT_MS;
}

/** Where the card is registered next after a failed dispatch: soon, on the grid, never in a tight loop. */
export function fallbackWakeAt(now: number): number {
  return Math.ceil((now + 5 * 60 * 1000) / LIVE_WAKE_SLOT_MS) * LIVE_WAKE_SLOT_MS;
}
