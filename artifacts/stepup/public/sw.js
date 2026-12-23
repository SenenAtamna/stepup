const CACHE_NAME = 'stepup-v13';
const APP_SHELL_URL = new URL('index.html', self.registration.scope).href;
const ASSET_PATHS = [
  './',
  'index.html',
  'manifest.json',
  'favicon-512.png?v=stepup-heart-v5',
  'apple-touch-icon.png',
  'favicon-192.png',
  'favicon-512.png',
  'favicon-maskable-192.png',
  'favicon-maskable-512.png'
];
const ASSETS = ASSET_PATHS.map(
  (assetPath) => new URL(assetPath, self.registration.scope).href,
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => cacheName.startsWith('stepup-') && cacheName !== CACHE_NAME)
            .map((cacheName) => caches.delete(cacheName)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);
  const isApiRequest =
    requestUrl.origin === self.location.origin &&
    /(?:^|\/)api(?:\/|$)/.test(requestUrl.pathname);
  const isSupabaseRequest =
    requestUrl.origin !== self.location.origin ||
    /\/(?:auth|rest|storage|functions|realtime)\/v1(?:\/|$)/.test(requestUrl.pathname);

  // Never use Cache Storage for APIs, Supabase, external origins, private
  // requests, or non-GET methods.
  if (
    event.request.method !== 'GET' ||
    isApiRequest ||
    isSupabaseRequest ||
    event.request.headers.has('authorization') ||
    event.request.cache === 'no-store'
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(event.request)) || (await cache.match(APP_SHELL_URL)) || Response.error();
      }),
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(event.request).then((response) => response || fetch(event.request)),
    ),
  );
});