const CACHE = 'slotzo-shell-v2';
const SHELL = ['/', '/index.html', '/style.css', '/login.js', '/lucide.js', '/slotzo-brand.png', '/court.svg', '/m.woff2', '/manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.delete('slotzo-shell-v1').then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin || new URL(request.url).pathname.startsWith('/api/')) return;
  if (!SHELL.includes(new URL(request.url).pathname)) return;
  event.respondWith(fetch(request).catch(async () =>
    (await caches.match(new URL(request.url).pathname)) || Response.error()));
});
