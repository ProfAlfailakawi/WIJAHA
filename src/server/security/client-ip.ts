import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * The visitor's address behind Firebase Hosting -> Cloud Run.
 *
 * Cloud Run appends the address of its peer to X-Forwarded-For. When the request comes through Firebase Hosting the
 * peer is Hosting itself, so «trust proxy = 1» alone reads Hosting's address and every visitor would share one
 * rate-limit bucket. Hosting marks its requests with X-Fh-Requested-Host: for those, the visitor is the entry before
 * the last one. Direct requests (the run.app address) keep Express's own answer.
 */
export function pickClientIp(xff: string | string[] | undefined, viaHosting: boolean, fallback: string | undefined): string | undefined {
  if (!viaHosting) return fallback;
  const list = (Array.isArray(xff) ? xff.join(',') : xff ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length >= 2) return list[list.length - 2];
  return fallback;
}

export function clientIpMiddleware() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const viaHosting = typeof req.headers['x-fh-requested-host'] === 'string';
    const ip = pickClientIp(req.headers['x-forwarded-for'], viaHosting, req.ip);
    if (ip && ip !== req.ip) {
      Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    }
    next();
  };
}

/** A stable, salted fingerprint of address + browser traits, for limits that a cleared cookie must not reset. */
export function visitorFingerprint(req: Request, salt: string): string {
  const ua = String(req.headers['user-agent'] || '').slice(0, 200);
  const lang = String(req.headers['accept-language'] || '').slice(0, 40);
  return crypto.createHash('sha256').update(`${req.ip}|${ua}|${lang}|${salt}`).digest('hex').slice(0, 16);
}
