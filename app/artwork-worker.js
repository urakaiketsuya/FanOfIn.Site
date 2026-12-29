// Included in sw.js by offlineShell.ts. No prefetching or account resources.
const art = config.artworkCache;
const hour = 3_600_000;
let writes = Promise.resolve();

function isArtwork(request, url) {
  if (request.destination !== "image" || request.headers.has("Range") ||
      request.headers.has("Authorization") || request.cache === "no-store") return false;
  if (url.origin === self.location.origin) {
    return !url.search && /^\/images\/spoilers\/[\w.-]+\.(webp|png|jpe?g)$/i.test(url.pathname);
  }
  return url.origin === "https://api.gatcg.com" && /^\/cards\/images\/[\w-]+\.jpg$/.test(url.pathname)
    && (!url.search || url.search === "?rounded=true");
}

function lifetime(response) {
  const policy = response.headers.get("Cache-Control") ?? "";
  if (response.status !== 200 || response.redirected || response.type === "opaque" ||
      /\b(private|no-store|no-cache|must-revalidate)\b/i.test(policy) ||
      !/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get("Content-Type") ?? "") ||
      Number(response.headers.get("Content-Length")) > art.maxImageBytes) return 0;
  const seconds = policy.match(/(?:^|,)\s*max-age=(\d+)/i)?.[1];
  const age = Math.max(0, Date.now() - (Date.parse(response.headers.get("Date")) || Date.now()));
  return Math.max(0, Math.min(4 * hour, (seconds === undefined ? hour : Number(seconds) * 1000) - age));
}

// Cache.keys() returns requests in insertion order. Store the measured size on
// each local key so trimming doesn't read image bodies or need another database.
async function saveArtwork(cache, url, blob, freshUntil) {
  if (!blob.size || blob.size > art.maxImageBytes) return;
  const estimate = await navigator.storage?.estimate?.();
  if (estimate && estimate.quota - estimate.usage < art.reserveBytes + blob.size) return;
  const keys = (await cache.keys()).filter(key => key.url !== url);
  let bytes = keys.reduce((total, key) => total + Number(key.headers.get(art.bytesHeader)), blob.size);
  while (keys.length >= art.maxEntries || bytes > art.maxBytes) {
    const oldest = keys.shift();
    await cache.delete(oldest);
    bytes -= Number(oldest.headers.get(art.bytesHeader));
  }
  const key = new Request(url, { credentials: "omit", headers: { [art.bytesHeader]: String(blob.size) } });
  await cache.put(key, new Response(blob, { headers: { "X-Artwork-Fresh-Until": String(freshUntil) } }));
}

async function artworkResponse(event) {
  const { request } = event;
  // Hold the original handle through the write. Clearing artwork detaches it,
  // so pending loads cannot repopulate a newly created cache.
  const cache = await caches.open(art.name).catch(() => undefined);
  const hit = await cache?.match(request.url).catch(() => undefined);
  const freshUntil = Number(hit?.headers.get("X-Artwork-Fresh-Until"));
  if (hit && freshUntil > Date.now() && request.cache === "default") return hit;

  let response;
  try {
    // Readable CORS responses avoid the large quota padding of opaque images.
    response = await fetch(new Request(request, { mode: "cors", credentials: "omit" }));
  } catch (error) {
    if (hit && Date.now() - freshUntil < 30 * 24 * hour) return hit;
    // Preserve native display when a remote server doesn't allow CORS.
    if (request.mode !== "no-cors" || !navigator.onLine || new URL(request.url).origin === self.location.origin) throw error;
    return fetch(new Request(request, { credentials: "omit" }));
  }
  const ttl = lifetime(response);
  if (cache && ttl) {
    const body = response.clone().blob().catch(() => undefined);
    const expires = Date.now() + ttl;
    // Serialize admission and eviction across tabs, outside the display path.
    writes = writes.then(async () => {
      const blob = await body;
      if (blob) await saveArtwork(cache, request.url, blob, expires);
    }).catch(() => {});
    event.waitUntil(writes);
  } else if (hit && (response.ok || response.status === 404 || response.status === 410)) {
    writes = writes.then(() => cache.delete(request.url)).catch(() => {});
    event.waitUntil(writes);
  }
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method === "GET" && isArtwork(request, new URL(request.url))) {
    event.respondWith(artworkResponse(event));
  }
});
