// Service worker: aplikacja otwiera się bez internetu i może pokazywać powiadomienia systemowe na iOS.
// Strona zawsze najpierw z sieci (nowa wersja wchodzi od razu), a pliki z numerem wersji z pamięci. Danych z Google nie dotyka.
const BUILD = '20261230140825', CACHE = 'kal-app-' + BUILD, V = '?v=' + BUILD;
const JS = ['google-shim', 'chrome', 'main', 'accounts', 'api', 'convert', 'dates', 'db', 'dragsort', 'emoji-data', 'fireworks', 'notify', 'panels', 'parser-en', 'parser', 'places', 'repeat', 'rrule', 'sheets', 'sound', 'store', 'tasks', 'tasksheets', 'timepick', 'ui', 'views/agenda', 'views/grid', 'views/month', 'views/tasks', 'views/year'];
const CORE = ['./', 'app.css' + V, ...JS.map((x) => `js/${x}.js${V}`)];
const EXTRA = ['manifest.json' + V, 'icons/icon-192.png', 'icons/apple-touch-icon.png', ...['barlow-cond-800i', 'chakra-700', 'figtree', 'jersey-15', 'marcellus', 'playfair-italic', 'press-start'].flatMap((x) => [`fonts/${x}.woff2`, `fonts/${x}-ext.woff2`])];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE), get = async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u); await c.put(u, r); };
    await Promise.all(CORE.map(get)); await Promise.allSettled(EXTRA.map(get));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('kal-app-') && k !== CACHE) await caches.delete(k); await self.clients.claim(); })());
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.searchParams.has('check')) return; // Google i sprawdzanie nowej wersji idą prosto do sieci
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      const page = async () => (await caches.open(CACHE)).match('./');
      const net = fetch(u.href, { cache: 'no-cache' }).then((r) => (r.ok ? r : Promise.reject(new Error('http'))));
      const slow = new Promise((res) => setTimeout(res, 4000)).then(page).then((r) => r || net); // bardzo słaby zasięg: po 4 s kopia z telefonu
      try { return await Promise.race([net, slow]); } catch { return (await page()) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => (await (await caches.open(CACHE)).match(e.request)) || fetch(e.request))());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const openKey = e.notification.data?.evKey;
  e.waitUntil((async () => {
    const w = (await self.clients.matchAll({ type: 'window' }))[0];
    if (w) { await w.focus(); if (openKey) w.postMessage({ openKey }); } else await self.clients.openWindow('./');
  })());
});
