import type { DeckPopularityIndexData } from "@gatcg/shared";
import type { DeckCardPresenceIndex } from "./useDeckCardPresenceIndex";

export function pairingStats(name: string, index: DeckCardPresenceIndex, results?: DeckPopularityIndexData) {
  const { data, presenceIndex, nameToIndex } = index;
  const selected = presenceIndex.get(nameToIndex.get(name) ?? -1) ?? new Set<number>();
  const champions = new Map(results?.entries.map(r => [r.deckId, r.championName]));
  const groups = data.decks.map(deck => champions.get(deck.deckId));
  const totals = new Map<string, number>();
  for (const group of groups) if (group) totals.set(group, (totals.get(group) ?? 0) + 1);
  const pairs = new Map<string, { count: number; staple: boolean }>();
  for (const [id, decks] of presenceIndex) {
    if (data.cardNames[id] === name) continue;
    const counts = new Map<string, number>();
    let count = 0;
    for (const i of decks) {
      if (!selected.has(i)) continue;
      count++;
      const group = groups[i];
      if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    if (!count) continue;
    let staple = decks.size >= data.decks.length * 0.2;
    // A default in one Champion shouldn't hide a distinctive pairing in another.
    if (!staple && counts.size) {
      const all = new Map<string, number>();
      for (const i of decks) {
        const group = groups[i];
        if (group) all.set(group, (all.get(group) ?? 0) + 1);
      }
      let defaults = 0;
      for (const [group, shared] of counts) {
        const total = totals.get(group)!;
        if (total >= 20 && all.get(group)! >= total * 0.9) defaults += shared;
      }
      staple = defaults >= count * 0.9;
    }
    pairs.set(data.cardNames[id], { count, staple });
  }
  return { pairs, total: selected.size };
}
