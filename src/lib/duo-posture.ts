/*
 * iPhone Duo postures inside the Apple app (presentation only): the open book (two leaves on the hinge) and
 * «وضع الوقفة» (half open, hinge level). Both are read from what the app writes on <html>.
 */
import { useEffect, useState } from 'react';

const BOOK = '(orientation: landscape) and (min-width: 800px) and (min-height: 521px)';

const isBook = () => {
  const d = document.documentElement;
  return d.dataset.device === 'duo' && d.hasAttribute('data-native-shell') && window.matchMedia(BOOK).matches;
};

function useRootFlag(read: () => boolean, events: string[]) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => setOn(read());
    sync();
    const watch = new MutationObserver(sync);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-device', 'data-native-shell', 'data-duo-stand'] });
    for (const e of events) window.addEventListener(e, sync);
    return () => {
      watch.disconnect();
      for (const e of events) window.removeEventListener(e, sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return on;
}

export const useDuoBook = () => useRootFlag(isBook, ['resize']);
export const useDuoStand = () => useRootFlag(() => document.documentElement.hasAttribute('data-duo-stand'), ['duo-stand']);

/**
 * «ما يضيع مكانك»: folding or unfolding keeps the line the person was reading at the top. The same elements stay
 * in the page, only the scroller changes (the window when closed, a leaf when open), so the element is enough.
 */
export function useKeepPlace() {
  useEffect(() => {
    if (document.documentElement.dataset.device !== 'duo') return;
    let anchor: Element | null = null;
    let width = window.innerWidth;
    let frame = 0;
    const note = () => {
      frame = 0;
      if (window.innerWidth !== width) return; // mid-fold: the old anchor is the true one
      const main = document.getElementById('main-content');
      if (!main) return;
      const leaf = (main.querySelector('.wj-result, .wj-home') ?? main) as HTMLElement;
      const scrolled = window.scrollY || main.scrollTop || leaf.scrollTop;
      const box = leaf.getBoundingClientRect();
      const hit = scrolled > 24 ? document.elementFromPoint(box.left + box.width / 2, Math.max(box.top, 0) + 80) : null;
      anchor = hit && main.contains(hit) && hit !== main && hit !== leaf ? hit : null;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(note); };
    let later = 0;
    const onResize = () => {
      if (window.innerWidth === width) return; // the keyboard changes only the height
      window.clearTimeout(later);
      later = window.setTimeout(() => {
        width = window.innerWidth;
        if (anchor?.isConnected) anchor.scrollIntoView({ block: 'start' });
      }, 120);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onResize);
      window.clearTimeout(later);
      cancelAnimationFrame(frame);
    };
  }, []);
}
