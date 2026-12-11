/**
 * One wake-up run at a time, however many wake-ups arrive.
 *
 * - Nothing is running: this call becomes the owner, starts the run and waits for it, up to `budgetMs`. If the run is
 *   slower than that the answer goes out anyway and the run carries on (its own booking of the next wake-up is the net).
 * - A run is going, or one is already queued: the call is answered at once (`queued`) and no second one waits. One
 *   follow-up run is guaranteed after the current one, so a wake-up that arrived mid-run is never lost.
 * - Runs start at least `minGapMs` apart.
 * - Every run has a catch attached: a failure is reported to `onFailure` and never becomes an unhandled rejection.
 */
export type WakeOutcome = 'done' | 'queued' | 'slow' | 'failed';

export function createWakeRunner(options: {
  run: () => Promise<void>;
  onFailure: (error: unknown) => void;
  budgetMs?: number;
  minGapMs?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}) {
  const budgetMs = options.budgetMs ?? 20_000;
  const minGapMs = options.minGapMs ?? 5_000;
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let lastStart = -Infinity;
  let running: Promise<boolean> | null = null;
  let followUp = false;

  const once = async (): Promise<boolean> => {
    const gap = lastStart + minGapMs - now();
    if (gap > 0) await wait(gap);
    lastStart = now();
    try {
      await options.run();
      return true;
    } catch (error) {
      options.onFailure(error);
      return false;
    }
  };

  const chain = async (): Promise<boolean> => {
    let ok = await once();
    while (followUp) {
      followUp = false;
      ok = (await once()) && ok;
    }
    running = null;
    return ok;
  };

  return async function wake(): Promise<WakeOutcome> {
    if (running) {
      followUp = true;
      return 'queued';
    }
    const mine = (running = chain());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<'slow'>((resolve) => { timer = setTimeout(() => resolve('slow'), budgetMs); });
    try {
      const result = await Promise.race([mine, slow]);
      return result === 'slow' ? 'slow' : result ? 'done' : 'failed';
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
