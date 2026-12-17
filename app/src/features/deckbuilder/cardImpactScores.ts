import { computeCardImpactEntries, type CardImpactEntry } from "@gatcg/shared";
import type { DeckBuilderRow } from "./useDeckBuilderPopulation";
import type { CardEstimate } from "./cardWinEstimates";

export type Impact = CardImpactEntry & { score: number };

/** Rows are already scoped to the selected champion and optional archetype. */
export function cardImpactScores(rows: DeckBuilderRow[], spirit: string | null) {
  const result = new Map<string, Impact>();
  if (!spirit) return result;
  const seen = new Set<string>();
  const population = rows.flatMap(row => {
    if (row.spiritName !== spirit || row.hasResults === false || seen.has(row.deckId)
      || !Number.isFinite(row.winRate) || row.winRate < 0 || row.winRate > 1) return [];
    seen.add(row.deckId);
    return [{
      sections: { main: new Set(row.main.keys()), material: new Set(row.material.keys()), sideboard: new Set<string>() },
      outcome: row.winRate,
    }];
  });
  if (population.length < 10) return result;
  const baseline = population.reduce((sum, row) => sum + row.outcome, 0) / population.length;
  for (const entry of computeCardImpactEntries(population, baseline, 10, 5)) {
    const score = Math.max(0, Math.min(1, 0.5 + entry.adjustedLift));
    result.set(entry.cardName, { ...entry, score });
  }
  return result;
}

export function comparePerformance(a: string, b: string, impacts: ReadonlyMap<string, Impact>,
  estimates: ReadonlyMap<string, CardEstimate>) {
  return (impacts.get(b)?.score ?? 0.5) - (impacts.get(a)?.score ?? 0.5)
    || (estimates.get(b)?.rate ?? 0.5) - (estimates.get(a)?.rate ?? 0.5);
}
