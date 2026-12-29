// Vite supplies config with the matching HTML shell and hashed JS/CSS paths.
const prefix = "fanofin-shell-";
const cacheName = prefix + config.version;
const assets = new Set(config.assets);

function populate(cache, paths) {
  return cache.addAll(paths.map(path => new Request(path, { credentials: "omit", redirect: "error" })));
}

// Storage can be evicted independently of the worker and IndexedDB.
async function checkShell(online) {
  const cache = await caches.open(cacheName);
  const present = new Set((await cache.keys()).map(request => new URL(request.url).pathname));
  const missing = config.assets.filter(path => !present.has(path));
  if (missing.length && online) await populate(cache, missing);
  return !missing.length;
}

// A pre-PWA release has no registration code to retire this worker. Confirm
// both the old app shell and a removed script before giving up offline startup.
async function maintainShell(response) {
  if (!response.ok) return;
  if (response.status === 200 && !response.redirected &&
      response.headers.get("content-type")?.startsWith("text/html")) {
    const html = await response.clone().text();
    if (html.includes('<div id="root">') && html.includes('src="/assets/index-') &&
        !html.includes('rel="manifest"') && !html.includes("/manifest.webmanifest")) {
      const script = await fetch("/sw.js", { cache: "no-store", credentials: "omit", redirect: "error" });
      if ([404, 410].includes(script.status) && !self.registration.installing && !self.registration.waiting) {
        // Existing tabs can still need their chunks. Next activation prunes old shells.
        await self.registration.unregister();
        return;
      }
    }
  }
  await checkShell(true);
}

self.addEventListener("install", event => {
  // addAll commits atomically. Keep the previous worker active if any file fails.
  event.waitUntil(caches.open(cacheName).then(cache => populate(cache, config.assets)));
});

self.addEventListener("activate", event => {
  // Let the browser wait for older tabs to close before retiring their chunks.
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^fanofin-shell-[0-9a-f]{20}$/.test(key) && key !== cacheName).map(key => caches.delete(key)));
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
    const network = fetch(request);
    event.waitUntil(network.then(maintainShell).catch(() => {}));
    event.respondWith(network.catch(async () => {
      const ready = await checkShell(false).catch(() => false);
      const recovery = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Offline files unavailable · Fan of Insight</title>
        <style>
          body{background:#17191b;color:#f2f3f4;font:1rem/1.5 system-ui;margin:0}
          main{max-width:32rem;margin:8vh auto;padding:1.5rem}
          h1{font-size:1.5rem}button{background:#a4c8e1;color:#17191b;font:inherit;font-weight:600;
          min-height:48px;border:0;border-radius:.5rem;padding:0 1rem}
          button:focus-visible{outline:3px solid white;outline-offset:4px}
        </style><main><h1>Offline files unavailable</h1>
        <p>Reconnect and reload to restore offline browsing.</p>
        <button onclick="location.reload()">Reload page</button></main></html>`;
      return new Response(ready ? config.shell : recovery, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }));
  } else if (!url.search && assets.has(url.pathname)) {
    event.respondWith(caches.match(request, { cacheName }).catch(() => undefined).then(hit => hit ?? fetch(request)));
  }
});
