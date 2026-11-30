/* The Beast animator — Versioned Bandwidth-Saving Service Worker */
const CACHE_PREFIX = 'beast-animator';
const CACHE_BASE_VERSION = 1;
const APP_SEMVER = '1.0.0';
const PRECACHE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
];

const swUrl = new URL(self.location.href);
const CLIENT_REV = swUrl.searchParams.get('rev') || '0';
const EFFECTIVE_VERSION = `v${CACHE_BASE_VERSION}.${CLIENT_REV}`;

const APP_CACHE = `${CACHE_PREFIX}-app-${EFFECTIVE_VERSION}`;
const WASM_CACHE = `${CACHE_PREFIX}-wasm-${EFFECTIVE_VERSION}`;
const MODELS_CACHE = `${CACHE_PREFIX}-models-${EFFECTIVE_VERSION}`;
const ACTIVE_CACHES = new Set([APP_CACHE, WASM_CACHE, MODELS_CACHE]);

function isCacheableResponse(res) {
  return Boolean(res && (res.status === 200 || res.type === 'opaque'));
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const networkRes = await fetch(request);
  if (isCacheableResponse(networkRes)) {
    try {
      await cache.put(request, networkRes.clone());
    } catch {
      // Ignore quota or unsupported scheme errors safely
    }
  }
  return networkRes;
}

async function networkFirst(request, cacheName, fallbackUrl) {
  const cache = await caches.open(cacheName);
  try {
    const networkRes = await fetch(request);
    if (isCacheableResponse(networkRes)) {
      try {
        await cache.put(request, networkRes.clone());
      } catch {
        // Ignore quota errors safely
      }
    }
    return networkRes;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw new Error('Network unavailable and resource not cached');
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await Promise.allSettled(
        PRECACHE_ASSETS.map(async (url) => {
          const req = new Request(url, { cache: 'reload' });
          const res = await fetch(req);
          if (isCacheableResponse(res)) {
            await cache.put(req, res);
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (key.startsWith(`${CACHE_PREFIX}-`) && !ACTIVE_CACHES.has(key)) {
            return caches.delete(key);
          }
          return Promise.resolve(false);
        }),
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const client of clients) {
        client.postMessage({
          type: 'BEAST_CACHE_ACTIVATED',
          version: EFFECTIVE_VERSION,
          baseVersion: CACHE_BASE_VERSION,
          clientRev: Number(CLIENT_REV) || 0,
          semver: APP_SEMVER,
        });
      }
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept service worker script requests themselves
  if (url.origin === self.location.origin && url.pathname === '/sw.js') {
    return;
  }

  // 1. Heavy MediaPipe WASM runtime -> Cache-First (saves ~11 MB per session)
  if (
    (url.origin === self.location.origin && url.pathname.startsWith('/mediapipe/wasm/')) ||
    (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('@mediapipe/tasks-vision'))
  ) {
    event.respondWith(cacheFirst(request, WASM_CACHE));
    return;
  }

  // 2. Heavy MediaPipe .task ML weights & Google Fonts -> Cache-First (saves ~15+ MB per session)
  if (
    url.hostname === 'storage.googleapis.com' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(cacheFirst(request, MODELS_CACHE));
    return;
  }

  // Only handle same-origin app files beyond this point
  if (url.origin !== self.location.origin) return;

  // 3. Vite dev/source endpoints -> Network-First so code updates appear immediately
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.includes('/node_modules/')
  ) {
    event.respondWith(networkFirst(request, APP_CACHE));
    return;
  }

  // 4. HTML / Navigation -> Network-First with offline shell fallback
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(networkFirst(request, APP_CACHE, '/'));
    return;
  }

  // 5. Production hashed /assets/* & static PWA assets -> Cache-First
  if (
    url.pathname.startsWith('/assets/') ||
    /\.(js|css|png|svg|ico|woff2?|glb|wasm|webmanifest)$/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirst(request, APP_CACHE));
  }
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'GET_CACHE_STATS') {
    event.waitUntil(
      (async () => {
        let entryCount = 0;
        let estimatedBytes = 0;
        const cacheDetails = {};

        for (const name of ACTIVE_CACHES) {
          const exists = await caches.has(name);
          if (!exists) {
            cacheDetails[name] = 0;
            continue;
          }
          const cache = await caches.open(name);
          const reqs = await cache.keys();
          cacheDetails[name] = reqs.length;
          entryCount += reqs.length;
          for (const req of reqs) {
            const res = await cache.match(req);
            if (!res) continue;
            const lenHeader = res.headers.get('content-length');
            if (lenHeader) {
              const n = Number.parseInt(lenHeader, 10);
              if (Number.isFinite(n)) {
                estimatedBytes += n;
                continue;
              }
            }
            try {
              const buf = await res.clone().arrayBuffer();
              estimatedBytes += buf.byteLength;
            } catch {
              // Opaque response size cannot be measured directly
            }
          }
        }

        const payload = {
          version: EFFECTIVE_VERSION,
          baseVersion: CACHE_BASE_VERSION,
          clientRev: Number(CLIENT_REV) || 0,
          semver: APP_SEMVER,
          entryCount,
          estimatedBytes,
          cacheDetails,
        };
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage(payload);
        } else if (event.source) {
          event.source.postMessage({ type: 'BEAST_CACHE_STATS', ...payload });
        }
      })(),
    );
    return;
  }

  if (data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith(`${CACHE_PREFIX}-`))
            .map((k) => caches.delete(k)),
        );
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ cleared: true });
        }
      })(),
    );
  }
});
