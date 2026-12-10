// Snapshots taken inside the request that caused them.
//
// Cloud Run bills (and gives CPU) only while a request is open: the service runs without
// always-on CPU, so work started after the response is throttled and its GCS upload dies
// (curl exit 16/18/55, "Broken pipe"). The old 45 s background dumper failed that way on every
// run. Here a mutating API request holds its response until a snapshot that covers its writes
// has been saved, so pg_dump and the upload run while the instance has CPU.
//
// Rules (each one has a test in in-request.test.ts):
// - "Covers its writes": a snapshot that started after the handler finished (the handler calls
//   res.end only after awaiting its queries).
// - Bounded: a snapshot run is killed (its whole process group: sh, pg_dump, curl) after
//   `killAfterMs`, so it can never keep /tmp/wijaha.dumplock after its response has gone out and
//   the CPU is throttled. A response is held only when its remaining budget covers the worst case.
// - Budget: Firebase Hosting gives a proxied request ~60 s. The hold is at most
//   min(maxHoldMs, requestBudgetMs - time the handler already used); when that cannot cover a
//   snapshot (for example a long /api/query), the response is not held and the data is marked dirty.
// - Zero cost: at most one upload every `minIntervalMs` (default 60 s) and at most
//   `maxUploadsPerDay` per instance (rolling 24 h). A write inside the window is not held; it
//   marks the data dirty and the next write after the window (or a read, at most once per
//   window), the deploy freeze or the SIGTERM snapshot saves it. See docs/snapshots.md for the
//   Cloud Storage free-tier arithmetic.
// - Skipped when nothing changed: the WAL insert position is compared with the one recorded by
//   the last saved snapshot (deploy/snapshot.sh writes it to /tmp/wijaha.lsn, whichever path took
//   it). A position that cannot be read within `lsnTimeoutMs` counts as "changed".
// - Never fails the request: the data is already committed in PostgreSQL.
//
// Residual risk (documented in docs/snapshots.md): writes made outside a request (timers, work a
// handler leaves running after its response) and writes made by GET handlers (rate-limit buckets,
// telemetry) are not held for; they are saved by the next snapshot of any kind. If the instance
// then dies and the SIGTERM snapshot also fails, they are lost.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type { NextFunction, Request, Response } from 'express';

export type SnapshotOutcome = 'saved' | 'unchanged' | 'skipped' | 'failed';
export type HoldDecision = 'hold' | 'window' | 'budget' | 'daily-cap';

export interface SnapshotRun {
  ok: boolean;
  out: string;
}

export interface SnapshotDeps {
  /** Current WAL insert position (`pg_current_wal_insert_lsn()`); null when it cannot be read. */
  currentLsn: () => Promise<string | null>;
  /** Position recorded by the last saved snapshot; null when unknown. */
  savedLsn: () => string | null;
  /** Runs `sh deploy/snapshot.sh request` (dump, validate, upload); must give up by `killAfterMs`. */
  runSnapshot: () => Promise<SnapshotRun>;
  now?: () => number;
  log?: (line: string) => void;
  warn?: (line: string) => void;
}

export interface SnapshotLimits {
  /** Hard limit of one run: the child is killed then. */
  killAfterMs?: number;
  /** Minimum time between two upload attempts (cost guard). */
  minIntervalMs?: number;
  /** Upload attempts per rolling 24 h on this instance (cost guard). */
  maxUploadsPerDay?: number;
  /** How long the WAL position query may take before it counts as unknown. */
  lsnTimeoutMs?: number;
}

export interface SnapshotCoordinator {
  /** Resolves once a snapshot started after this call has finished (or was not needed). */
  request: () => Promise<SnapshotOutcome>;
  /** Whether a request with `budgetMs` left may hold its response for a snapshot now. */
  decide: (budgetMs: number) => HoldDecision;
  /** Records a change that no snapshot has covered yet (not held, failed). */
  markDirty: () => void;
  /** True while a change may not be in the bucket yet. */
  isDirty: () => boolean;
  /** True when a read should save dirty data now (dirty, nothing running, window passed). */
  readFlushDue: () => boolean;
}

export const SNAPSHOT_DEFAULTS = {
  killAfterMs: 15_000,
  minIntervalMs: 60_000,
  maxUploadsPerDay: 150,
  lsnTimeoutMs: 2_500,
  maxHoldMs: 30_000,
  requestBudgetMs: 50_000,
  marginMs: 1_000,
} as const;

const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });

export function createSnapshotCoordinator(deps: SnapshotDeps, limits: SnapshotLimits = {}): SnapshotCoordinator {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((l) => console.log(l));
  const warn = deps.warn ?? ((l) => console.error(l));
  const killAfterMs = limits.killAfterMs ?? SNAPSHOT_DEFAULTS.killAfterMs;
  const minIntervalMs = limits.minIntervalMs ?? SNAPSHOT_DEFAULTS.minIntervalMs;
  const maxUploadsPerDay = limits.maxUploadsPerDay ?? SNAPSHOT_DEFAULTS.maxUploadsPerDay;
  const lsnTimeoutMs = limits.lsnTimeoutMs ?? SNAPSHOT_DEFAULTS.lsnTimeoutMs;
  let running: Promise<SnapshotOutcome> | null = null;
  let runningSince = 0;
  let queued: Promise<SnapshotOutcome> | null = null;
  let dirty = false;
  let lastUploadAt = -Infinity;
  const uploads: number[] = []; // start times of upload attempts in the last 24 h

  const uploadsToday = () => {
    const cutoff = now() - 24 * 3600_000;
    while (uploads.length && uploads[0] <= cutoff) uploads.shift();
    return uploads.length;
  };

  const once = async (): Promise<SnapshotOutcome> => {
    const current = await withTimeout(deps.currentLsn(), lsnTimeoutMs, null);
    if (current && current === deps.savedLsn()) {
      dirty = false;
      return 'unchanged';
    }
    const started = now();
    lastUploadAt = started;
    uploads.push(started);
    let run: SnapshotRun;
    try {
      run = await deps.runSnapshot();
    } catch (err) {
      run = { ok: false, out: String(err) };
    }
    const ms = now() - started;
    const detail = run.out.replace(/\s+/g, ' ').trim().slice(-400);
    if (!run.ok) {
      dirty = true;
      warn(`snapshot after write FAILED in ${ms} ms (saved later by the next write, the freeze or SIGTERM): ${detail}`);
      return 'failed';
    }
    if (/snapshot skipped/.test(run.out)) return 'skipped';
    dirty = false;
    log(`snapshot after write: saved in ${ms} ms (${detail})`);
    return 'saved';
  };

  const start = (): Promise<SnapshotOutcome> => {
    runningSince = now();
    running = once().finally(() => {
      running = null;
    });
    return running;
  };

  const request = (): Promise<SnapshotOutcome> => {
    if (!running) return start();
    // One is already running and may have started before this caller's writes: wait for the next
    // one, which every caller arriving meanwhile shares.
    if (!queued) {
      queued = running
        .catch(() => 'failed' as const)
        .then(() => {
          queued = null;
          return running ?? start();
        });
    }
    return queued;
  };

  // Worst-case wait for a caller of request() now: the rest of the running run (if any) plus a full run.
  const worstWaitMs = () =>
    (running ? Math.max(0, runningSince + killAfterMs - now()) : 0) + killAfterMs + SNAPSHOT_DEFAULTS.marginMs;

  const decide = (budgetMs: number): HoldDecision => {
    if (now() - lastUploadAt < minIntervalMs) return 'window';
    if (uploadsToday() >= maxUploadsPerDay) return 'daily-cap';
    if (budgetMs < worstWaitMs()) return 'budget';
    return 'hold';
  };

  return {
    request,
    decide,
    markDirty: () => {
      dirty = true;
    },
    isDirty: () => dirty,
    readFlushDue: () => dirty && !running && now() - lastUploadAt >= minIntervalMs,
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface HoldMiddleware {
  (req: Request, res: Response, next: NextFunction): void;
  /** Mutating requests whose handler is still running (writes possibly not committed yet). */
  inHandler: () => number;
  /** Resolves when no mutating handler is running, or after `timeoutMs`; true if drained. */
  drain: (timeoutMs: number) => Promise<boolean>;
}

/**
 * Express middleware. For a mutating request (and, while data is dirty, one read per window) it
 * defers res.end until the coordinator's snapshot is done, when the cost guard and the request's
 * time budget allow; otherwise it marks the data dirty and answers at once.
 *
 * Contract of the held end:
 * - Only res.end is deferred. Headers a handler already flushed (res.flushHeaders / res.write,
 *   for example SSE) are sent; the body's last chunk and the end of the response wait.
 * - Server-Timing (`snapshot;dur=<ms>;desc=<outcome>`) is added only while headers are unsent.
 * - While held, res.writableEnded is false. A second res.end during the hold goes straight to the
 *   original end (the wrapper is removed on the first call) and the deferred call is then skipped,
 *   so a response is never ended twice. 'finish' listeners run after the hold.
 */
export function holdResponseForSnapshot(
  coordinator: SnapshotCoordinator,
  opts: {
    enabled: () => boolean;
    maxHoldMs?: number;
    requestBudgetMs?: number;
    now?: () => number;
    onInHandlerChange?: (count: number) => void;
  },
): HoldMiddleware {
  const maxHoldMs = opts.maxHoldMs ?? SNAPSHOT_DEFAULTS.maxHoldMs;
  const requestBudgetMs = opts.requestBudgetMs ?? SNAPSHOT_DEFAULTS.requestBudgetMs;
  const now = opts.now ?? Date.now;
  let inHandler = 0;
  let drainWaiters: Array<() => void> = [];
  const changed = (delta: number) => {
    inHandler += delta;
    opts.onInHandlerChange?.(inHandler);
    if (inHandler === 0) {
      const w = drainWaiters;
      drainWaiters = [];
      w.forEach((f) => f());
    }
  };

  const middleware = ((req: Request, res: Response, next: NextFunction) => {
    if (!opts.enabled()) return next();
    const mutating = !SAFE_METHODS.has(req.method);
    if (!mutating && !coordinator.readFlushDue()) return next();
    const arrived = now();
    let counted = mutating;
    if (counted) changed(+1);
    const handlerDone = () => {
      if (counted) {
        counted = false;
        changed(-1);
      }
    };
    res.once('close', handlerDone);
    const originalEnd = res.end;
    const timing = (entry: string) => {
      if (res.headersSent) return;
      const prior = res.getHeader('Server-Timing');
      res.setHeader('Server-Timing', prior ? `${String(prior)}, ${entry}` : entry);
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (res as any).end = function heldEnd(this: Response, ...args: unknown[]) {
      res.end = originalEnd;
      handlerDone();
      if (!opts.enabled()) return originalEnd.apply(res, args as never);
      const budget = Math.min(maxHoldMs, requestBudgetMs - (now() - arrived));
      const decision = coordinator.decide(budget);
      if (decision !== 'hold') {
        if (mutating) coordinator.markDirty();
        timing(`snapshot;dur=0;desc="deferred-${decision}"`);
        return originalEnd.apply(res, args as never);
      }
      const started = now();
      // The snapshot gives up by itself (killAfterMs) before this cap; the cap is a safety net.
      withTimeout<SnapshotOutcome | 'timeout'>(coordinator.request(), Math.max(0, budget), 'timeout').then((outcome) => {
        if (outcome === 'timeout') coordinator.markDirty();
        timing(`snapshot;dur=${now() - started};desc="${outcome}"`);
        if (!res.writableEnded) originalEnd.apply(res, args as never);
      });
      return res;
    };
    next();
  }) as HoldMiddleware;

  middleware.inHandler = () => inHandler;
  middleware.drain = (timeoutMs: number) =>
    inHandler === 0
      ? Promise.resolve(true)
      : withTimeout(new Promise<boolean>((r) => drainWaiters.push(() => r(true))), timeoutMs, false);
  return middleware;
}

/**
 * Runs `sh <script> request` in its own process group and kills the whole group (sh, pg_dump,
 * curl) after `killAfterMs`. While it runs, its group id is in `pidFile`, so the SIGTERM handler
 * in entrypoint.sh can kill it too; its dead lock holder is then reaped at once by the next dump.
 */
export function runSnapshotScript(opts: { script: string; mode?: string; killAfterMs: number; pidFile?: string }): Promise<SnapshotRun> {
  return new Promise<SnapshotRun>((resolve) => {
    let out = '';
    let killed = false;
    const child = spawn('sh', [opts.script, opts.mode ?? 'request'], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    if (opts.pidFile && child.pid) {
      try {
        fs.writeFileSync(opts.pidFile, String(child.pid));
      } catch {
        /* best effort */
      }
    }
    child.stdout?.on('data', (d) => (out += d));
    child.stderr?.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      killed = true;
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        /* already gone */
      }
    }, opts.killAfterMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (opts.pidFile) {
        try {
          if (fs.readFileSync(opts.pidFile, 'utf8') === String(child.pid)) fs.rmSync(opts.pidFile, { force: true });
        } catch {
          /* gone */
        }
      }
      if (killed) out += `\nsnapshot killed after ${opts.killAfterMs} ms (lock released by the next dump)`;
      resolve({ ok: code === 0 && !killed, out });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, out: String(err) });
    });
  });
}

const envMs = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
};

/** The snapshot coordinator wired to the embedded PostgreSQL and deploy/snapshot.sh. */
export function createEmbeddedSnapshotCoordinator(opts: {
  currentLsn: () => Promise<string | null>;
  lsnFile?: string;
  script?: string;
  pidFile?: string;
}): SnapshotCoordinator {
  const lsnFile = opts.lsnFile ?? '/tmp/wijaha.lsn';
  const script = opts.script ?? path.join(process.cwd(), 'deploy/snapshot.sh');
  const limits: Required<SnapshotLimits> = {
    killAfterMs: SNAPSHOT_DEFAULTS.killAfterMs,
    minIntervalMs: envMs('SNAPSHOT_MIN_INTERVAL_S', SNAPSHOT_DEFAULTS.minIntervalMs / 1000) * 1000,
    maxUploadsPerDay: envMs('SNAPSHOT_MAX_UPLOADS_PER_DAY', SNAPSHOT_DEFAULTS.maxUploadsPerDay),
    lsnTimeoutMs: SNAPSHOT_DEFAULTS.lsnTimeoutMs,
  };
  return createSnapshotCoordinator(
    {
      currentLsn: opts.currentLsn,
      savedLsn: () => {
        try {
          return fs.readFileSync(lsnFile, 'utf8').trim() || null;
        } catch {
          return null;
        }
      },
      runSnapshot: () =>
        runSnapshotScript({ script, killAfterMs: limits.killAfterMs, pidFile: opts.pidFile ?? '/tmp/wijaha.reqsnap.pgid' }),
    },
    limits,
  );
}
