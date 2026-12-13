/**
 * HTTP routes of the simulation Live Activity (see liveService.ts).
 *
 *   POST /api/live-activity/register    the app: «this card has this push token and this reading»
 *   POST /api/live-activity/unregister  the app: «this card is gone» (also from the app's outbox after a sign-out)
 *   POST /api/live-activity/eventday/register    the app: the event-day card, its token and its run sheet (eventDay.ts)
 *   POST /api/live-activity/eventday/unregister  the app: «that card is gone»
 *   POST /internal/live-wake            Cloud Tasks only (Google ID token of the trigger service account)
 *
 * They are mounted before the snapshot hold on purpose: a card row is short-lived, so its writes must not each cost a
 * Cloud Storage upload, and a registration must answer at once. A write during a deploy freeze is refused (503) like
 * every other write.
 */
import express, { type Express, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { parseRegistration, parseUnregistration } from './liveCard.ts';
import { parseEventRegistration } from './eventDay.ts';
import { createLiveService, type LiveService } from './liveService.ts';
import { createWakeRunner } from './wakeRunner.ts';
import { googleIdTokenVerifier, liveWakeAuth, type TriggerClaims } from './wakeAuth.ts';
import { createApnsSender } from './apns.ts';
import { createWakeBooker } from './cloudTasks.ts';
import { createLiveStore } from './liveStore.ts';
import { createEventDayStore } from './eventDayStore.ts';
import { createFcmSender } from './fcm.ts';
import { createHash } from 'node:crypto';

export type LiveRouteOptions = {
  isFrozen: () => boolean;
  service?: LiveService;
  verify?: (idToken: string) => Promise<TriggerClaims | undefined>;
  env?: NodeJS.ProcessEnv;
};

const tooMany = { ok: false, error: 'Too many requests' };

export function registerLiveActivityRoutes(app: Express, options: LiveRouteOptions) {
  const env = options.env ?? process.env;
  const service = options.service ?? createLiveService({ store: createLiveStore(), eventDay: createEventDayStore(), apns: createApnsSender(env), fcm: createFcmSender({ enabled: () => env.WIJAHA_ANDROID_LIVE_FCM === '1', projectId: () => env.WIJAHA_FCM_PROJECT_ID?.trim() || env.GOOGLE_CLOUD_PROJECT?.trim() || '' }), booker: createWakeBooker(env) });
  const json = express.json({ limit: '4kb' });
  const noStore = (res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  };
  const frozen = (res: Response) => {
    res.setHeader('Retry-After', '60');
    res.status(503).json({ ok: false, error: 'Retry in a minute' });
  };

  // Writes by the app: per address, generous for a long simulation (about one write per step).
  const registerLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, message: tooMany });
  const unregisterLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 240, standardHeaders: true, legacyHeaders: false, message: tooMany });

  app.post('/api/live-activity/register', registerLimiter, json, async (req: Request, res: Response) => {
    noStore(res);
    if (options.isFrozen()) return frozen(res);
    const parsed = parseRegistration(req.body, Date.now());
    if (!parsed) return void res.status(400).json({ ok: false, error: 'Invalid registration' });
    try {
      const result = await service.register(parsed);
      if (result === 'full') {
        res.setHeader('Retry-After', '600');
        return void res.status(429).json({ ok: false, error: 'Try again later' });
      }
      res.json({ ok: true });
    } catch (error) {
      console.warn('[LiveActivity] register failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, error: 'Unavailable' });
    }
  });

  app.post('/api/live-activity/unregister', unregisterLimiter, json, async (req: Request, res: Response) => {
    noStore(res);
    if (options.isFrozen()) return frozen(res);
    const parsed = parseUnregistration(req.body);
    // Idempotent and quiet: the same answer whether the card was there or not.
    if (!parsed) return void res.status(400).json({ ok: false, error: 'Invalid request' });
    try {
      await service.unregister(parsed.activityId, parsed.token);
      res.json({ ok: true });
    } catch (error) {
      console.warn('[LiveActivity] unregister failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, error: 'Unavailable' });
    }
  });

  // The event-day card: one write per change of the run sheet (a delay, an emergency, the chip), so the same generous limits.
  app.post('/api/live-activity/eventday/register', registerLimiter, json, async (req: Request, res: Response) => {
    noStore(res);
    if (options.isFrozen()) return frozen(res);
    const parsed = parseEventRegistration(req.body, Date.now());
    if (!parsed) return void res.status(400).json({ ok: false, error: 'Invalid registration' });
    try {
      const result = await service.registerEventDay(parsed);
      if (result === 'full') {
        res.setHeader('Retry-After', '600');
        return void res.status(429).json({ ok: false, error: 'Try again later' });
      }
      res.json({ ok: true, remote: result !== 'idle' });
    } catch (error) {
      console.warn('[LiveActivity] event-day register failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, error: 'Unavailable' });
    }
  });

  app.post('/api/live-activity/eventday/unregister', unregisterLimiter, json, async (req: Request, res: Response) => {
    noStore(res);
    if (options.isFrozen()) return frozen(res);
    const parsed = parseUnregistration(req.body);
    if (!parsed) return void res.status(400).json({ ok: false, error: 'Invalid request' });
    try {
      await service.unregisterEventDay(parsed.activityId, parsed.token);
      res.json({ ok: true });
    } catch (error) {
      console.warn('[LiveActivity] event-day unregister failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, error: 'Unavailable' });
    }
  });

  app.post('/api/live-activity/eventday/android-unregister', unregisterLimiter, json, async (req: Request, res: Response) => {
    noStore(res);
    if (options.isFrozen()) return frozen(res);
    const activityId = typeof req.body?.activityId === 'string' ? req.body.activityId : '';
    const key = typeof req.body?.androidDeviceKey === 'string' ? req.body.androidDeviceKey : '';
    if (!/^[A-Za-z0-9-]{8,64}$/.test(activityId) || !/^[a-f0-9]{48,128}$/.test(key)) return void res.status(400).json({ ok: false, error: 'Invalid request' });
    try {
      await service.unregisterAndroidEventDay(activityId, createHash('sha256').update(key).digest('hex'));
      res.json({ ok: true });
    } catch (error) {
      console.warn('[LiveActivity] Android event-day unregister failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, error: 'Unavailable' });
    }
  });

  // The wake-up. Cloud Tasks reaches the service through its direct *.run.app address, so callers share Google's
  // addresses. Order: a per-address limiter that counts only REFUSED calls (401/403), then the token check, then a ceiling
  // that counts verified calls only, so strangers can never use up the room real Cloud Tasks calls need.
  const refusedLimiter = rateLimit({
    windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: tooMany,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
  });
  const wakeCeiling = rateLimit({ windowMs: 60_000, limit: 300, keyGenerator: () => 'live-wake', standardHeaders: false, legacyHeaders: false, validate: false, message: tooMany });
  const trigger = liveWakeAuth({
    serviceAccount: () => env.LIVE_TRIGGER_SA || '',
    audienceHosts: () => env.LIVE_WAKE_HOSTS || '',
    verify: options.verify ?? googleIdTokenVerifier(),
  });
  const wake = createWakeRunner({
    run: async () => { await service.wake(); },
    onFailure: (error) => console.warn('[LiveActivity] wake failed:', error instanceof Error ? error.message : error),
  });

  app.post('/internal/live-wake', refusedLimiter, trigger as unknown as express.RequestHandler, wakeCeiling, async (_req: Request, res: Response) => {
    if (options.isFrozen()) {
      res.setHeader('Retry-After', '60');
      return void res.status(503).end();
    }
    // 204 at once when a run is already going or queued; otherwise this call waits for the run (about 20 seconds at most).
    const outcome = await wake();
    res.status(outcome === 'failed' ? 503 : 204).end(); // Cloud Tasks delivers a 503 again
  });
}
