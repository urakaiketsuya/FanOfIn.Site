import type { Card } from "@gatcg/shared";

/** Index the catalog spelling and its trimmed form without overriding an exact match. */
export function indexDeckCards(cards: readonly Card[], requestedNames?: readonly string[]): Map<string, Card> {
  const index = new Map<string, Card>();
  for (const card of cards) {
    const name = card.name.trim();
    index.set(card.name, name === card.name ? card : { ...card, name });
  }
  for (const card of index.values()) {
    if (!index.has(card.name)) index.set(card.name, card);
  }
  if (!requestedNames) return index;
  const requested = new Map<string, Card>();
  for (const name of requestedNames) {
    const card = index.get(name) ?? index.get(name.trim());
    if (card) requested.set(name, card);
  }
  return requested;
}
