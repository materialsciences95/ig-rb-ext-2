// The app's own page, kept on the phone: with the server out of reach it still opens,
// and the captures kept on the phone (the Saved tab) can be read. Nothing else is kept
// here, and nothing but this server's own files passes through.
const CACHE = 'capture-shell-v1';
const SHELL = ['/', '/icon.png', '/manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || !SHELL.includes(url.pathname)) return;
  // The server's copy when it answers (a change shows at once), the kept one when it doesn't.
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(url.pathname, copy));
    }
    return response;
  }, () => caches.match(url.pathname)));
});
