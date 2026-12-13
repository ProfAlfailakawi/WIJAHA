import { and, asc, count, eq, gt, inArray, lte, min, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { liveActivityEventDay } from '../../db/schema.ts';
import { parseSchedule, scheduleText, type EventRow } from './eventDay.ts';
import type { EventDayStore } from './liveService.ts';

const toRow = (r: typeof liveActivityEventDay.$inferSelect): EventRow | null => {
  const steps = parseSchedule(r.schedule);
  if (!steps) return null;
  return {
    id: r.id, token: r.token, androidToken: r.androidToken, androidDeviceHash: r.androidDeviceHash, revision: r.revision,
    templateId: r.templateId, steps, delayMin: r.delayMin, emergency: r.emergency, arabic: r.arabic,
    others: r.others, alertOk: r.alertOk, alerted: r.alerted, nextAt: r.nextAt, createdAt: r.createdAt, usedAt: r.usedAt,
    attempts: r.attempts, claimUntil: r.claimUntil,
  };
};

/** The event-day cards live in the service's own PostgreSQL. Every query is bounded: a count, a keyed write, or a LIMIT. */
export function createEventDayStore(): EventDayStore {
  return {
    async count() {
      const [row] = await db.select({ n: count() }).from(liveActivityEventDay);
      return Number(row?.n ?? 0);
    },
    async upsert(row) {
      const values = {
        id: row.id, token: row.token, androidToken: row.androidToken ?? null, androidDeviceHash: row.androidDeviceHash ?? null, revision: row.revision ?? 0,
        templateId: row.templateId, schedule: scheduleText(row.steps), delayMin: row.delayMin,
        emergency: row.emergency, arabic: row.arabic, others: row.others, alertOk: row.alertOk, alerted: row.alerted,
        nextAt: row.nextAt, createdAt: row.createdAt, usedAt: row.usedAt, attempts: 0, claimUntil: 0,
      };
      await db.insert(liveActivityEventDay).values(values).onConflictDoUpdate({
        target: liveActivityEventDay.id,
        // A new reading keeps the first `createdAt` and `alerted` (the one sound is made once per card).
        set: {
          token: values.token, androidToken: values.androidToken, androidDeviceHash: values.androidDeviceHash, revision: values.revision,
          templateId: values.templateId, schedule: values.schedule, delayMin: values.delayMin,
          emergency: values.emergency, arabic: values.arabic, others: values.others, alertOk: values.alertOk,
          nextAt: values.nextAt, usedAt: values.usedAt, attempts: 0, claimUntil: 0,
        },
      });
    },
    async removeIfToken(id, token) {
      const gone = await db.delete(liveActivityEventDay).where(and(eq(liveActivityEventDay.id, id), eq(liveActivityEventDay.token, token))).returning({ id: liveActivityEventDay.id });
      return gone.length > 0;
    },
    async removeIfDeviceHash(id, deviceHash) {
      const gone = await db.delete(liveActivityEventDay).where(and(eq(liveActivityEventDay.id, id), eq(liveActivityEventDay.androidDeviceHash, deviceHash))).returning({ id: liveActivityEventDay.id });
      return gone.length > 0;
    },
    async removeMany(ids) {
      if (ids.length) await db.delete(liveActivityEventDay).where(inArray(liveActivityEventDay.id, ids));
    },
    async due(nextBefore, createdBefore, limit) {
      const rows = await db.select().from(liveActivityEventDay)
        .where(or(and(gt(liveActivityEventDay.nextAt, 0), lte(liveActivityEventDay.nextAt, nextBefore)), lte(liveActivityEventDay.createdAt, createdBefore)))
        .orderBy(asc(liveActivityEventDay.nextAt)).limit(limit);
      return rows.map(toRow).filter((r): r is EventRow => r !== null);
    },
    async claim(id, now, until) {
      const claimed = await db.update(liveActivityEventDay).set({ claimUntil: until })
        .where(and(eq(liveActivityEventDay.id, id), lte(liveActivityEventDay.claimUntil, now))).returning({ id: liveActivityEventDay.id });
      return claimed.length > 0;
    },
    async advance(id, nextAt, alerted, revision) {
      await db.update(liveActivityEventDay).set({ nextAt, alerted, ...(revision === undefined ? {} : { revision }), attempts: 0, claimUntil: 0 }).where(eq(liveActivityEventDay.id, id));
    },
    async release(id, attempts) {
      await db.update(liveActivityEventDay).set({ claimUntil: 0, attempts }).where(eq(liveActivityEventDay.id, id));
    },
    async earliestNextAt() {
      const [row] = await db.select({ at: min(liveActivityEventDay.nextAt) }).from(liveActivityEventDay).where(gt(liveActivityEventDay.nextAt, 0));
      return row?.at === null || row?.at === undefined ? null : Number(row.at);
    },
    async purgeOlderThan(createdBefore) {
      await db.delete(liveActivityEventDay).where(lte(liveActivityEventDay.createdAt, createdBefore));
    },
  };
}
