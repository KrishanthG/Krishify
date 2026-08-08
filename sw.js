// ============================================================
// Krishify PWA – Service Worker
// Built by Krishanth G
// ============================================================

const CACHE_NAME = 'krishify-shell-v1.2.0';
const RUNTIME_CACHE = 'krishify-runtime-v1.2.0';

// App Shell – files to pre-cache for instant loading
const APP_SHELL = [
  'index.html',
  'style.css',
  'app.js',
  'player.js',
  'api.js',
  'manifest.json',
  'icons/icon-192.png',
  'icons/icon-512.png'
];

// ──────────────── Install ────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Pre-caching App Shell');
      return cache.addAll(APP_SHELL).catch((err) => {
        console.warn('[SW] Some shell files could not be cached:', err);
      });
    })
  );
  self.skipWaiting();
});

// ──────────────── Activate ────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== RUNTIME_CACHE)
          .map((name) => {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          })
      );
    })
  );
  self.clients.claim();
});

// ──────────────── Fetch ────────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // API calls: Network first with cache fallback
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Media/Images: Stale While Revalidate
  if (request.destination === 'image' || url.hostname.includes('ytimg.com')) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // App Shell – Cache First
  event.respondWith(cacheFirst(request));
});

// Cache First strategy
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    return caches.match('index.html') || caches.match(request);
  }
}

// Stale-While-Revalidate strategy for images & static assets
async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request).then((networkResponse) => {
    if (networkResponse && networkResponse.status === 200) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  }).catch(() => null);

  return cached || fetchPromise;
}

// Network First strategy (for API)
async function networkFirst(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(RUNTIME_CACHE);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cached = await caches.match(request);
    return cached || new Response(JSON.stringify({ error: 'Offline' }), {
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// ──────────────── Push Notifications (future) ────────────────
self.addEventListener('push', (event) => {
  const data = event.data?.json() ?? { title: 'Krishify', body: 'New content available!' };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-72.png',
      vibrate: [100, 50, 100]
    })
  );
});
