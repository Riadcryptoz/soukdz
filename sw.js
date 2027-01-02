/* SoukDZ International service worker: app-shell cache only.
   API responses are NEVER cached (listings/stores/ratings must stay live and honest). */
const CACHE = 'soukdz-shell-v4';
const PRECACHE = ['/', '/index.html', '/app.js', '/app.css', '/theme-init.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
/* Lazy modules: cached at runtime on first use, never precached (weak phones). */
const SHELL = PRECACHE.concat(['/i18n-fr.js', '/i18n-en.js', '/stores.js', '/extras.js']);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // fonts/maps/stores: network as-is
  if (url.pathname.startsWith('/api/')) return;          // never cache API data
  if (req.mode === 'navigate') {
    // Network-first so a fresh deploy is seen immediately; shell is offline fallback.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && String(res.headers.get('content-type') || '').includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && SHELL.includes(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }))
  );
});
