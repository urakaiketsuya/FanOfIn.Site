import { computeCardImpactEntries, type CardImpactEntry, type GaoChampion } from "@gatcg/shared";
import type { DeckBuilderRow } from "./useDeckBuilderPopulation";
import type { CardEstimate } from "./cardWinEstimates";

export type Impact = {
  score: number;
  tournament?: CardImpactEntry;
  matches?: { withCount: number; withoutCount: number; withRate: number; withoutRate: number };
};

const weight = (a: number, b: number) => 2 * a * b / (a + b);
const centered = (lift: number) => Math.max(0, Math.min(1, 0.5 + lift));

/** Rows are already scoped to the selected champion and optional archetype. */
export function cardImpactScores(rows: DeckBuilderRow[], spirit: string | null,
  champion?: Pick<GaoChampion, "standardBySpirit">, catalog: readonly { uuid: string; name: string }[] = []) {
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
  if (population.length >= 10) {
    const baseline = population.reduce((sum, row) => sum + row.outcome, 0) / population.length;
    for (const entry of computeCardImpactEntries(population, baseline, 10, 5)) {
      result.set(entry.cardName, { tournament: entry, score: centered(entry.adjustedLift) });
    }
  }

  const cohort = champion?.standardBySpirit?.find(row => row.spirit === spirit);
  if (!cohort) return result;
  const names = new Map(catalog.map(card => [card.uuid, card.name]));
  const points = cohort.wins + cohort.draws / 2;
  const prior = 10 * points / cohort.matches;
  for (const card of cohort.cards) {
    const name = names.get(card.cardId);
    const withCount = card.matches, withoutCount = cohort.matches - withCount;
    if (!name || withCount < 5 || withoutCount < 5) continue;
    const withPoints = card.wins + card.draws / 2, withoutPoints = points - withPoints;
    const lift = (withPoints + prior) / (withCount + 10) - (withoutPoints + prior) / (withoutCount + 10);
    // Combine within-population differences so different baseline rates cannot drive the score.
    const tournament = result.get(name)?.tournament;
    const decks = tournament ? weight(tournament.deckCountWith, tournament.deckCountWithout) : 0;
    const games = weight(withCount, withoutCount);
    result.set(name, {
      score: centered(((tournament?.adjustedLift ?? 0) * decks + lift * games) / (decks + games)),
      tournament,
      matches: { withCount, withoutCount, withRate: withPoints / withCount, withoutRate: withoutPoints / withoutCount },
    });
  }
  return result;
}

export function comparePerformance(a: string, b: string, impacts: ReadonlyMap<string, Impact>,
  estimates: ReadonlyMap<string, CardEstimate>) {
  return (impacts.get(b)?.score ?? 0.5) - (impacts.get(a)?.score ?? 0.5)
    || (estimates.get(b)?.rate ?? 0.5) - (estimates.get(a)?.rate ?? 0.5);
}
