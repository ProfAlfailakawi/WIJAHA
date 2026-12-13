import { createHash } from 'node:crypto';
import { EVENTDAY_LINGER_MS, EVENTDAY_STALE_GRACE_MS, type EventAction, type EventRow } from './eventDay.ts';

export type LiveFcmData = Record<string, string>;
export type FcmResult = { sent: boolean; dead?: boolean; reason?: string };
export interface FcmSender { configured(): boolean; send(token: string, data: LiveFcmData, highPriority?: boolean): Promise<FcmResult> }

export const androidEventKey = (id: string) => createHash('sha256').update(id).digest('hex');
export const validFcmToken = (token: unknown): token is string => typeof token === 'string' && token.length >= 80 && token.length <= 4096 && /^[A-Za-z0-9_:-]+$/.test(token);

/** A data-only allowlist; catalogue labels, names, venues and free text never reach FCM. */
export function eventDayFcmData(row: EventRow, action: Exclude<EventAction, { kind: 'wait' }>, revision: number, expiresAtMs: number): LiveFcmData | null {
  if (!validFcmToken(row.androidToken) || !/^[a-f0-9]{64}$/.test(row.androidDeviceHash || '')
      || !Number.isSafeInteger(revision) || revision < 1 || !Number.isFinite(expiresAtMs)) return null;
  const ev = action.ev;
  const liveAction = action.kind === 'end' ? 'end' : 'update';
  return {
    liveVersion: '1', liveAction, liveKind: 'eventday', liveKey: androidEventKey(row.id),
    liveDeviceKeyHash: row.androidDeviceHash!, liveExpiresAt: String(Math.max(0, Math.floor(expiresAtMs))),
    liveRevision: String(revision), livePhase: ev.phase, liveArabic: row.arabic ? '1' : '0',
    liveIndex: String(Math.max(0, Math.min(23, ev.index))), liveCount: String(Math.max(1, Math.min(24, ev.count))),
    liveAt: String(Math.max(0, Math.floor(Date.now()))),
    liveTargetAt: ev.targetMs === null ? '' : String(Math.max(0, Math.floor(ev.targetMs))),
    liveStaleAt: String(Math.max(0, Math.floor(ev.targetMs === null ? expiresAtMs + EVENTDAY_LINGER_MS : ev.targetMs + EVENTDAY_STALE_GRACE_MS))),
    liveDelay: String(Math.max(-240, Math.min(600, Math.floor(row.delayMin)))),
    liveEmergency: row.emergency ? '1' : '0', liveOthers: String(Math.max(0, Math.min(9, row.others))),
  };
}

export function createFcmSender(options: { enabled?: () => boolean; projectId?: () => string; token?: () => Promise<string>; fetcher?: typeof fetch } = {}): FcmSender {
  const enabled = options.enabled ?? (() => process.env.WIJAHA_ANDROID_LIVE_FCM === '1');
  const projectId = options.projectId ?? (() => process.env.WIJAHA_FCM_PROJECT_ID?.trim() || process.env.GOOGLE_CLOUD_PROJECT?.trim() || '');
  const fetcher = options.fetcher ?? fetch;
  const metadataToken = options.token ?? (async () => {
    const response = await fetcher('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('FCM_METADATA_TOKEN_FAILED');
    const result = await response.json() as { access_token?: string };
    if (!result.access_token) throw new Error('FCM_METADATA_TOKEN_MISSING');
    return result.access_token;
  });
  return {
    configured: () => enabled() && Boolean(projectId()),
    async send(token, data, highPriority = true) {
      if (!enabled()) return { sent: false, reason: 'FCM_DISABLED' };
      if (!validFcmToken(token)) return { sent: false, dead: true, reason: 'FCM_TOKEN_INVALID' };
      const project = projectId();
      if (!project) return { sent: false, reason: 'FCM_PROJECT_UNCONFIGURED' };
      try {
        const response = await fetcher(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project)}/messages:send`, {
          method: 'POST', headers: { authorization: `Bearer ${await metadataToken()}`, 'content-type': 'application/json' },
          body: JSON.stringify({ message: { token, data, android: { priority: highPriority ? 'high' : 'normal', ttl: '900s', collapse_key: 'wijaha-eventday' } } }),
          signal: AbortSignal.timeout(12000),
        });
        return response.ok ? { sent: true } : { sent: false, dead: response.status === 404 || response.status === 410, reason: `FCM_${response.status}` };
      } catch (error) { return { sent: false, reason: error instanceof Error ? error.name : 'FCM_SEND_FAILED' }; }
    },
  };
}
