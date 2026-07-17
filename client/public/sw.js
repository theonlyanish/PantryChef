const CACHE_NAME = 'pantrychef-v2';
const STATIC_ASSETS = [
  '/',
  '/index.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Drop every cached /api/ GET response. Called after a successful mutation so the
// offline fallback below can never serve inventory that predates a known write.
async function invalidateApiCache() {
  const cache = await caches.open(CACHE_NAME);
  const requests = await cache.keys();
  await Promise.all(
    requests
      .filter((req) => new URL(req.url).pathname.startsWith('/api/'))
      .map((req) => cache.delete(req))
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.pathname.startsWith('/api/')) {
    if (request.method === 'GET') {
      // Network-first: fresh data when online, last-known-good cache when offline.
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => caches.match(request))
      );
    } else {
      // Mutation (POST/PATCH/PUT/DELETE): never served from cache. On success,
      // invalidate cached API GETs so stale reads can't survive the write.
      event.respondWith(
        fetch(request).then((response) => {
          if (response.ok) {
            event.waitUntil(invalidateApiCache());
          }
          return response;
        })
      );
    }
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
      return cached || networkFetch;
    })
  );
});
