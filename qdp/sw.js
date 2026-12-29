// La page s'ouvre même sans réseau ; les vidéos, trop lourdes, ne sont pas gardées.
const C = "qdp-1";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(["./", "local.js", "stats.js", "commentaires.js", "donnees.json", "banniere.jpg", "splitlings.jpg", "remonte.jpg", "versio.jpg", "pompon.jpg", "cavale.jpg", "icone-192.png"]))); });
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;
  const lourd = e.request.url.endsWith(".bin");
  e.respondWith(fetch(e.request, lourd ? {} : { cache: "no-cache" }).then(r => {
    if (r.ok && +r.headers.get("content-length") < 2e6){ const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
