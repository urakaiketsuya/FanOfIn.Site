import type { Card, HomepageData } from "@gatcg/shared";
import { computeAggressionForecast } from "../lib/aggressionForecast";

export type HomeDeck = HomepageData["decks"][number];
export const DAY_MS = 86_400_000;

export function homeSpotlight(decks: HomeDeck[], cards: Map<string, Card>, now: number) {
  const candidates = decks.flatMap(deck => {
    if (!deck.main?.length || !deck.material.length) return [];
    const material = deck.material.map(({ card, quantity }) => ({ name: card, quantity }));
    if (![...deck.main, ...material].every(line => cards.has(line.name))) return [];

    const { points, deckSize, audit } = computeAggressionForecast(deck.main, cards, material);
    if (!points.some(point => point.expectedMax > 0)) return [];
    const names = audit.filter(line => line.status === "modeled" || line.status === "partial")
      .map(line => line.name);
    return [{ deck, points, deckSize, featured: [...new Set(names)].slice(0, 3) }];
  });
  // Anchor to results, so republishes of the same tournament don't restart rotation.
  const firstDay = Math.floor(Date.parse(decks[0]?.eventDate) / DAY_MS);
  const elapsed = Math.max(0, Math.floor(now / DAY_MS) - firstDay);
  return candidates.length ? candidates[elapsed % candidates.length] : undefined;
}

export type Spotlight = NonNullable<ReturnType<typeof homeSpotlight>>;
