/* Çevrimdışı önbellek (uygulama kabuğu). Sürüm değiştikçe CACHE adını artırın. */
const CACHE = "ipek-pt-v6";
const SHELL = ["config.js", "css/style.css", "css/fonts.css", "js/icons.js", "js/defaults.js", "js/store.js", "js/app.js", "js/landing.js", "js/vendor/supabase.js", "manifest.webmanifest", "assets/icon.svg", "assets/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // Supabase vb. dış istekler önbelleğe alınmaz
  // Önce ağ, yoksa önbellek (güncellemeler hemen görünür)
  e.respondWith(fetch(e.request).then(r => { if (r.ok && !r.redirected && r.type === "basic") { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
