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
import type { ApnsSender } from './apns.ts';
import type { WakeBooker } from './cloudTasks.ts';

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
  apns: ApnsSender;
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
      if (next !== null && deps.booker.configured() && !(await deps.booker.book(next))) await deps.booker.book(fallbackWakeAt(now()));
      return { ended, dropped: dropped + toDrop.length - ended, failed, next };
    } catch (error) {
      // The read or a write failed: nothing is known, so book a fallback and let the caller report the failure.
      if (deps.booker.configured()) await withBudget(deps.booker.book(fallbackWakeAt(now())), bookingBudgetMs, false);
      throw error;
    }
  }

  return { register, unregister, wake };
}

export type LiveService = ReturnType<typeof createLiveService>;
