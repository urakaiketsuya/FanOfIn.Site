import { cardTagCategory, type Card, type CardTagLookup } from '@gatcg/shared';

export type CardUsage = { name: string; copies: number };

export function playerArtTags(rows: CardUsage[], cards: Map<string, Card>, lookup: CardTagLookup) {
  const counts = new Map<string, number>();
  let total = 0, tagged = 0;
  for (const { name, copies } of rows) {
    total += copies;
    const card = cards.get(name);
    if (!card) continue;
    // One plausible artwork per card. Preserve catalog order for rarity ties.
    for (const edition of [...card.editions].sort((a, b) => a.rarity - b.rarity)) {
      const tags = lookup.editions.get(edition.uuid);
      if (!tags) continue;
      const art = [...tags].filter(tag => cardTagCategory(tag) !== 'Gameplay');
      if (!art.length) continue;
      tagged += copies;
      for (const tag of art) counts.set(tag, (counts.get(tag) ?? 0) + copies);
      break;
    }
  }
  const ranked = [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return { total, tagged, ranked };
}
