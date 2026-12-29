import { buildSpiritCanonicalNames, type Card } from "@gatcg/shared";
import { withSpoilerCards } from "./spoilerCatalog";

// IndexedDB emits a new array per update. Share derived values only while their
// immutable input snapshot is reachable, including during a consumer's debounce.
function perSnapshot<T>(derive: (cards: Card[]) => T) {
  const cache = new WeakMap<Card[], T>();
  return (cards: Card[]): T => {
    const previous = cache.get(cards);
    if (previous !== undefined) return previous;
    const value = derive(cards);
    cache.set(cards, value);
    return value;
  };
}

export const displayCatalog = perSnapshot(withSpoilerCards);

/** Exact printed names, last record wins. Deck editor trimmed aliases use indexDeckCards. */
export const catalogByExactName = perSnapshot(cards => {
  const index = new Map<string, Card>();
  for (const card of cards) index.set(card.name, card);
  return index;
});

export const catalogSpiritNames = perSnapshot(cards => buildSpiritCanonicalNames(cards));
