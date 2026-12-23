import { useMemo } from "react";
import { InlineState } from "../../components/ui/ContentState";
import Button from "../../components/ui/Button";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useSimilarityData } from "../archetypes/data";
import type { PopularDeck } from "../popular/useDeckPopularity";
import { SimilarDecksSection } from "./DeckDetailSections";

interface Props {
  deck: PopularDeck;
  decks: PopularDeck[];
  loading: boolean;
  error?: string;
  retry: () => void;
}

export default function DeckSimilarity({ deck, decks, loading, error, retry }: Props) {
  const similarityStatus = usePublishedDataStatus("analysis-similarity", "/data/analysis/similarity.json");
  const similarityData = useSimilarityData();
  const deckIdToSignature = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of decks) {
      for (const id of d.deckIds) map.set(id, d.signature);
    }
    return map;
  }, [decks]);

  const similarDecks = useMemo(() => {
    if (!similarityData) return [];
    const bestScoreBySignature = new Map<string, number>();
    for (const deckId of deck.deckIds) {
      const entry = similarityData.decks.find((d) => d.deckId === deckId);
      if (!entry) continue;
      for (const match of entry.topMatches) {
        const targetSignature = deckIdToSignature.get(match.deckId);
        if (!targetSignature || targetSignature === deck.signature) continue;
        const existing = bestScoreBySignature.get(targetSignature);
        if (existing === undefined || match.score > existing) bestScoreBySignature.set(targetSignature, match.score);
      }
    }
    return Array.from(bestScoreBySignature.entries())
      .map(([signature, score]) => ({ deck: decks.find((d) => d.signature === signature), score }))
      .filter((s): s is { deck: (typeof decks)[number]; score: number } => !!s.deck)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [deck, similarityData, deckIdToSignature, decks]);

  if (error) {
    return (
      <div role="alert">
        <p>{error}</p>
        <Button onClick={retry}>Retry similar decks</Button>
      </div>
    );
  }
  if (similarityStatus.phase === "error") {
    return (
      <div role="alert">
        <p>Similar decks could not load.</p>
        <button type="button" className="min-h-12 px-3 text-ctp-blue" onClick={similarityStatus.retry}>
          Retry similar decks
        </button>
      </div>
    );
  }
  if (loading || !similarityData) return <InlineState>Loading similar decks…</InlineState>;
  return <SimilarDecksSection decks={similarDecks} />;
}
