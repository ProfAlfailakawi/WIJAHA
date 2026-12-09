/**
 * Drives --gold-x for «الذهب الحي». Sources, in order of subtlety: scroll position (works everywhere, no permission),
 * pointer position (desktop), device tilt (only where the browser grants it without a prompt: never asks).
 * One rAF-throttled writer; does nothing under prefers-reduced-motion.
 */
export function installGoldSheen(): void {
  if (typeof window === 'undefined') return;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (mq.matches) return;
  const root = document.documentElement;
  let scrollX = 0.5, pointerX: number | null = null, tiltX: number | null = null, raf = 0, last = -1;
  const apply = () => {
    raf = 0;
    const x = tiltX ?? (pointerX !== null ? 0.5 + (pointerX - 0.5) * 0.9 : scrollX);
    const v = Math.round(Math.max(0, Math.min(1, x)) * 100) / 100;
    if (v !== last) { last = v; root.style.setProperty('--gold-x', String(v)); }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
  window.addEventListener('scroll', () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollX = 0.15 + 0.7 * Math.min(1, window.scrollY / max);
    schedule();
  }, { passive: true });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointerX = e.clientX / window.innerWidth; schedule(); } }, { passive: true });
  const DOE = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent;
  if (DOE && typeof DOE.requestPermission !== 'function') {
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma == null) return;
      tiltX = 0.5 + Math.max(-30, Math.min(30, e.gamma)) / 60;
      schedule();
    }, { passive: true });
  }
  schedule();
}
