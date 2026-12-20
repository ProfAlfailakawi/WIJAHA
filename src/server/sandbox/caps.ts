// Sandbox constants and plan caps. No heavy imports: billing/entitlements.ts reads this file.
export const SANDBOX_UID_PREFIX = 'demo:sbx_';
export const SANDBOX_ORG_PREFIX = 'sbx_';
export const SANDBOX_SESSION_HOURS = 6;
export const SANDBOX_DATA_HOURS = 12;
export const SANDBOX_MAX_ACTIVE = 250;
export const SANDBOX_AI_QUESTIONS = 5;
export const SANDBOX_MAX_PROJECTS = 5;

export function isSandboxUid(uid: string | null | undefined): boolean {
  return Boolean(uid && uid.startsWith(SANDBOX_UID_PREFIX));
}

export function isSandboxOrgId(orgId: string | null | undefined): boolean {
  return Boolean(orgId && orgId.startsWith(SANDBOX_ORG_PREFIX));
}

/** Caps applied on top of the plan for sandbox organizations (one place: getOrgEntitlements). */
export function sandboxEntitlementCaps(orgId: string): { resultsPerMonth: number; projectsMax: number; seats: number } | null {
  if (!isSandboxOrgId(orgId)) return null;
  return { resultsPerMonth: SANDBOX_AI_QUESTIONS, projectsMax: SANDBOX_MAX_PROJECTS, seats: 3 };
}

