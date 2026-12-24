import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { PersonStanding } from 'lucide-react';
import type { PostureScene } from './figure.ts';
import { StageFallback } from './StageFallback';
import '../../design/stage.css';

export interface PostureHandle {
  snapshot: () => Promise<Blob>;
}

export const PostureViewer = forwardRef<PostureHandle, { pose: string; ariaLabel: string; ar?: boolean; onUnsupported?: () => void }>(function PostureViewer({ pose, ariaLabel, ar = true, onUnsupported }, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  const scene = useRef<PostureScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const poseRef = useRef(pose);
  poseRef.current = pose;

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
    (async () => {
      try {
        const mod = await import('./figure.ts');
        if (!alive || !host.current) return;
        const s = new mod.PostureScene(host.current);
        s.onLost = fail;
        scene.current = s;
        s.setPose(poseRef.current, true);
        s.start();
        ro = new ResizeObserver(() => s.resize());
        ro.observe(host.current);
        io = new IntersectionObserver(([e]) => (e.isIntersecting && !document.hidden ? s.start() : s.stop()), { threshold: 0.01 });
        io.observe(host.current);
        mo = new MutationObserver(() => s.setTheme(document.documentElement.classList.contains('dark')));
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        document.addEventListener('visibilitychange', onVis);
        await s.load();
        if (alive) setReady(true);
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
  }, []);

  useEffect(() => {
    scene.current?.setPose(pose);
  }, [pose]);

  return (
    <div ref={host} role="group" aria-label={ariaLabel} data-ready={ready ? 'true' : 'false'} data-testid="posture"
      className="wj-stage aspect-[4/5] sm:aspect-[16/11] min-h-[320px]">
      {failed ? <StageFallback kind="figure" ar={ar} /> : <div className="wj-stage-load" aria-hidden="true"><PersonStanding className="w-6 h-6" /></div>}
      <div className="wj-stage-veil" aria-hidden="true" />
    </div>
  );
});
