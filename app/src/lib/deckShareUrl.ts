/** Copy the canonical public deck URL from either deck view. */
export function deckShareUrl(publicSlug: string): string {
  return `https://fanofin.site/decks/${encodeURIComponent(publicSlug)}`;
}

export function deckPreviewUrl(publicSlug: string, updatedAt: string): string {
  return `https://accounts.fanofin.site/share/decks/${encodeURIComponent(publicSlug)}/image.png?v=${encodeURIComponent(updatedAt)}`;
}
