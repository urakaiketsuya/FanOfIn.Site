import { decodeCardLines, shortHash, type DeckCardIndexData, type DeckPopularityEntry, type OmnidexDecklist } from "@gatcg/shared";
import { canonicalSignature } from "../popular/popularityAggregation";

export function tournamentDeckPath(decklist: OmnidexDecklist, registration?: string) {
  const lines = (section: OmnidexDecklist["main"]) => section.map(line => ({ name: line.card, quantity: line.quantity }));
  const hash = shortHash(canonicalSignature(lines(decklist.main), lines(decklist.material)));
  return `/decks/${hash}` + (registration ? `?registration=${encodeURIComponent(registration)}` : "");
}

// Budget picks price one registration, including its exact (possibly empty) sideboard.
export function registeredSideboard(deckIds: readonly string[], cards: DeckCardIndexData, entries: DeckPopularityEntry[], registration: string | null) {
  const ids = new Set(deckIds);
  const candidates = entries.filter(entry => ids.has(entry.deckId))
    .sort((a, b) => Number(b.deckId === registration) - Number(a.deckId === registration)
      || b.eventDate.localeCompare(a.eventDate) || (a.placement ?? Infinity) - (b.placement ?? Infinity));
  for (const sighting of candidates) {
    const indexed = cards.decks.find(entry => entry.deckId === sighting.deckId);
    if (indexed && (indexed.sideboard.length || sighting.deckId === registration)) {
      return { sighting, lines: decodeCardLines(indexed.sideboard, cards.cardNames) };
    }
  }
  return null;
}
