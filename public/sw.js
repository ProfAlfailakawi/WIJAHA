/* WIJAHA service worker: lets pages and tools open without a connection once visited. Never caches API calls. */
// v2: drops v1, which could hold the app page saved under an old build's script name (a white page after a deploy).
// v4: keeps the «we are re-tying the thread» page, shown when the connection or the server is gone and the page was never visited.
const CACHE = 'wijaha-v4';
const UPDATING = ['/updating.html', '/updating.js', '/fonts/amiri-700.woff2', '/fonts/plex-400.woff2', '/fonts/plex-600.woff2'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // One missing file must not stop the worker from installing.
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all(UPDATING.map((file) => c.add(file).catch(() => undefined)))));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  if (req.mode === 'navigate') {
    // Network first so a fresh deploy is picked up; fall back to what was visited before.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }
          // The server is being replaced (502, 503, 504): the page as last seen, or the waiting page; never a bare error.
          if (res.status >= 502 && res.status <= 504) return firstOf(req, '/updating.html').then((hit) => hit || res);
          return res;
        })
        .catch(() => firstOf(req, '/tools', '/', '/updating.html').then((hit) => hit || Response.error())),
    );
    return;
  }
  // Static files: serve the cached copy at once and refresh it in the background.
  event.respondWith(
    caches.match(req).then((hit) => {
      const fresh = fetch(req)
        .then((res) => {
          // Only real files are kept: never an HTML page answered for a script, style or image.
          if (res.ok && !(res.headers.get('content-type') || '').includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => hit);
      return hit || fresh;
    }),
  );
});

/** The first of these that is kept. (`caches.match(a) || caches.match(b)` never reaches b: a promise is always truthy.) */
async function firstOf(...wanted) {
  for (const one of wanted) {
    const hit = await caches.match(one);
    if (hit) return hit;
  }
  return undefined;
}
