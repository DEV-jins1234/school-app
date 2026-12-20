// 서버가 깨어나는 동안에는 마지막으로 저장해 둔 화면과 데이터를 먼저 보여주고, 새 데이터가 오면 화면에 알려줘요.
const C = "school-v3";
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(["/", "/manifest.json", "/icon-192.png"]))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.endsWith(".apk")) return;
  const isApi = u.pathname.startsWith("/api/"), wait = isApi ? 6000 : 3000;
  e.respondWith((async () => {
    const cache = await caches.open(C);
    const net = fetch(r).then(res => { if (res.ok) cache.put(r, res.clone()); return res; });
    const cached = await cache.match(r);
    if (!cached) return net;
    let servedCache = false;
    const timeout = new Promise(res => setTimeout(() => { servedCache = true; res(cached); }, wait));
    net.then(() => {
      if (servedCache && isApi) clients.matchAll().then(cs => cs.forEach(c => c.postMessage({type:"fresh", url:r.url})));
    }).catch(() => {});
    return Promise.race([net, timeout]).catch(() => cached);
  })());
});
