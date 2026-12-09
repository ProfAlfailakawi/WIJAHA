import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { authSessions, memberships, orgs, users } from '../../db/schema.ts';
import { getAdminAuth } from '../../lib/firebase-admin.ts';
import { hashToken, type AuthActor, type OrgRole, type PlatformRole } from './rbac.ts';

export const SESSION_COOKIE_NAME = 'wijaha_session';

export interface AuthenticatedRequest extends Request {
  actor?: AuthActor | null;
}

export async function getOrCreateUserWithWorkspace(
  uid: string,
  email: string,
  displayName?: string,
): Promise<{ user: typeof users.$inferSelect; activeOrgId: string; orgRole: OrgRole }> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const fallbackName = displayName?.trim() || cleanEmail.split('@')[0] || 'مستخدم وجاهة';

    const upserted = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        name: fallbackName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    const userRecord = upserted[0];

    const existingMemberships = await db
      .select()
      .from(memberships)
      .where(eq(memberships.userUid, userRecord.uid));

    if (existingMemberships.length > 0) {
      return {
        user: userRecord,
        activeOrgId: existingMemberships[0].orgId,
        orgRole: existingMemberships[0].role as OrgRole,
      };
    }

    const personalOrgId = `personal_${userRecord.uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    await db
      .insert(orgs)
      .values({
        id: personalOrgId,
        name: `المساحة الشخصية — ${userRecord.name}`,
        nameEn: `Personal Workspace — ${userRecord.name}`,
        planId: 'free',
        isPersonal: true,
      })
      .onConflictDoNothing();

    await db.insert(memberships).values({
      userUid: userRecord.uid,
      orgId: personalOrgId,
      role: 'org_owner',
    });

    return {
      user: userRecord,
      activeOrgId: personalOrgId,
      orgRole: 'org_owner',
    };
  } catch (error) {
    console.error('getOrCreateUserWithWorkspace failed:', error);
    throw new Error('Authentication profile synchronization failed.', { cause: error });
  }
}

export async function createSessionCookie(
  res: Response,
  userUid: string,
  activeOrgId: string,
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const sessionId = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);

  await db.insert(authSessions).values({
    id: sessionId,
    userUid,
    activeOrgId,
    expiresAt,
  });

  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000,
  });

  return rawToken;
}

/**
 * Accounts created by the email-code sign-in (uid "magic:…") are reached by Google sign-in when
 * Google vouches for the same email (email_verified). Without this, the unique email column would
 * make Google sign-in fail for them, and they would be locked out once email codes are turned off.
 * Only "magic:" accounts are linked; demo and other accounts are never taken over by email.
 */
/**
 * Owner/admin accounts by email, from the server environment only (PLATFORM_ADMIN_EMAILS, comma
 * separated; never in git, never from the client). Applied only to a Firebase token whose email
 * Google/Firebase verified (Google sign-in or email link), so the first verified sign-in of a listed
 * email becomes platform_admin even if the account does not exist yet.
 */
export function isAllowlistedAdmin(email: string | undefined, emailVerified: boolean): boolean {
  if (!email || !emailVerified) return false;
  const list = (process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export async function resolveLinkedUid(
  firebaseUid: string,
  email: string | undefined,
  emailVerified: boolean,
): Promise<string> {
  if (!email || !emailVerified) return firebaseUid;
  const rows = await db
    .select({ uid: users.uid })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  const existing = rows[0]?.uid;
  if (existing && existing !== firebaseUid && existing.startsWith('magic:')) return existing;
  return firebaseUid;
}

export async function resolveActorFromRequest(req: Request): Promise<AuthActor | null> {
  try {
    // 1. Check Firebase Bearer token first if provided (checkRevoked = true, reject unverified password tokens — B6)
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const idToken = authHeader.slice(7).trim();
      if (idToken) {
        const decoded = await getAdminAuth().verifyIdToken(idToken, true);
        const providerId = decoded.firebase?.sign_in_provider;
        if (providerId === 'password' && decoded.email_verified !== true) {
          return null;
        }
        const synced = await getOrCreateUserWithWorkspace(
          await resolveLinkedUid(decoded.uid, decoded.email, decoded.email_verified === true),
          decoded.email || `${decoded.uid}@firebase.user`,
          decoded.name,
        );
        if (synced.user.deletedAt) return null;
        if (isAllowlistedAdmin(decoded.email, decoded.email_verified === true) && synced.user.platformRole !== 'platform_admin') {
          const [promoted] = await db
            .update(users)
            .set({ platformRole: 'platform_admin', updatedAt: new Date() })
            .where(eq(users.uid, synced.user.uid))
            .returning();
          if (promoted) synced.user = promoted;
        }
        return {
          uid: synced.user.uid,
          email: synced.user.email,
          name: synced.user.name,
          platformRole: synced.user.platformRole as PlatformRole,
          activeOrgId: synced.activeOrgId,
          orgRole: synced.orgRole,
          expertSuggestionsEnabled: synced.user.expertSuggestionsEnabled,
          mfaVerified: synced.user.mfaVerified,
        };
      }
    }

    // 2. Check HttpOnly session cookie
    const rawCookie = (req as Request & { cookies?: Record<string, string> }).cookies?.[
      SESSION_COOKIE_NAME
    ];
    if (!rawCookie) return null;

    const sessionId = hashToken(rawCookie);
    const sessionRows = await db
      .select()
      .from(authSessions)
      .where(and(eq(authSessions.id, sessionId), gt(authSessions.expiresAt, new Date())))
      .limit(1);

    if (sessionRows.length === 0) return null;
    const sess = sessionRows[0];

    const userRows = await db
      .select()
      .from(users)
      .where(and(eq(users.uid, sess.userUid), isNull(users.deletedAt)))
      .limit(1);
    if (userRows.length === 0) return null;
    const u = userRows[0];

    const memRows = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userUid, u.uid), eq(memberships.orgId, sess.activeOrgId)))
      .limit(1);

    let effectiveOrgId = sess.activeOrgId;
    let orgRole: OrgRole | null = (memRows[0]?.role as OrgRole | undefined) ?? null;

    if (!orgRole) {
      // Membership was revoked or does not exist — never default to 'member' (B4).
      // Rebind session to another valid membership (e.g. personal workspace) if available, otherwise keep orgRole = null.
      const fallbackMems = await db
        .select()
        .from(memberships)
        .where(eq(memberships.userUid, u.uid))
        .limit(1);

      if (fallbackMems.length > 0) {
        effectiveOrgId = fallbackMems[0].orgId;
        orgRole = fallbackMems[0].role as OrgRole;
        await db
          .update(authSessions)
          .set({ activeOrgId: effectiveOrgId })
          .where(eq(authSessions.id, sess.id));
      } else {
        effectiveOrgId = '';
        orgRole = null;
      }
    }

    return {
      uid: u.uid,
      email: u.email,
      name: u.name,
      platformRole: u.platformRole as PlatformRole,
      activeOrgId: effectiveOrgId,
      orgRole,
      expertSuggestionsEnabled: u.expertSuggestionsEnabled,
      mfaVerified: Boolean(sess.mfaVerified || u.mfaVerified),
    };
  } catch (error) {
    console.error('resolveActorFromRequest error:', error);
    return null;
  }
}

export async function attachActorMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  req.actor = await resolveActorFromRequest(req);
  next();
}

export function requireAuthenticated(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.actor) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message_key: 'auth.dialogTitle',
        ref: crypto.randomUUID().slice(0, 8),
      },
    });
    return;
  }
  next();
}
