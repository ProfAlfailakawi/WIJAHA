/**
 * Books the next clean-up wake-up as one Cloud Task, signed (OIDC) as the trigger service account. Cloud Tasks' first
 * million operations a month are free; there is no polling and no always-on CPU. Without the three settings nothing is
 * booked and the card simply ends by the system's own limits (stale after 30 minutes, gone after 8 hours).
 *   LIVE_WAKE_QUEUE  projects/<p>/locations/<r>/queues/<q>     LIVE_WAKE_URL  the service's direct *.run.app wake URL
 *   LIVE_TRIGGER_SA  the service account the task is signed as
 */
export type WakeBooker = {
  configured: () => boolean;
  /** Resolves true when the task exists (booked now or already booked for this slot). Never throws. */
  book: (atMs: number) => Promise<boolean>;
};

const METADATA_TOKEN = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

export function createWakeBooker(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): WakeBooker {
  let cached: { token: string; until: number } | null = null;
  const configured = () => Boolean(env.LIVE_WAKE_QUEUE && env.LIVE_WAKE_URL && env.LIVE_TRIGGER_SA);

  const accessToken = async (): Promise<string> => {
    if (cached && cached.until > Date.now() + 60_000) return cached.token;
    const r = await fetcher(METADATA_TOKEN, { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) throw new Error(`metadata ${r.status}`);
    const body = (await r.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, until: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  };

  return {
    configured,
    async book(atMs) {
      if (!configured()) return false;
      try {
        const queue = String(env.LIVE_WAKE_QUEUE);
        const url = String(env.LIVE_WAKE_URL);
        const response = await fetcher(`https://cloudtasks.googleapis.com/v2/${queue}/tasks`, {
          method: 'POST',
          headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            task: {
              name: `${queue}/tasks/wijaha-live-${atMs}`,
              scheduleTime: new Date(atMs).toISOString(),
              httpRequest: { url, httpMethod: 'POST', oidcToken: { serviceAccountEmail: env.LIVE_TRIGGER_SA, audience: url } },
            },
          }),
          signal: AbortSignal.timeout(5000),
        });
        // 409: a task with this name exists (booked by this or another instance for the same slot).
        if (response.ok || response.status === 409) return true;
        console.warn(`[LiveActivity] wake not booked: HTTP ${response.status}`);
        return false;
      } catch (error) {
        console.warn('[LiveActivity] wake not booked:', error instanceof Error ? error.message : error);
        return false;
      }
    },
  };
}
