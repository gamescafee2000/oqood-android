// Service Worker: يخزن ملفات الواجهة لتفتح البرنامج بسرعة
// ملاحظة: بيانات العقود تجي من Firebase، فما نخزنها هنا.
const CACHE = 'oqood-shell-v1';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './css/sheets.css',
  './js/version.js',
  './js/xlsx.js',
  './js/templates.js',
  './js/firebase-store.js',
  './js/local-store.js',
  './js/app.js',
  './vendor/firebase-app-compat.js',
  './vendor/firebase-auth-compat.js',
  './vendor/firebase-firestore-compat.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // فقط الملفات من نفس الموقع. أي شي ثاني (Firebase وغيره) يروح للشبكة مباشرة
  if (url.origin !== self.location.origin) return;

  // الشبكة أولاً، والكاش إذا ما فيه إنترنت
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
