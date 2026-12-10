// R.A.D.A.R. service worker v0.4.1 — la app abre al instante y sin conexión.
// Estrategia: se sirve lo guardado y se actualiza en segundo plano (la versión nueva se ve en la siguiente apertura).
// Los datos NO pasan por acá: viven en el navegador (localStorage) y, si querés, en tu Drive.
const CACHE = "radar-v0.4.1";
const CHARS = Array.from({ length: 100 }, (_, i) => `characters/character_${String(i + 1).padStart(3, "0")}.png`);
const CORE = ["./", "index.html", "app.js", "config.js", "css/radar.css", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", ...CHARS];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request);
    const net = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || c.match("index.html");
  }));
});
