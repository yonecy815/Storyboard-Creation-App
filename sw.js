const CACHE = 'yonema-v1';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/storage.js',
  './js/undo.js',
  './js/lines.js',
  './js/viewport.js',
  './js/layers.js',
  './js/library.js',
  './js/material-layer.js',
  './js/text-layer.js',
  './js/prompt.js',
  './js/pages.js',
  './js/drive.js',
  './js/export.js',
  './js/canvas.js',
  './js/input.js',
  './js/app.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  // Google API系はキャッシュしない
  if (e.request.url.includes('googleapis.com') || e.request.url.includes('accounts.google.com')) {
    return;
  }
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});
