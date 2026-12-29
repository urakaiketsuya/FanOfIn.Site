// Shared by Settings and the generated service worker. Keep the cache across
// shell releases while its keys and response metadata remain compatible.
export const artworkCache = {
  name: "fanofin-artwork-v1",
  bytesHeader: "X-Artwork-Bytes",
  maxBytes: 24 * 1024 * 1024,
  maxEntries: 160,
  maxImageBytes: 1024 * 1024,
  reserveBytes: 32 * 1024 * 1024,
};
