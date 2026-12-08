/* sw.js — Eat2Beat Sickness service worker (v1.10.0). Offline app shell + data.
 * Filename is intentionally unversioned so the registration URL stays stable;
 * bump VERSION (and ASSETS) together with the versioned asset filenames. */
'use strict';
const VERSION = '1.10.0';
const CACHE = 'eat2beat-v' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/eat2beat_v1.10.0.css',
  './js/eat2beat-i18n_v1.10.0.js',
  './js/eat2beat-data_v1.10.0.js',
  './js/eat2beat-core_v1.10.0.js',
  './js/eat2beat-qr_v1.10.0.js',
  './js/eat2beat_v1.10.0.js',
  // [v1.2.0] data loaded on demand by the app; precached so the app works offline after one visit
  './data/foods_v1.10.0.json',
  './data/recipes_v1.10.0.json',
  './data/i18n_es_v1.10.0.json',
  './data/i18n_zh_v1.10.0.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('eat2beat-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first for navigations (with timeout) so updates land; cache-first for static assets.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never proxy/cache third-party requests (e.g. Open Food Facts)

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), NAV_TIMEOUT_MS);
      try {
        // [v1.1.0] Re-issue by URL instead of fetch(req, init): building a request from a
        // mode:'navigate' Request plus an init object throws in older WebKit/Firefox, which
        // made every navigation fall back to the cached shell so updates never arrived.
        // cache:'no-cache' revalidates with the server instead of reusing the HTTP cache.
        const res = await fetch(req.url, { signal: ctrl.signal, credentials: 'same-origin', cache: 'no-cache' });
        if (res.ok && res.type === 'basic') { // [v1.1.0] never cache opaque/redirected responses as the shell
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
        }
        return res;
      } catch (err) {
        return (await caches.match('./index.html')) || Response.error();
      } finally {
        clearTimeout(timer);
      }
    })());
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});

// [v1.2.0] Reminder notifications: focus an open window (or open one) on tap.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || './#today';
  const target = new URL(raw, self.registration.scope);
  if (target.origin !== self.location.origin) return; // only ever open our own pages
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope) && 'focus' in w) { await w.focus(); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target.href);
  })());
});
