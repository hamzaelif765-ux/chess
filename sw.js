// Service worker: precache everything, then serve cache-first so the app works offline.
// Bump VERSION whenever you change any file, so phones pick up the update.
const VERSION = 'split-chess-v2';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.json',
  'chess.js',
  'stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'
];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
