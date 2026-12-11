/**
 * APNs for the Live Activity end push (HTTP/2, token authentication). Nothing is sent unless the four settings are
 * present; the key itself comes from Secret Manager into the environment and is never logged or stored.
 *   APNS_KEY      the .p8 contents (PEM)          APNS_KEY_ID   the key's id
 *   APNS_TEAM_ID  the Apple team id               APNS_ENV      "sandbox" for development builds, else production
 *   APNS_BUNDLE_ID (optional) defaults to the app's id
 */
import http2 from 'node:http2';
import { importPKCS8, SignJWT } from 'jose';

export type ApnsResult = { sent: boolean; dead?: boolean; reason?: string };
export type ApnsSender = {
  configured: () => boolean;
  send: (deviceToken: string, payload: object, priority: 5 | 10) => Promise<ApnsResult>;
};

const DEFAULT_BUNDLE = 'com.dralfailakawi.wijaha';

/** APNs answers these for a token that is gone for good: the card is already ended or the app removed. */
export const isDeadTokenReason = (status: number, reason: string) =>
  status === 410 || (status === 400 && ['BadDeviceToken', 'DeviceTokenNotForTopic', 'ExpiredToken'].includes(reason));

export function createApnsSender(env: NodeJS.ProcessEnv = process.env): ApnsSender {
  let jwt: { value: string; at: number } | null = null;
  const configured = () => Boolean(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID);

  const bearer = async (): Promise<string> => {
    if (jwt && Date.now() - jwt.at < 40 * 60 * 1000) return jwt.value;
    const key = await importPKCS8(String(env.APNS_KEY).replace(/\\n/g, '\n'), 'ES256');
    const value = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: env.APNS_KEY_ID }).setIssuer(String(env.APNS_TEAM_ID)).setIssuedAt().sign(key);
    jwt = { value, at: Date.now() };
    return value;
  };

  return {
    configured,
    async send(deviceToken, payload, priority) {
      if (!configured()) return { sent: false, reason: 'APNS_NOT_CONFIGURED' };
      let token: string;
      try {
        token = await bearer();
      } catch {
        return { sent: false, reason: 'APNS_KEY_INVALID' };
      }
      const topic = `${env.APNS_BUNDLE_ID || DEFAULT_BUNDLE}.push-type.liveactivity`;
      const host = env.APNS_ENV === 'sandbox' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
      return new Promise<ApnsResult>((resolve) => {
        let settled = false;
        const client = http2.connect(host);
        const finish = (result: ApnsResult) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { client.close(); } catch { /* already closed */ }
          resolve(result);
        };
        const timer = setTimeout(() => finish({ sent: false, reason: 'TIMEOUT' }), 8000);
        client.on('error', () => finish({ sent: false, reason: 'CONNECTION_FAILED' }));
        const req = client.request({
          ':method': 'POST',
          ':path': `/3/device/${deviceToken}`,
          authorization: `bearer ${token}`,
          'apns-topic': topic,
          'apns-push-type': 'liveactivity',
          'apns-priority': String(priority),
          // An end is worth delivering late (a phone briefly offline); nothing else is sent.
          'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
          'content-type': 'application/json',
        });
        let status = 0;
        let text = '';
        req.setEncoding('utf8');
        req.on('response', (headers) => { status = Number(headers[':status'] || 0); });
        req.on('data', (chunk) => { text += chunk; });
        req.on('end', () => {
          if (status === 200) return finish({ sent: true });
          let reason = '';
          try { reason = String(JSON.parse(text || '{}').reason || ''); } catch { /* not JSON */ }
          finish({ sent: false, dead: isDeadTokenReason(status, reason), reason: reason || `HTTP_${status}` });
        });
        req.on('error', () => finish({ sent: false, reason: 'REQUEST_FAILED' }));
        req.end(JSON.stringify(payload));
      });
    },
  };
}
