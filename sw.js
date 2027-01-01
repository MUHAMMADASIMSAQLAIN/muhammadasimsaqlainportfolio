const CACHE_NAME = 'asim-portfolio-app-v32';
const APP_SHELL = [
  '/',
  '/index.html',
  '/install',
  '/install.html',
  '/downloader',
  '/downloader.html',
  '/prism',
  '/prism.html',
  '/manifest-v2.webmanifest',
  '/prism.webmanifest',
  '/assets/hero-fullbody.webp',
  '/assets/photo.webp',
  '/assets/as-crest.webp',
  '/assets/logo.webp',
  '/assets/proj-0-v2.webp',
  '/assets/proj-2-v2.webp',
  '/assets/proj-5.webp',
  '/assets/proj-6.webp',
  '/assets/proj-3-v2.webp',
  '/assets/proj-4-v2.webp',
  '/icons/as-crest-transparent.png',
  '/icons/prism-app-192.png',
  '/icons/prism-app-512.png',
  '/icons/as-crest-192.png',
  '/icons/as-crest-512.png',
  '/icons/as-crest-maskable-512.png',
  '/icons/as-crest-apple-180.png',
  '/favicon.ico'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Network-first (no-store) for web manifests so Chrome/WebAPK always sees updated icons immediately
  if (url.pathname.endsWith('.webmanifest')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(req)))
    );
    return;
  }

  // Stale-While-Revalidate for HTML documents: instant 0ms open from cache + background refresh
  if (
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html')
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // Never cache binary downloads or CV PDFs in SW so updates stay current
  if (url.pathname.startsWith('/downloads/') || url.pathname.endsWith('.pdf')) return;

  // Cache-first for /assets/*, /icons/*, and static files
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        });
      })
    )
  );
});
