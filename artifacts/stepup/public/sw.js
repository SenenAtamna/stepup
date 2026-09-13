const CACHE_NAME = 'stepup-v3';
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
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});