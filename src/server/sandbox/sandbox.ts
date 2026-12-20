import crypto from 'node:crypto';
import { and, eq, inArray, like, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  competencyScores,
  exportsLog,
  feedback,
  memberships,
  orgs,
  projects,
  projectVersions,
  queries,
  simulationRuns,
  users,
  usageCounters,
} from '../../db/schema.ts';
import { analyzeIntentAndContextPure, executeWijahaPipeline } from '../ai/pipeline.ts';
import { retrieveHybridRules } from '../knowledge/retrieval.ts';
import type { WijahaResult } from '../../shared/types.ts';

/**
 * «جرّب بدون حساب»: an isolated demo workspace made for one visitor.
 *
 * - Own user (uid `demo:sbx_…`), own organization (id `sbx_…`) and sample projects with invented data.
 * - Nothing is shared between visitors and no real person's data is reachable (tenant isolation applies as for any
 *   account; invitations, billing and service requests stay blocked for every `demo:` uid, see server.ts).
 * - AI use is capped small (see sandboxEntitlementCaps) and everything is deleted after SANDBOX_DATA_HOURS.
 */
import {
  SANDBOX_AI_QUESTIONS,
  SANDBOX_DATA_HOURS,
  SANDBOX_MAX_ACTIVE,
  SANDBOX_MAX_PROJECTS,
  SANDBOX_ORG_PREFIX,
  SANDBOX_SESSION_HOURS,
  SANDBOX_UID_PREFIX,
} from './caps.ts';

export * from './caps.ts';

const SAMPLE_QUESTIONS_AR = [
  'استقبال وفد وزاري من بولندا في الكويت ويوم واحد للزيارة',
  'ترتيب عشاء رسمي لثمانية ضيوف مع سفير',
];

const templateCache = new Map<string, WijahaResult>();

async function buildSampleResult(question: string): Promise<WijahaResult | null> {
  const cached = templateCache.get(question);
  if (cached) return structuredClone(cached);
  try {
    const entities = analyzeIntentAndContextPure(question);
    const retrievedRules = await retrieveHybridRules({
      query: question,
      locale: 'ar',
      intent: entities.intent,
      countryIso: entities.countryIso,
      contextType: entities.venueType,
      topK: 10,
    });
    const result = await executeWijahaPipeline({
      rawQuery: question,
      locale: 'ar',
      retrievedRules,
      entities,
      skipLlm: true,
    });
    templateCache.set(question, structuredClone(result));
    return result;
  } catch (error) {
    console.warn('sandbox sample project skipped:', error instanceof Error ? error.message : 'unknown');
    return null;
  }
}

export interface SandboxHandle {
  uid: string;
  orgId: string;
}

export async function countActiveSandboxes(): Promise<number> {
  const rows = await db.execute(sql`select count(*)::int as n from users where uid like 'demo:sbx_%' and uid !~ '_m[0-9]+$'`);
  return Number((rows.rows[0] as { n?: number } | undefined)?.n ?? 0);
}

export async function createSandbox(): Promise<SandboxHandle> {
  const tag = crypto.randomBytes(8).toString('hex');
  const uid = `${SANDBOX_UID_PREFIX}${tag}`;
  const orgId = `${SANDBOX_ORG_PREFIX}${tag}`;
  const expiresAt = new Date(Date.now() + SANDBOX_DATA_HOURS * 3600_000).toISOString();

  await db.insert(users).values({
    uid,
    email: `${tag}@sandbox.wijaha.invalid`,
    name: 'زائر تجريبي',
    platformRole: 'user',
  });
  await db.insert(orgs).values({
    id: orgId,
    name: 'مؤسسة تجريبية',
    nameEn: 'Demo organization',
    planId: 'team',
    isPersonal: false,
    settings: { sandbox: true, expiresAt },
  });
  await db.insert(memberships).values({ userUid: uid, orgId, role: 'org_owner' });

  // Two invented colleagues so the organization page is not empty (no real people, no real email).
  const colleagues = [
    { uid: `${uid}_m1`, name: 'منى العتيبي (مثال)', role: 'org_admin' },
    { uid: `${uid}_m2`, name: 'سالم الراشد (مثال)', role: 'member' },
  ];
  for (const c of colleagues) {
    await db.insert(users).values({ uid: c.uid, email: `${c.uid.slice(SANDBOX_UID_PREFIX.length - 4)}@sandbox.wijaha.invalid`, name: c.name, platformRole: 'user' });
    await db.insert(memberships).values({ userUid: c.uid, orgId, role: c.role });
  }

  // Sample projects built from the verified rules only (no model call, no cost).
  for (const question of SAMPLE_QUESTIONS_AR) {
    const payload = await buildSampleResult(question);
    if (!payload) continue;
    const projectId = `prj_${crypto.randomUUID().slice(0, 12)}`;
    const versionId = `ver_${crypto.randomUUID().slice(0, 12)}`;
    payload.id = `res_${crypto.randomUUID()}`;
    await db.insert(projects).values({
      id: projectId,
      ownerUid: uid,
      orgId,
      title: `${payload.title} (مثال)`,
      intent: payload.intent,
      currentVersionId: versionId,
      visibility: 'org',
    });
    await db.insert(projectVersions).values({
      id: versionId,
      projectId,
      versionNumber: 1,
      payload: payload as unknown as Record<string, unknown>,
      changeSummary: 'مثال جاهز للتجربة',
      diffSummary: [],
      authorUid: uid,
    });
  }
  return { uid, orgId };
}

/** Deletes sandboxes older than SANDBOX_DATA_HOURS together with everything they made. */
export async function purgeExpiredSandboxes(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - SANDBOX_DATA_HOURS * 3600_000);
  const due = await db
    .select({ uid: users.uid })
    .from(users)
    .where(and(like(users.uid, `${SANDBOX_UID_PREFIX}%`), lt(users.createdAt, cutoff)));
  // Colleagues are removed with their owner; selecting every sandbox user keeps this simple and idempotent.
  const uids = due.map((d) => d.uid);
  if (uids.length === 0) return 0;
  const orgIds = uids.filter((u) => !/_m\d+$/.test(u)).map((u) => `${SANDBOX_ORG_PREFIX}${u.slice(SANDBOX_UID_PREFIX.length)}`);
  await db.transaction(async (tx) => {
    await tx.delete(queries).where(inArray(queries.userUid, uids)); // results cascade
    await tx.delete(feedback).where(inArray(feedback.userUid, uids));
    await tx.delete(simulationRuns).where(inArray(simulationRuns.userUid, uids));
    await tx.delete(competencyScores).where(inArray(competencyScores.userUid, uids));
    await tx.delete(exportsLog).where(inArray(exportsLog.userUid, uids));
    if (orgIds.length) {
      await tx.delete(usageCounters).where(inArray(usageCounters.orgId, orgIds));
      await tx.delete(orgs).where(inArray(orgs.id, orgIds));
    }
    await tx.delete(users).where(inArray(users.uid, uids));
  });
  return uids.length;
}

const LEGACY_DEMO_UIDS = ['demo:admin', 'demo:yousef', 'demo:sara', 'demo:fahad', 'demo:noura'];
const LEGACY_DEMO_ORGS = ['org_alpha', 'org_beta', 'personal_demo_noura', 'personal_demo_admin', 'personal_demo_yousef'];

/** The old shared preview accounts are gone for good: their rows and any open session of theirs are removed. */
export async function removeLegacyDemoAccounts(): Promise<number> {
  const existing = await db.select({ uid: users.uid }).from(users).where(inArray(users.uid, LEGACY_DEMO_UIDS));
  if (existing.length === 0) {
    await db.delete(orgs).where(inArray(orgs.id, LEGACY_DEMO_ORGS));
    return 0;
  }
  await db.transaction(async (tx) => {
    await tx.delete(queries).where(inArray(queries.userUid, LEGACY_DEMO_UIDS));
    await tx.delete(feedback).where(inArray(feedback.userUid, LEGACY_DEMO_UIDS));
    await tx.delete(simulationRuns).where(inArray(simulationRuns.userUid, LEGACY_DEMO_UIDS));
    await tx.delete(orgs).where(inArray(orgs.id, LEGACY_DEMO_ORGS));
    await tx.delete(users).where(inArray(users.uid, LEGACY_DEMO_UIDS)); // sessions and memberships cascade
  });
  return existing.length;
}

export function scheduleSandboxHousekeeping(intervalMs = 30 * 60_000): void {
  const run = () => {
    purgeExpiredSandboxes()
      .then((n) => {
        if (n) console.log(`sandbox purge: removed ${n} expired demo user(s)`);
      })
      .catch((error) => console.error('sandbox purge failed:', error));
  };
  removeLegacyDemoAccounts()
    .then((n) => {
      if (n) console.log(`removed ${n} legacy shared demo account(s)`);
    })
    .catch((error) => console.error('legacy demo removal failed:', error));
  setTimeout(run, 90_000).unref?.();
  setInterval(run, intervalMs).unref?.();
}
