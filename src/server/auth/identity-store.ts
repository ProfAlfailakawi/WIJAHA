import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { identityLinks } from '../../db/schema.ts';
import { isIdentityProvider, type IdentityProvider } from '../../shared/linked-sign-in.ts';
import type { IdentityLinkRecord, IdentityStore } from './identity-links.ts';

type Row = typeof identityLinks.$inferSelect;

const toRecord = (row: Row): IdentityLinkRecord | null =>
  isIdentityProvider(row.provider)
    ? {
        id: row.id,
        provider: row.provider,
        subHash: row.subHash,
        userUid: row.userUid,
        label: row.label,
        linkedAt: row.linkedAt,
        lastUsedAt: row.lastUsedAt ?? null,
      }
    : null;

/** PostgreSQL store for «حسابٌ واحد» (table identity_links). */
export const identityStore: IdentityStore = {
  async getLink(id) {
    const rows = await db.select().from(identityLinks).where(eq(identityLinks.id, id)).limit(1);
    return rows[0] ? toRecord(rows[0]) : null;
  },
  async linksFor(uid) {
    const rows = await db.select().from(identityLinks).where(eq(identityLinks.userUid, uid));
    return rows.map(toRecord).filter((row): row is IdentityLinkRecord => row !== null);
  },
  async insertLink(record) {
    // ON CONFLICT DO NOTHING covers both the primary key (identity already linked) and the
    // (user_uid, provider) unique index (account already has this provider).
    const inserted = await db
      .insert(identityLinks)
      .values({
        id: record.id,
        userUid: record.userUid,
        provider: record.provider,
        subHash: record.subHash,
        label: record.label,
        linkedAt: record.linkedAt,
        lastUsedAt: record.lastUsedAt,
      })
      .onConflictDoNothing()
      .returning({ id: identityLinks.id });
    return inserted.length ? 'inserted' : 'conflict';
  },
  async deleteLink(id) {
    const removed = await db.delete(identityLinks).where(eq(identityLinks.id, id)).returning({ id: identityLinks.id });
    return removed.length > 0;
  },
  async deleteLinksFor(uid, provider?: IdentityProvider) {
    const removed = await db
      .delete(identityLinks)
      .where(provider ? and(eq(identityLinks.userUid, uid), eq(identityLinks.provider, provider)) : eq(identityLinks.userUid, uid))
      .returning({ id: identityLinks.id });
    return removed.length;
  },
  async touch(id, at) {
    await db.update(identityLinks).set({ lastUsedAt: at }).where(eq(identityLinks.id, id));
  },
};
