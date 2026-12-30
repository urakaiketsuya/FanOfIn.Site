import { calibrateResources, type ResourceCohort, resourceRanker, type Card, type ClusterMatchupImpact, type ResourceOutcome } from '@gatcg/shared';
import type { DeckWorkspace } from '../deckbuilder/persistence/deckWorkspace';
import { suggestReportSwaps, type ComparableDeck, type ReportSwap, type SuggestionGoal } from './reportModel';

export type RankingRequest = { cohorts: ResourceCohort[]; matchedBuild?: string; diagnoseOnly: boolean; deck: DeckWorkspace; cards: Map<string, Card>; references: ComparableDeck[];
  goal: SuggestionGoal; locked: Set<string>; preserved: string; matchup?: ClusterMatchupImpact };
export type RankingResponse = { outcomes: ResourceOutcome[]; bottlenecks: ResourceOutcome[]; total: number; results?: ReportSwap[] } | { error: string };

const port = self as unknown as { onmessage: (event: MessageEvent<RankingRequest>) => void; postMessage: (message: RankingResponse) => void };
port.onmessage = ({ data }) => {
  const { deck, cards, references, goal, locked, preserved, matchup } = data;
  try {
    const targets = calibrateResources(data.cohorts, cards, data.matchedBuild);
    const ranker = resourceRanker(deck, cards, targets);
    if (!ranker) {
      port.postMessage({ error: deck.main.length ? 'Resolve missing cards to compare resources.' : 'Add Main cards to compare resources.' });
      return;
    }
    const summary = { outcomes: ranker.outcomes, bottlenecks: ranker.bottlenecks, total: ranker.outcomes.length };
    port.postMessage(summary);
    if (data.diagnoseOnly) return;
    const results = suggestReportSwaps(deck, references, cards, goal, locked, preserved, matchup, ranker);
    port.postMessage({ ...summary, results });
  } catch {
    port.postMessage({ error: 'Could not calculate swaps. Try again.' });
  }
};
