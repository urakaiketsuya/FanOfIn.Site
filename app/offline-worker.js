// Vite supplies config with the matching HTML shell and hashed JS/CSS paths.
const prefix = "fanofin-shell-";
const cacheName = prefix + config.version;
const assets = new Set(config.assets);

self.addEventListener("install", event => {
  // addAll commits atomically. Keep the previous worker active if any file fails.
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    config.assets.map(path => new Request(path, { credentials: "omit", redirect: "error" })),
  )));
});

self.addEventListener("activate", event => {
  // Let the browser wait for older tabs to close before retiring their chunks.
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    // Make the first online tab usable offline without requiring a reload.
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && request.destination === "document") {
    // Leave downloads, APIs and published files alone, even when opened in a tab.
    if (/^\/(api|v1|data|catalog|assets|images|media|rewind-data|icons)(\/|$)/.test(url.pathname)) return;
    if (url.pathname !== "/index.html" && /\.[^/]+$/.test(url.pathname)) return;
    // Preserve online status codes, redirects and per-route HTML. On transport
    // failure React Router reads the original path, search and hash.
    event.respondWith(fetch(request).catch(() => new Response(config.shell, {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })));
  } else if (!url.search && assets.has(url.pathname)) {
    event.respondWith(caches.match(request, { cacheName }).catch(() => undefined).then(hit => hit ?? fetch(request)));
  }
});
