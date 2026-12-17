// 앱 파일은 기기에 두고, 본 지도 조각은 2,000장까지 남긴다. 신호가 없는 산속에서도 본 자리는 열린다.
const SHELL = 'tm-68b4830657', FILES = ["/","/assets/app-efc2b681eb.js","/data/places.json?v=9fb8ed2f","/data/digs.json?v=9fb8ed2f","/data/adm.json?v=9fb8ed2f"], TILES = 'tm-tiles', MAX = 2000; let n = 0;
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SHELL && x !== TILES).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
const keep = async (name, req, res) => { const c = await caches.open(name); await c.put(req, res); if (name === TILES && ++n % 100 === 0) { const k = await c.keys(); for (let i = 0; i < k.length - MAX; i++) await c.delete(k[i]); } };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (u.host === 'xdworld.vworld.kr') return e.respondWith(caches.open(TILES).then((c) => c.match(r.url)).then((hit) => {
    const old = hit && Date.now() - Date.parse(hit.headers.get('date') || 0) > 30 * 864e5; if (hit && !old) return hit;
    return fetch(r).then((x) => { if (x.ok) e.waitUntil(keep(TILES, r.url, x.clone())); return x; }).catch((x) => { if (hit) return hit; throw x; });
  }));
  if (u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (r.mode === 'navigate') { if (u.pathname === '/' || u.pathname.startsWith('/spot/')) e.respondWith(fetch(r).catch(() => caches.match('/'))); return; }
  if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/data/')) e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((x) => { if (x.ok) e.waitUntil(keep(SHELL, r, x.clone())); return x; })));
});
