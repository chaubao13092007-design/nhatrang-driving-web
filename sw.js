// Lưu tệp game trên máy người chơi: lần đầu tải từ GitHub, các lần sau mở gần như ngay, mạng chậm/rớt vẫn vào được.
// Mọi tệp trong src/ và assets/ có ?v=<mã nội dung> nên bản đã lưu không bao giờ cũ; đổi nội dung là đổi địa chỉ.
const CACHE = 'nhatrang-v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchRetry(req, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fetch(req); } catch (e) { if (i >= tries - 1) throw e; await sleep(600 * (i + 1)); }
  }
}
async function store(req, res) {
  if (!res.ok || res.status !== 200 || res.type !== 'basic') return;
  try {
    const c = await caches.open(CACHE);
    await c.put(req, res);
    const u = new URL(req.url);
    if (!u.searchParams.has('v')) return;
    for (const k of await c.keys()) { // bỏ bản cũ của cùng tệp
      const o = new URL(k.url);
      if (o.pathname === u.pathname && o.search !== u.search) c.delete(k);
    }
  } catch (_) { /* hết chỗ lưu: cứ chạy từ mạng */ }
}
async function cacheFirst(e) {
  const hit = await (await caches.open(CACHE)).match(e.request);
  if (hit) return hit;
  const res = await fetchRetry(e.request);
  e.waitUntil(store(e.request, res.clone()));
  return res;
}
async function pageFirst(e) { // trang chính: ưu tiên bản mới, mạng quá 6 giây thì dùng bản đã lưu
  const c = await caches.open(CACHE), key = new Request(new URL('./index.html', self.registration.scope));
  const net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) e.waitUntil(c.put(key, r.clone())); return r; });
  const hit = await c.match(key);
  if (!hit) return net;
  return Promise.race([net.catch(() => hit), sleep(6000).then(() => hit)]);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('nhatrang-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('range')) return;
  if (e.request.mode === 'navigate') e.respondWith(pageFirst(e));
  else if (u.searchParams.has('v') || u.pathname.includes('/vendor/')) e.respondWith(cacheFirst(e));
});
