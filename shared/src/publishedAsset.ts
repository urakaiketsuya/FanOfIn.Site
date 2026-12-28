// Keep bootstrap, release smoke probes and unrelated public JSON at stable URLs.
// Pages serves .bin as opaque bytes without implicit Content-Encoding.
export function publishedAssetPath(path: string): string {
  if (!path.endsWith(".json") || !/^\/data\/(analysis|omnidex|shoutatyourdecks)\//.test(path)) return path;
  if (/^\/data\/analysis\/(archetype-taxonomy|reference-archetypes|curated-strategies)\.json$/.test(path)) return path;
  return path + ".bin";
}
