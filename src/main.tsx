import { MotionConfig } from 'motion/react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './design/gold.css';
import './design/signature.css'; // «توقيع وجاهة»: keep last
import { installDuoMarkers } from './lib/duo-markers';
import { installDockMotion, installTabKeyboardInset } from './lib/dockMotion';
import { installGoldSheen } from './lib/goldSheen';

/* iPhone Duo markers before the first paint (read only by src/styles/duo.css). */
installDuoMarkers();

/* «الذهب الحي»: --gold-x follows scroll / pointer / tilt (never prompts). */
installGoldSheen();

/* Duo navigation capsule motion (presentation only): one sliding indicator and an instant press. */
installDockMotion({ dock: '.wj-duo-bar', link: '.wj-duo-tab', active: '.wj-duo-tab[aria-current="page"]' });
installDockMotion({ dock: '.wj-desk-nav', link: '.wj-desk-link', active: '.wj-desk-link[aria-current="page"]' });
installTabKeyboardInset();

/* After a deploy an open page may ask for a script of the previous build: reload once to the new build instead of a blank page. */
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'wijaha_chunk_reload';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch {
    /* storage unavailable: let the error surface */
  }
});

createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>);

// Offline support for the tools (production only, so development hot reload is unaffected).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
