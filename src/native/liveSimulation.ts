/**
 * The simulation's ongoing notification on the Android app (the counterpart of the iPhone Live Activity).
 * The page tells the native WijahaLive plugin (google/android/.../WijahaLivePlugin.java) where the run is; the plugin
 * posts or removes the notification. It carries the step, the number of steps and the start time, and the scenario's
 * catalogue title. Never an answer, a score or the overall result. Nothing goes to the server.
 * In a browser, in the iPhone app (its own native Live Activity) and on the Mac it does nothing, and it never throws.
 */
type Plugin = {
  update?: (options: Reading) => unknown;
  finish?: (options: Reading) => unknown;
  end?: () => unknown;
};

export interface Reading {
  runId: string;
  position: number;
  total: number;
  startedAtMs: number;
  arabic: boolean;
  title: string;
}

function plugin(): Plugin | null {
  try {
    if (typeof window === 'undefined') return null;
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: { WijahaLive?: Plugin } };
    }).Capacitor;
    if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return null;
    if (typeof cap.getPlatform !== 'function' || cap.getPlatform() !== 'android') return null;
    return cap.Plugins?.WijahaLive ?? null;
  } catch {
    return null;
  }
}

function fire(call: () => unknown): void {
  try {
    const result = call() as { catch?: (fn: () => void) => unknown } | undefined;
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    /* the notification is an extra: it never fails the practice page */
  }
}

/** Clamps a reading so a bad index never reaches the notification. */
export function normalize(reading: Reading): Reading {
  const total = Math.max(1, Math.floor(reading.total) || 1);
  const position = Math.min(Math.max(1, Math.floor(reading.position) || 1), total);
  return { ...reading, total, position };
}

export function liveSimulationUpdate(reading: Reading): void {
  const p = plugin();
  if (p?.update) fire(() => p.update?.(normalize(reading)));
}

export function liveSimulationFinish(reading: Reading): void {
  const p = plugin();
  if (p?.finish) fire(() => p.finish?.(normalize(reading)));
}

export function liveSimulationEnd(): void {
  const p = plugin();
  if (p?.end) fire(() => p.end?.());
}
