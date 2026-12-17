import { useMemo } from "react";
import { buildSpiritCanonicalNames, championLine, type Card, type OmnidexDecklist } from "@gatcg/shared";
import { useDeckBuilderPopulation } from "../deckbuilder/useDeckBuilderPopulation";
import { cardImpactScores } from "../deckbuilder/cardImpactScores";
import { cardWinEstimates } from "../deckbuilder/cardWinEstimates";
import type { Performance } from "../deckbuilder/components/CardWinEstimate";
import { useSimulatorSummaryData } from "../simulator/data";
import { useCardStatsData } from "../archetypes/data";

export function comparisonIdentity(material: OmnidexDecklist["material"], catalog: Card[]) {
  const cards = new Map(catalog.map(card => [card.name, card]));
  const canonical = buildSpiritCanonicalNames(catalog);
  const champions = new Set<string>(), spirits = new Set<string>();
  for (const line of material) {
    const card = cards.get(line.card);
    if (!card) return null;
    const name = championLine(card);
    if (name) champions.add(name);
    if (card.types.includes("CHAMPION") && card.subtypes.includes("SPIRIT")) {
      spirits.add(canonical.get(card.name) ?? card.name);
    }
  }
  return champions.size === 1 && spirits.size === 1
    ? { champion: [...champions][0], spirit: [...spirits][0] } : null;
}

export function useDeckPerformance(deck: OmnidexDecklist, catalog: Card[], enabled: boolean) {
  const identity = useMemo(() => enabled ? comparisonIdentity(deck.material, catalog) : null,
    [enabled, deck.material, catalog]);
  const { rows, loading } = useDeckBuilderPopulation(identity?.champion ?? null);
  const summary = useSimulatorSummaryData(enabled);
  const stats = useCardStatsData(enabled);
  const performance = useMemo(() => {
    if (!enabled) return undefined;
    const champion = summary?.matchSources?.find(source => source.sourceId === "gao")
      ?.championAnalysis?.champions.find(row => row.name === identity?.champion);
    const impacts = cardImpactScores(rows, identity?.spirit ?? null, champion, catalog);
    const estimates = cardWinEstimates(summary, catalog);
    const tournaments = new Map(stats?.cards.map(card => [card.name, card]));
    const result = new Map<string, Performance>();
    for (const { card } of [...deck.main, ...deck.material, ...deck.sideboard]) {
      result.set(card, { impact: impacts.get(card), estimate: estimates.get(card),
        tournament: tournaments.get(card), loaded: !!summary });
    }
    return result;
  }, [enabled, identity, rows, summary, catalog, stats, deck]);
  return { performance, loading, stats, summary };
}
