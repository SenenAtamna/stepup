const CACHE_NAME = 'stepup-v4';
const ASSET_PATHS = [
  './',
  'index.html',
  'manifest.json',
  'favicon.svg',
  'favicon.png',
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
    })
  );
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);
  const isApiRequest =
    requestUrl.origin === self.location.origin &&
    (requestUrl.pathname.includes('/api/') || requestUrl.pathname.endsWith('/api'));

  // API responses contain user-specific state. Never serve them from the
  // offline shell cache, even if a previous worker version cached a match.
  if (
    event.request.method !== 'GET' ||
    isApiRequest ||
    event.request.cache === 'no-store'
  ) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});