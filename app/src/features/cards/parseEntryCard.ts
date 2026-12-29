import type { Card } from "@gatcg/shared";

// The original document persists across client-side navigation.
export function parseEntryCard(json: string | null | undefined, slug: string): Card | undefined {
  if (!json) return;
  try {
    const card: Card = JSON.parse(json);
    if (card?.slug === slug && card.name && Array.isArray(card.editions)) return card;
  } catch {
    // Fall back to the normal cache and API lookup.
  }
}
