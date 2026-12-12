// PokéWorms PWA Service Worker v4
// - Network-First for navigations (never caches ?sala= invite query URLs; protects app shell from eviction)
// - Cache-First ONLY for immutable Vite content-hashed /assets/* bundles
// - Stale-While-Revalidate for unhashed /sprites/*, /icons/*, /audio/sfx/* and /audio/voice/* (offline-ready SFX)
// - Rejects text/html responses on non-navigation fetches (prevents 404 HTML fallback cache poisoning!)
// - NEVER intercepts HTTP Range requests or /audio/music/ streaming (prevents broken 206 audio seeking!)
const CACHE_NAME = 'pokeworms-pwa-v4';
// Sprites (~290) + compressed SFX/voice (~345, ~8 MB) + hashed bundles all fit comfortably
const MAX_CACHE_ENTRIES = 900;
const CORE_SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.webp'];
const PROTECTED_PATHS = new Set(['/', '/index.html', '/manifest.webmanifest']);

function isHtmlResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

async function trimCache(cacheName) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= MAX_CACHE_ENTRIES) return;
    let toDelete = keys.length - MAX_CACHE_ENTRIES;
    const deletions = [];
    for (let i = 0; i < keys.length && toDelete > 0; i++) {
      const keyUrl = new URL(keys[i].url);
      if (PROTECTED_PATHS.has(keyUrl.pathname)) continue;
      deletions.push(cache.delete(keys[i]));
      toDelete--;
    }
    await Promise.all(deletions);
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
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/matchmake' ||
    url.pathname.startsWith('/matchmake/') ||
    url.pathname.startsWith('/audio/music/')
  ) {
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only cache the clean root shell, never ?sala= or ?grupo= invite query URLs
          if (res && res.status === 200 && !url.search && isHtmlResponse(res)) {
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

  // Cache-First ONLY for immutable content-hashed Vite bundles (/assets/*)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200 && res.type === 'basic' && !isHtmlResponse(res)) {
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
    return;
  }

  // Stale-While-Revalidate for unhashed sprites & icons so updated art reaches players promptly
  if (
    url.pathname.includes('/art/') ||
    url.pathname.includes('/fonts/') ||
    url.pathname.startsWith('/sprites/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/audio/sfx/') ||
    url.pathname.startsWith('/audio/voice/')
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((res) => {
              if (res && res.status === 200 && res.type === 'basic' && !isHtmlResponse(res)) {
                cache
                  .put(req, res.clone())
                  .then(() => trimCache(CACHE_NAME))
                  .catch(() => undefined);
              }
              return res;
            })
            .catch(() => cached);
          return cached || networkPromise;
        }),
      ),
    );
  }
});
