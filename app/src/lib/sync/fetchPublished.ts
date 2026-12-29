import { publishedAssetPath } from "@gatcg/shared";

export async function fetchPublished(path: string, init?: RequestInit, packed = import.meta.env?.PROD) {
  const asset = packed ? publishedAssetPath(path) : path;
  const response = await fetch(asset, init);
  if (asset === path) return response;
  // An already-open client can outlive a switch back to a plain JSON origin.
  // Never mask outages, denied requests or corrupt gzip as a format change.
  if (response.status === 404 || response.status === 410) return fetch(path, init);
  if (!response.ok || !response.body) return response;
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "Content-Type": "application/json" },
  });
}
