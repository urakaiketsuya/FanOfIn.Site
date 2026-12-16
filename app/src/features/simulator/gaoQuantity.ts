import type { GaoChampion } from "@gatcg/shared";
import { pickBetterQuantity } from "../../lib/cardQuantityAdvice";

export function gaoQuantitySuggestion(entry: GaoChampion["cards"][number], max: number) {
  const buckets = entry.quantities.map(q => ({
    quantity: q.copies, deckCount: q.matches, avgWinRate: q.wins / q.matches,
    adjustedWinRate: (q.wins + 5) / (q.matches + 10),
  })).sort((a, b) => b.deckCount - a.deckCount);
  if (!buckets.length || buckets[0].deckCount === buckets[1]?.deckCount) return null;
  return pickBetterQuantity(buckets[0].quantity, buckets, max);
}
