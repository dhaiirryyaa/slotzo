const CACHE = 'slotzo-shell-v5';
const SHELL = [
  '/',
  '/index.html',
  '/mobile.html',
  '/style.css',
  '/mobile.css',
  '/appearance.css',
  '/appearance.js',
  '/hub.css',
  '/plans.css',
  '/desk.css',
  '/surveys.css',
  '/login.js',
  '/lucide.js',
  '/slotzo-brand.png',
  '/court.svg',
  '/m.woff2',
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (!SHELL.includes(url.pathname)) return;
  event.respondWith(fetch(request).catch(async () =>
    (await caches.match(url.pathname)) || Response.error()));
});
