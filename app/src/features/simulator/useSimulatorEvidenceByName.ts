import { useCardStatsData } from "../archetypes/data";
import { useMemo } from "react";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useSimulatorSummaryData } from "./data";
import { cardWinEstimates } from "../deckbuilder/cardWinEstimates";

export function useSimulatorEvidenceByName(enabled = true) {
  const catalog = useCardCatalog();
  const summary = useSimulatorSummaryData(enabled);
  const stats = useCardStatsData(enabled);
  return useMemo(() => cardWinEstimates(summary, catalog, stats?.standardMatches), [catalog, summary, stats]);
}
