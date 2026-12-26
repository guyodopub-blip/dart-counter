/**
 * Service worker — offline support.
 * Strategy:
 *  - On install, pre-cache the whole app shell (the app is small and fully static).
 *  - Navigations: network first, fall back to cached index.html (SPA) when offline.
 *  - Other GET requests: cache first, then network (and store the response).
 * Bump CACHE_VERSION whenever you change a file so clients pick up the new version.
 */
const CACHE_VERSION = 'out-v1.2.1';

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/app.css',
  '/js/app.js',
  '/js/store.js',
  '/js/stats.js',
  '/js/ui.js',
  '/js/i18n.js',
  '/js/celebrate.js',
  '/js/fx.js',
  '/js/games/common.js',
  '/js/games/x01.js',
  '/js/games/cricket.js',
  '/js/games/atw.js',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Remove caches from older versions
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put('/index.html', copy));
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Optional user media (public/media/): network first so a file added later is picked up,
  // cache only real successful responses, fall back to the cache offline.
  if (new URL(req.url).pathname.startsWith('/media/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) =>
      cached ||
      fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
    )
  );
});
