import React, { useEffect, useRef, useState } from 'react';

/**
 * Sticky section tabs for long pages: a horizontally scrolling strip under the top bar that jumps to
 * each section and highlights the one being read. Presentation only.
 */
export function SectionTabs({ items, label }: { items: Array<{ id: string; label: string }>; label: string }) {
  const [active, setActive] = useState(items[0]?.id ?? '');
  const stripRef = useRef<HTMLUListElement>(null);
  const key = items.map((i) => i.id).join('|');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: '-120px 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const el = stripRef.current?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [active]);

  const go = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const top = el.getBoundingClientRect().top + window.scrollY - 128;
    window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    setActive(id);
  };

  return (
    <nav aria-label={label} className="wj-sectiontabs no-print">
      <ul ref={stripRef}>
        {items.map((s) => (
          <li key={s.id}>
            <a href={`#${s.id}`} data-tab={s.id} aria-current={active === s.id ? 'true' : undefined} onClick={go(s.id)}>
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
