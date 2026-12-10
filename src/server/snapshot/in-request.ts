// Snapshots taken inside the request that caused them.
//
// Cloud Run bills (and gives CPU) only while a request is open: the service runs without
// always-on CPU, so work started after the response is throttled and its GCS upload dies
// (curl exit 16/18/55, "Broken pipe"). The old 45 s background dumper failed that way on every
// run. Here a mutating API request holds its response until a snapshot that covers its writes
// has been saved, so pg_dump and the upload run while the instance has CPU.
//
// - "Covers its writes": a snapshot that started after the handler finished (the handler calls
//   res.end only after awaiting its queries).
// - Coalesced: one snapshot at a time. Requests that finish while one runs share the next one.
// - Skipped when nothing changed: the WAL insert position is compared with the one recorded by
//   the last saved snapshot (deploy/snapshot.sh writes it to /tmp/wijaha.lsn, whichever path took
//   it: this one, the deploy freeze, startup or SIGTERM).
// - Never fails the request: the data is already committed in PostgreSQL. A failed snapshot is
//   retried by the next request (a read retries at most once a minute, so reads stay fast).
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

export type SnapshotOutcome = 'saved' | 'unchanged' | 'skipped' | 'failed';

export interface SnapshotRun {
  ok: boolean;
  out: string;
}

export interface SnapshotDeps {
  /** Current WAL insert position (`pg_current_wal_insert_lsn()`); null when it cannot be read. */
  currentLsn: () => Promise<string | null>;
  /** Position recorded by the last saved snapshot; null when unknown. */
  savedLsn: () => string | null;
  /** Runs `sh deploy/snapshot.sh request` (dump, validate, upload; see that file). */
  runSnapshot: () => Promise<SnapshotRun>;
  now?: () => number;
  log?: (line: string) => void;
  warn?: (line: string) => void;
}

export interface SnapshotCoordinator {
  /** Resolves once a snapshot started after this call has finished (or was not needed). */
  request: () => Promise<SnapshotOutcome>;
  /** True while the last snapshot attempt failed and none has succeeded since. */
  needsRetry: () => boolean;
  /** True when a read request should retry a failed snapshot now (rate-limited). */
  readRetryDue: () => boolean;
}

export function createSnapshotCoordinator(deps: SnapshotDeps, opts: { readRetryEveryMs?: number } = {}): SnapshotCoordinator {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((l) => console.log(l));
  const warn = deps.warn ?? ((l) => console.error(l));
  const readRetryEveryMs = opts.readRetryEveryMs ?? 60_000;
  let running: Promise<SnapshotOutcome> | null = null;
  let queued: Promise<SnapshotOutcome> | null = null;
  let failing = false;
  let lastAttemptAt = 0;

  const once = async (): Promise<SnapshotOutcome> => {
    const current = await deps.currentLsn().catch(() => null);
    if (current && current === deps.savedLsn()) {
      failing = false;
      return 'unchanged';
    }
    const started = now();
    lastAttemptAt = started;
    let run: SnapshotRun;
    try {
      run = await deps.runSnapshot();
    } catch (err) {
      run = { ok: false, out: String(err) };
    }
    const ms = now() - started;
    const detail = run.out.replace(/\s+/g, ' ').trim().slice(-400);
    if (!run.ok) {
      failing = true;
      warn(`snapshot after write FAILED in ${ms} ms (the next request retries; SIGTERM takes a final one): ${detail}`);
      return 'failed';
    }
    if (/snapshot skipped/.test(run.out)) return 'skipped';
    failing = false;
    log(`snapshot after write: saved in ${ms} ms (${detail})`);
    return 'saved';
  };

  const request = (): Promise<SnapshotOutcome> => {
    if (!running) {
      running = once().finally(() => {
        running = null;
      });
      return running;
    }
    // One is already running and may have started before this caller's writes: wait for the next
    // one, which every caller arriving meanwhile shares.
    if (!queued) {
      queued = running
        .catch(() => 'failed' as const)
        .then(() => {
          queued = null;
          return request();
        });
    }
    return queued;
  };

  return {
    request,
    needsRetry: () => failing,
    readRetryDue: () => failing && !running && now() - lastAttemptAt >= readRetryEveryMs,
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Express middleware: holds the response of a mutating request (and, after a failure, of one read
 * a minute) until the coordinator's snapshot is done. The hold is capped at `maxHoldMs`; past it
 * the response goes out and the snapshot finishes on its own (best effort, as before this change).
 * Adds `Server-Timing: snapshot;dur=<ms>;desc=<outcome>` so the added latency is visible per request.
 */
export function holdResponseForSnapshot(
  coordinator: SnapshotCoordinator,
  opts: { enabled: () => boolean; maxHoldMs?: number; now?: () => number },
) {
  const maxHoldMs = opts.maxHoldMs ?? 30_000;
  const now = opts.now ?? Date.now;
  return (req: Request, res: Response, next: NextFunction) => {
    if (!opts.enabled()) return next();
    const mutating = !SAFE_METHODS.has(req.method);
    if (!mutating && !coordinator.readRetryDue()) return next();
    const originalEnd = res.end;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (res as any).end = function heldEnd(this: Response, ...args: unknown[]) {
      res.end = originalEnd;
      if (!opts.enabled()) return originalEnd.apply(res, args as never);
      const started = now();
      let timer: NodeJS.Timeout | undefined;
      const cap = new Promise<SnapshotOutcome | 'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), maxHoldMs);
      });
      Promise.race([coordinator.request().catch(() => 'failed' as const), cap]).then((outcome) => {
        clearTimeout(timer);
        if (!res.headersSent) {
          const prior = res.getHeader('Server-Timing');
          const entry = `snapshot;dur=${now() - started};desc="${outcome}"`;
          res.setHeader('Server-Timing', prior ? `${String(prior)}, ${entry}` : entry);
        }
        if (!res.writableEnded) originalEnd.apply(res, args as never);
      });
      return res;
    };
    next();
  };
}

/** The snapshot coordinator wired to the embedded PostgreSQL and deploy/snapshot.sh. */
export function createEmbeddedSnapshotCoordinator(opts: {
  currentLsn: () => Promise<string | null>;
  lsnFile?: string;
  script?: string;
  timeoutMs?: number;
}): SnapshotCoordinator {
  const lsnFile = opts.lsnFile ?? '/tmp/wijaha.lsn';
  const script = opts.script ?? path.join(process.cwd(), 'deploy/snapshot.sh');
  return createSnapshotCoordinator({
    currentLsn: opts.currentLsn,
    savedLsn: () => {
      try {
        return fs.readFileSync(lsnFile, 'utf8').trim() || null;
      } catch {
        return null;
      }
    },
    runSnapshot: () =>
      new Promise<SnapshotRun>((resolve) => {
        import('node:child_process').then(({ execFile }) => {
          execFile('sh', [script, 'request'], { timeout: opts.timeoutMs ?? 60_000 }, (err, stdout, stderr) =>
            resolve({ ok: !err, out: `${stdout}${stderr}` }),
          );
        });
      }),
  });
}
