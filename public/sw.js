// PokéWorms PWA Service Worker v2
// - Network-First for navigations (never caches ?sala= invite query URLs)
// - Cache-First for immutable hashed JS/CSS bundles and static sprites (respects Caddy immutable)
// - NEVER intercepts HTTP Range requests or /audio/ streaming (prevents broken 206 audio seeking!)
// - Bounded cache eviction (max 120 entries) so old hashed deploys never accumulate forever.
const CACHE_NAME = 'pokeworms-pwa-v2';
const MAX_CACHE_ENTRIES = 120;
const CORE_SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.webp'];

async function trimCache(cacheName) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > MAX_CACHE_ENTRIES) {
      const overflow = keys.length - MAX_CACHE_ENTRIES;
      await Promise.all(keys.slice(0, overflow).map((k) => cache.delete(k)));
    }
  } catch {
    // Ignore cache quota errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_SHELL)).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // Never intercept Range requests or audio streams (206 Partial Content cannot be cached)
  if (req.headers.has('range')) return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/matchmake/') ||
    url.pathname.startsWith('/audio/')
  ) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only cache the clean root shell, never ?sala= or ?grupo= invite query URLs
          if (res && res.status === 200 && !url.search) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }

  // Skip caching arbitrary query-string requests
  if (url.search) return;

  // Cache-First for static immutable assets (/assets/*, /sprites/*, /icons/*)
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/sprites/') ||
    url.pathname.startsWith('/icons/');

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(req, copy).then(() => trimCache(CACHE_NAME)))
              .catch(() => undefined);
          }
          return res;
        });
      }),
    );
  }
});
