/**
 * Register, unregister and the clean-up wake-up for the simulation Live Activity. The store, the APNs sender and the
 * booker are injected, so the tests run all of it without a database or a network.
 *
 * Rules (each has a test):
 * - A registration books its own wake-up (the cheap way to have the clean-up happen): nothing else needs to.
 * - Registering never waits for a push; the booking is bounded to a few seconds and its failure changes nothing.
 * - A wake-up reads a bounded batch, sends in parallel with a cap, and books the next wake-up from one aggregate
 *   query. A failed send, a failed read and a failed booking each still book a fallback wake-up.
 * - Every use of a card (registration of a new reading) bumps `usedAt`: a card is "abandoned" only by real inactivity.
 */
import {
  cardId,
  endPayload,
  fallbackWakeAt,
  LIVE_MAX_ATTEMPTS,
  LIVE_MAX_CARDS,
  LIVE_MAX_AGE_MS,
  LIVE_ABANDON_AFTER_MS,
  LIVE_WAKE_BATCH,
  LIVE_WAKE_SLOT_MS,
  nextWakeAt,
  planWake,
  type LiveRegistration,
  type LiveRow,
} from './liveCard.ts';
import {
  eventCardId,
  EVENTDAY_MAX_AGE_MS,
  EVENTDAY_MAX_ATTEMPTS,
  EVENTDAY_MAX_CARDS,
  EVENTDAY_WAKE_BATCH,
  firstWakeAt,
  planEventRow,
  type EventRegistration,
  type EventRow,
} from './eventDay.ts';
import type { ApnsSender } from './apns.ts';
import type { FcmSender } from './fcm.ts';
import { eventDayFcmData } from './fcm.ts';
import type { WakeBooker } from './cloudTasks.ts';

/**
 * The event-day cards (eventDay.ts). Same shape as `LiveStore`: bounded reads, a claim before every send.
 * `upsert` keeps the row's `createdAt` and `alerted` (a card that already made its one sound never makes another).
 */
export interface EventDayStore {
  count(): Promise<number>;
  upsert(row: EventRow): Promise<void>;
  removeIfToken(id: string, token: string): Promise<boolean>;
  removeIfDeviceHash(id: string, deviceHash: string): Promise<boolean>;
  removeMany(ids: string[]): Promise<void>;
  /** Rows whose `nextAt` has come (and is not 0), or that were created before `createdBefore`; oldest `nextAt` first. */
  due(nextBefore: number, createdBefore: number, limit: number): Promise<EventRow[]>;
  claim(id: string, now: number, until: number): Promise<boolean>;
  /** After a successful update push: the next time, and that the one sound was made when it was. */
  advance(id: string, nextAt: number, alerted: boolean, revision?: number): Promise<void>;
  release(id: string, attempts: number): Promise<void>;
  /** The earliest `nextAt` of any row still waiting for a push; null when none. */
  earliestNextAt(): Promise<number | null>;
  purgeOlderThan(createdBefore: number): Promise<void>;
}

export interface LiveStore {
  count(): Promise<number>;
  upsert(row: LiveRow): Promise<void>;
  /** Deletes the card only when the token matches; resolves whether anything was deleted. */
  removeIfToken(id: string, token: string): Promise<boolean>;
  removeMany(ids: string[]): Promise<void>;
  /** Rows used before `usedBefore` or created before `createdBefore`, oldest first, at most `limit`. */
  due(usedBefore: number, createdBefore: number, limit: number): Promise<LiveRow[]>;
  /** Claims a row for sending: true only for the caller that set the claim. */
  claim(id: string, now: number, until: number): Promise<boolean>;
  release(id: string, attempts: number): Promise<void>;
  oldestUsedAt(): Promise<number | null>;
  purgeOlderThan(createdBefore: number): Promise<void>;
}

export type LiveDeps = {
  store: LiveStore;
  /** Optional: without it the event-day card is not served (register answers `idle`). */
  eventDay?: EventDayStore;
  apns: ApnsSender;
  fcm?: FcmSender;
  booker: WakeBooker;
  now?: () => number;
  /** Bounds the booking inside a registration request. */
  bookingBudgetMs?: number;
  warn?: (line: string) => void;
};

/** `idle`: pushes or wake-ups are not set up, so there is nothing a stored token could be used for. */
export type RegisterResult = 'ok' | 'full' | 'idle';

const withBudget = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve(fallback); });
  });

/** A wake-up time on the 5-minute grid. */
const slotAfter = (ms: number) => Math.ceil(ms / LIVE_WAKE_SLOT_MS) * LIVE_WAKE_SLOT_MS;

export function createLiveService(deps: LiveDeps) {
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? ((line: string) => console.warn(line));
  const bookingBudgetMs = deps.bookingBudgetMs ?? 3000;

  async function register(input: LiveRegistration): Promise<RegisterResult> {
    if (!deps.apns.configured() || !deps.booker.configured()) return 'idle';
    const id = cardId(input.activityId);
    const t = now();
    if ((await deps.store.count()) >= LIVE_MAX_CARDS) {
      // Old rows are certainly gone from the Lock Screen; make room before refusing anyone.
      await deps.store.purgeOlderThan(t - LIVE_MAX_AGE_MS);
      if ((await deps.store.count()) >= LIVE_MAX_CARDS) return 'full';
    }
    await deps.store.upsert({
      id, token: input.token, position: input.position, total: input.total, startedAtMs: input.startedAtMs,
      arabic: input.arabic, createdAt: t, usedAt: t, attempts: 0, claimUntil: 0,
    });
    // The wake-up that ends this card if it is left alone; bounded, and its failure never fails the registration.
    await withBudget(deps.booker.book(slotAfter(t + LIVE_ABANDON_AFTER_MS)), bookingBudgetMs, false);
    return 'ok';
  }

  /** Idempotent: an unknown card, or one whose token differs, is simply not there. */
  async function unregister(activityId: string, token: string): Promise<void> {
    await deps.store.removeIfToken(cardId(activityId), token);
  }

  /** One clean-up run: ends abandoned cards, forgets the dead, books the next wake-up. Throws only when nothing could be read. */
  async function wake(): Promise<{ ended: number; dropped: number; failed: number; next: number | null }> {
    const t = now();
    let next: number | null = null;
    try {
      const rows = await deps.store.due(t - LIVE_ABANDON_AFTER_MS, t - LIVE_MAX_AGE_MS, LIVE_WAKE_BATCH);
      const plan = planWake(rows, t);
      if (plan.expired.length) await deps.store.removeMany(plan.expired);
      let ended = 0;
      let failed = 0;
      const dropped = plan.expired.length;
      const toDrop: string[] = [];
      const send = async (row: LiveRow) => {
        if (!(await deps.store.claim(row.id, t, t + 60_000))) return;
        const result = await deps.apns.send(row.token, endPayload(row, Math.floor(t / 1000)), 5);
        if (result.sent || result.dead) {
          toDrop.push(row.id);
          if (result.sent) ended += 1;
          return;
        }
        // Not configured is not a failure of the card: it stays for a run that can send.
        if (result.reason === 'APNS_NOT_CONFIGURED') { await deps.store.release(row.id, row.attempts); return; }
        failed += 1;
        const attempts = row.attempts + 1;
        if (attempts >= LIVE_MAX_ATTEMPTS) toDrop.push(row.id);
        else await deps.store.release(row.id, attempts);
        warn(`[LiveActivity] end push failed: ${result.reason}`);
      };
      // At most eight in flight.
      for (let i = 0; i < plan.end.length; i += 8) await Promise.all(plan.end.slice(i, i + 8).map(send));
      if (toDrop.length) await deps.store.removeMany(toDrop);
      next = nextWakeAt(await deps.store.oldestUsedAt(), now());
      if (failed > 0 && deps.apns.configured()) next = Math.min(next ?? Infinity, fallbackWakeAt(now()));
      // The event-day cards move at their own step boundaries, so the next wake-up is the earlier of the two.
      // Its own try: an event-day failure (a missing table, say) must never break the practice-card chain or answer 503.
      try {
        const event = await wakeEventDays(t);
        if (event.next !== null) next = Math.min(next ?? Infinity, event.next);
      } catch (error) {
        warn(`[LiveActivity] event-day wake failed: ${error instanceof Error ? error.message : String(error)}`);
        next = Math.min(next ?? Infinity, fallbackWakeAt(now()));
      }
      if (next !== null && deps.booker.configured() && !(await deps.booker.book(next))) await deps.booker.book(fallbackWakeAt(now()));
      return { ended, dropped: dropped + toDrop.length - ended, failed, next };
    } catch (error) {
      // The read or a write failed: nothing is known, so book a fallback and let the caller report the failure.
      if (deps.booker.configured()) await withBudget(deps.booker.book(fallbackWakeAt(now())), bookingBudgetMs, false);
      throw error;
    }
  }


  // -------------------------------------------------------------------------------------------------------------------
  // The event-day card
  // -------------------------------------------------------------------------------------------------------------------

  async function registerEventDay(input: EventRegistration): Promise<RegisterResult> {
    const store = deps.eventDay;
    if (!store || !deps.booker.configured()) return 'idle';
    const apnsReady = Boolean(input.token) && deps.apns.configured();
    const fcmReady = Boolean(input.androidToken) && deps.fcm?.configured() === true;
    if (!apnsReady && !fcmReady) return 'idle';
    const id = eventCardId(input.activityId);
    const t = now();
    if ((await store.count()) >= EVENTDAY_MAX_CARDS) {
      await store.purgeOlderThan(t - EVENTDAY_MAX_AGE_MS);
      if ((await store.count()) >= EVENTDAY_MAX_CARDS) return 'full';
    }
    const nextAt = firstWakeAt(input.steps, t);
    await store.upsert({
      id, token: apnsReady ? input.token : '', templateId: input.templateId, steps: input.steps, delayMin: input.delayMin,
      androidToken: fcmReady ? input.androidToken ?? null : null, androidDeviceHash: fcmReady ? input.androidDeviceHash ?? null : null, revision: 0,
      emergency: input.emergency, arabic: input.arabic, others: input.others, alertOk: input.alertOk,
      nextAt, alerted: false, createdAt: t, usedAt: t, attempts: 0, claimUntil: 0,
    });
    // The wake-up that moves this card at the next step boundary; bounded, and its failure never fails the registration.
    await withBudget(deps.booker.book(nextAt), bookingBudgetMs, false);
    return 'ok';
  }

  async function unregisterEventDay(activityId: string, token: string): Promise<void> {
    await deps.eventDay?.removeIfToken(eventCardId(activityId), token);
  }

  async function unregisterAndroidEventDay(activityId: string, deviceHash: string): Promise<void> {
    await deps.eventDay?.removeIfDeviceHash(eventCardId(activityId), deviceHash);
  }

  /** The event-day half of a wake-up: pushes what is due, and answers when the next wake-up is needed (null: none). */
  async function wakeEventDays(t: number): Promise<{ pushed: number; ended: number; failed: number; next: number | null }> {
    const store = deps.eventDay;
    if (!store) return { pushed: 0, ended: 0, failed: 0, next: null };
    const rows = await store.due(t, t - EVENTDAY_MAX_AGE_MS, EVENTDAY_WAKE_BATCH);
    const expired = rows.filter((r) => t - r.createdAt >= EVENTDAY_MAX_AGE_MS).map((r) => r.id);
    if (expired.length) await store.removeMany(expired);
    const gone = new Set(expired);
    let pushed = 0;
    let ended = 0;
    let failed = 0;
    // A row that could not be served now (failed, claimed by another instance, no key) waits for a real back-off, never 1 s.
    let backoff = 0;
    const drop: string[] = [];
    const send = async (row: EventRow) => {
      if (gone.has(row.id)) return;
      if (row.claimUntil > t) { backoff = Math.max(backoff, 30_000); return; }
      const action = planEventRow(row, t);
      if (action.kind === 'wait') return;
      if (!(await store.claim(row.id, t, t + 60_000))) { backoff = Math.max(backoff, 30_000); return; }
      const apns = row.token ? await deps.apns.send(row.token, action.payload, action.priority) : { sent: false, reason: 'APNS_NOT_CONFIGURED' };
      const nextRevision = (row.revision ?? 0) + 1;
      const fcmData = deps.fcm && row.androidToken ? eventDayFcmData(row, action, nextRevision, t + 15 * 60_000) : null;
      const fcm = fcmData && deps.fcm ? await deps.fcm.send(row.androidToken!, fcmData, action.priority === 10) : { sent: false, reason: 'FCM_NOT_CONFIGURED' };
      const sent = apns.sent || fcm.sent;
      const dead = (!row.token || apns.dead) && (!row.androidToken || fcm.dead);
      if (sent || dead) {
        if (!sent || action.kind === 'end') {
          drop.push(row.id);
          if (sent && action.kind === 'end') ended += 1;
          return;
        }
        pushed += 1;
        await store.advance(row.id, action.ev.nextAtMs ?? 0, row.alerted || action.kind === 'alert', nextRevision);
        return;
      }
      if (apns.reason === 'APNS_NOT_CONFIGURED' && fcm.reason === 'FCM_NOT_CONFIGURED') { await store.release(row.id, row.attempts); backoff = Math.max(backoff, 300_000); return; }
      failed += 1;
      backoff = Math.max(backoff, 30_000);
      const attempts = row.attempts + 1;
      if (attempts >= EVENTDAY_MAX_ATTEMPTS) drop.push(row.id);
      else await store.release(row.id, attempts);
      warn(`[LiveActivity] event-day push failed: ${apns.reason || fcm.reason}`);
    };
    for (let i = 0; i < rows.length; i += 8) await Promise.all(rows.slice(i, i + 8).map(send));
    if (drop.length) await store.removeMany(drop);
    let next = await store.earliestNextAt();
    if (next !== null) next = Math.max(next, now() + 1000);
    // The earliest stored time may be the very row that just failed (in the past): it is retried after the back-off.
    if (backoff > 0) next = Math.max(next ?? 0, now() + backoff);
    return { pushed, ended, failed, next };
  }

  return { register, unregister, wake, registerEventDay, unregisterEventDay, unregisterAndroidEventDay };
}

export type LiveService = ReturnType<typeof createLiveService>;
