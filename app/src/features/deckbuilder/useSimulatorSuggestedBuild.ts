import { comparePerformance, type Impact } from "./cardImpactScores";
import { cardWinEstimates, type CardEstimate, type TournamentRate } from "./cardWinEstimates";
import { useMemo } from "react";
import type { Card, SimulatorSummary } from "@gatcg/shared";
import type { SuggestedBuild, SuggestedCard } from "./useSuggestedBuild";

export type SimulatorCardEvidence = SimulatorSummary["cardStats"][number] & { estimate?: CardEstimate; impact?: Impact };

export function applySimulatorEvidence(
  baseline: SuggestedBuild,
  summary: SimulatorSummary | undefined,
  catalog: Card[],
  impacts: ReadonlyMap<string, Impact> = new Map(),
  tournaments?: readonly (TournamentRate & { name: string })[],
) {
  const cardById = new Map<string, Card>();
  for (const card of catalog) {
    cardById.set(card.uuid, card);
    cardById.set(card.slug, card);
  }
  const estimates = cardWinEstimates(summary, catalog, tournaments);
  const evidenceByName = new Map<string, SimulatorCardEvidence>();
  for (const stat of summary?.cardStats ?? []) {
    const card = cardById.get(stat.cardId);
    if (card && stat.games >= 5) evidenceByName.set(card.name, { ...stat, estimate: estimates.get(card.name), impact: impacts.get(card.name) });
  }

  const rank = (a: SuggestedCard, b: SuggestedCard) => {
    if (a.locked !== b.locked) return a.locked ? -1 : 1;
    return comparePerformance(a.cardName, b.cardName, impacts, estimates);
  };

  return {
    impacts,
    estimates,
    evidenceByName,
    estimatesLoaded: !!summary && !!tournaments,
    matchedCards: [...estimates.values()].filter(estimate => estimate.results > 0).length,
    build: {
      ...baseline,
      material: [...baseline.material].sort(rank),
      main: [...baseline.main].sort(rank),
      sideboard: [...baseline.sideboard].sort(rank),
      suggestions: [...baseline.suggestions].sort(rank),
      matchingDeckCount: summary?.games ?? 0,
      rankingPopulationSize: summary?.games ?? 0,
      conditionalWinRate: null,
      baselineWinRate: null,
      loading: (!summary && !tournaments) || baseline.loading,
    },
  };
}

export function useSimulatorSuggestedBuild(
  baseline: SuggestedBuild,
  summary: SimulatorSummary | undefined,
  catalog: Card[],
  impacts: ReadonlyMap<string, Impact> = new Map(),
  tournaments?: readonly (TournamentRate & { name: string })[],
) {
  return useMemo(() => applySimulatorEvidence(baseline, summary, catalog, impacts, tournaments), [baseline, summary, catalog, impacts, tournaments]);
}
