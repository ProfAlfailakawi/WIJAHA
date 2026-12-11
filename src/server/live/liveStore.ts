import { and, asc, count, eq, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { liveActivityCards } from '../../db/schema.ts';
import type { LiveRow } from './liveCard.ts';
import type { LiveStore } from './liveService.ts';

const toRow = (r: typeof liveActivityCards.$inferSelect): LiveRow => ({
  id: r.id, token: r.token, position: r.position, total: r.total, startedAtMs: r.startedAtMs, arabic: r.arabic,
  createdAt: r.createdAt, usedAt: r.usedAt, attempts: r.attempts, claimUntil: r.claimUntil,
});

/** The cards live in the service's own PostgreSQL. Every query is bounded: a count, a keyed write, or a LIMIT. */
export function createLiveStore(): LiveStore {
  return {
    async count() {
      const [row] = await db.select({ n: count() }).from(liveActivityCards);
      return Number(row?.n ?? 0);
    },
    async upsert(row) {
      await db.insert(liveActivityCards).values(row).onConflictDoUpdate({
        target: liveActivityCards.id,
        // A new reading is a use: it keeps the card's first `createdAt` and resets the failure count and the claim.
        set: {
          token: row.token, position: row.position, total: row.total, startedAtMs: row.startedAtMs, arabic: row.arabic,
          usedAt: row.usedAt, attempts: 0, claimUntil: 0,
        },
      });
    },
    async removeIfToken(id, token) {
      const gone = await db.delete(liveActivityCards).where(and(eq(liveActivityCards.id, id), eq(liveActivityCards.token, token))).returning({ id: liveActivityCards.id });
      return gone.length > 0;
    },
    async removeMany(ids) {
      if (ids.length) await db.delete(liveActivityCards).where(inArray(liveActivityCards.id, ids));
    },
    async due(usedBefore, createdBefore, limit) {
      const rows = await db.select().from(liveActivityCards)
        .where(or(lte(liveActivityCards.usedAt, usedBefore), lte(liveActivityCards.createdAt, createdBefore)))
        .orderBy(asc(liveActivityCards.usedAt)).limit(limit);
      return rows.map(toRow);
    },
    async claim(id, now, until) {
      const claimed = await db.update(liveActivityCards).set({ claimUntil: until })
        .where(and(eq(liveActivityCards.id, id), lte(liveActivityCards.claimUntil, now))).returning({ id: liveActivityCards.id });
      return claimed.length > 0;
    },
    async release(id, attempts) {
      await db.update(liveActivityCards).set({ claimUntil: 0, attempts }).where(eq(liveActivityCards.id, id));
    },
    async oldestUsedAt() {
      const [row] = await db.select({ at: sql<number | null>`min(${liveActivityCards.usedAt})` }).from(liveActivityCards);
      return row?.at === null || row?.at === undefined ? null : Number(row.at);
    },
    async purgeOlderThan(createdBefore) {
      await db.delete(liveActivityCards).where(lte(liveActivityCards.createdAt, createdBefore));
    },
  };
}
