// Files without a hash in their name (models/body/*, vendor/*) are cache-first without revalidation:
// changing any of them REQUIRES bumping VERSION. Vite-hashed assets/* are safe.
const VERSION = 'gb-v7';
const ASSETS = []; // the hashed build output, filled in by scripts/sw-precache.js during `npm run build`
const ROOT = new URL('./', self.registration.scope).pathname;
const isAppShell = (u) => u.pathname === ROOT || u.pathname === ROOT + 'index.html';
const SHELL = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
// Parametric body assets of the coach: fetched before the worker controls the first visit, so cache them here. One by one
// and best effort: a missing file must not break the install.
const BODY = ['./models/body/body.json', './models/body/body.bin'];
// Cloudflare may add `Vary`, which would make offline lookups of precached files miss.
const lookup = (req) => caches.match(req, { ignoreVary: true });
const isHtml = (r) => (r.headers.get('content-type') || '').includes('text/html');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll([...SHELL, ...ASSETS]) // all or nothing: a partial shell would not work offline
      .then(() => Promise.all(BODY.map((u) => c.add(u).catch(() => {})))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const keep = new Set(ASSETS.map((u) => new URL(u, self.registration.scope).href));
  const prune = () => caches.open(VERSION).then((c) => c.keys().then((reqs) => Promise.all(
    reqs.filter((r) => ASSETS.length && new URL(r.url).pathname.startsWith(ROOT + 'assets/') && !keep.has(r.url)).map((r) => c.delete(r)))));
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(prune).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.protocol === 'blob:') return; // never touch IndexedDB/blob media
  if (req.mode === 'navigate') {
    const shell = isAppShell(url);
    e.respondWith(fetch(req).then((r) => { if (shell && r.ok && !r.redirected) { const c = r.clone(); caches.open(VERSION).then((x) => x.put('./', c)); } return r; })
      .catch(() => (shell ? lookup('./') : lookup(req).then((hit) => hit || lookup('./')))));
    return;
  }
  if (req.headers.has('range')) return;
  e.respondWith(lookup(req).then((hit) => hit || fetch(req).then((r) => {
    // An HTML body here is a login or error page, never the requested file. A quota failure just means a refetch.
    if (r.ok && !isHtml(r)) { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)).catch(() => {}); }
    return r;
  })));
});
