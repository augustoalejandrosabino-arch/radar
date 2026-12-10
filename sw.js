// R.A.D.A.R. service worker v0.3.0 — caché de la app para uso sin conexión.
// Los datos NO pasan por acá: viven en el navegador (localStorage).
const CACHE = "radar-v0.3.0";
const CHARS = Array.from({ length: 100 }, (_, i) => `characters/character_${String(i + 1).padStart(3, "0")}.png`);
const CORE = ["./", "index.html", "app.js", "css/radar.css", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", ...CHARS];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match("index.html"))));
});
