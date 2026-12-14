/** Copy the canonical public deck URL from either deck view. */
export function deckShareUrl(publicSlug: string): string {
  return `https://fanofin.site/decks/${encodeURIComponent(publicSlug)}`;
}
