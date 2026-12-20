// 서버가 깨어나는 동안에는 마지막으로 저장해 둔 화면과 데이터를 먼저 보여줘요.
const C = "school-v2";
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(["/", "/manifest.json", "/icon-192.png"]))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith(".apk")) return;
  const wait = u.pathname.startsWith("/api/") ? 6000 : 3000; // 이 시간 안에 서버가 답이 없으면 저장해 둔 것을 보여줘요
  e.respondWith((async () => {
    const cache = await caches.open(C);
    const net = fetch(r).then(res => { if (res.ok) cache.put(r, res.clone()); return res; });
    const cached = await cache.match(r);
    if (!cached) return net;
    return Promise.race([net, new Promise(res => setTimeout(() => res(cached), wait))]).catch(() => cached);
  })());
});
