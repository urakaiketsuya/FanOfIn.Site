import { publishedAssetPath } from "@gatcg/shared";

export async function fetchPublished(path: string, init?: RequestInit, packed = import.meta.env?.PROD) {
  const asset = packed ? publishedAssetPath(path) : path;
  const response = await fetch(asset, init);
  if (asset === path || !response.ok || !response.body) return response;
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "Content-Type": "application/json" },
  });
}
