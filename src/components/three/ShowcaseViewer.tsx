import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Gem } from 'lucide-react';
import type { ShowcaseKind, ShowcaseScene } from './showcase.ts';
import { StageFallback } from './StageFallback';
import '../../design/stage.css';

export interface ShowcaseHandle {
  snapshot: () => Promise<Blob>;
}

export const ShowcaseViewer = forwardRef<ShowcaseHandle, { kind: ShowcaseKind; ariaLabel: string; ar?: boolean; onUnsupported?: () => void }>(function ShowcaseViewer({ kind, ariaLabel, ar = true, onUnsupported }, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  const scene = useRef<ShowcaseScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useImperativeHandle(ref, () => ({ snapshot: () => (scene.current ? scene.current.snapshot() : Promise.reject(new Error('not ready'))) }), []);

  useEffect(() => {
    let alive = true;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    let mo: MutationObserver | null = null;
    const onVis = () => (document.hidden ? scene.current?.stop() : scene.current?.start());
    const fail = () => {
      if (!alive) return;
      setFailed(true);
      onUnsupported?.();
    };
    setReady(false);
    setFailed(false);
    (async () => {
      try {
        const mod = await import('./showcase.ts');
        if (!alive || !host.current) return;
        const s = new mod.ShowcaseScene(host.current, kind, { ar });
        s.onLost = fail;
        scene.current = s;
        s.start();
        ro = new ResizeObserver(() => s.resize());
        ro.observe(host.current);
        io = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? s.start() : s.stop()), { threshold: 0.01 });
        io.observe(host.current);
        // The backdrop follows the app theme (class "dark" on <html>).
        mo = new MutationObserver(() => s.setTheme(document.documentElement.classList.contains('dark')));
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        document.addEventListener('visibilitychange', onVis);
        setReady(true);
      } catch {
        fail();
      }
    })();
    return () => {
      alive = false;
      ro?.disconnect();
      io?.disconnect();
      mo?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      scene.current?.dispose();
      scene.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, ar]);

  return (
    <div ref={host} role="group" aria-label={ariaLabel} data-ready={ready ? 'true' : 'false'} data-testid="showcase"
      className="wj-stage aspect-[4/5] sm:aspect-[16/10] min-h-[320px]">
      {failed ? (
        <StageFallback kind={kind} ar={ar} />
      ) : (
        <div className="wj-stage-load" aria-hidden="true"><Gem className="w-6 h-6" /></div>
      )}
      <div className="wj-stage-veil" aria-hidden="true" />
    </div>
  );
});
