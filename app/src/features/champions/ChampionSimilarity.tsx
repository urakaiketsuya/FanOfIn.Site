import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useCompositionWinRateData, useSimilarityData } from "../archetypes/data";
import { useEventNameById } from "../tournaments/data";
import { useDeckPopularityIndexData } from "../topdecks/data";
import { getSecretChampion, useSecretChampionDecks } from "./secretChampionData";
import { SimilarDecksSection } from "./ChampionDetailViews";
import { InlineState } from "../../components/ui/ContentState";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import DisclosureChevron from "../../components/DisclosureChevron";

const MAX_SIMILAR_DECKS_SHOWN = 10;

export default function ChampionSimilarity({ championName }: { championName: string }) {
  const secret = getSecretChampion(championName);
  const secretDecks = useSecretChampionDecks(secret);
  const popularityIndexData = useDeckPopularityIndexData();
  const eventNameById = useEventNameById();
  const similarityData = useSimilarityData();
  const similarityStatus = usePublishedDataStatus("analysis-similarity", "/data/analysis/similarity.json");
  const popularityStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json");
  const compositionStatus = usePublishedDataStatus("analysis-composition-win-rates", "/data/analysis/composition-win-rates.json");
  const compositionData = useCompositionWinRateData();

  // Cross-links to real decks similar to any of this Champion's own instances, resolved against
  // the already-loaded lean popularity index (deckId -> deckHash/championName) rather than the
  // full decoded-deck universe DeckDetail.tsx's own Similar Decks tab needs – cheap enough to
  // compute here since we only need a page link and a label, not the actual decklist. Verified
  // against real data before shipping: an early version excluded same-Champion matches to bias
  // toward cross-Champion shell crossover, but that turned out to filter out ~100% of real
  // matches (Diao Chan: 0/596 checked matches were a different Champion) – the material/Champion
  // section is itself part of the similarity signature, so a high-similarity match is almost
  // always the same Champion. Preserve same-Champion matches.
  const similarDecks = useMemo(() => {
    if (!similarityData || !popularityIndexData || (secret && !secretDecks.data)) return [];
    const qualifying = new Set(secretDecks.data?.popularity.entries.map(row => row.deckId));
    const entryByDeckId = new Map(popularityIndexData.entries.map((e) => [e.deckId, e]));
    const bestByHash = new Map<string, { hash: string; championName: string | null; eventName: string; score: number }>();
    for (const entry of similarityData.decks) {
      if (secret ? !qualifying.has(entry.deckId) : entry.championName !== championName) continue;
      for (const match of entry.topMatches) {
        if (match.deckId === entry.deckId) continue;
        const target = entryByDeckId.get(match.deckId);
        if (!target?.deckHash) continue;
        const existing = bestByHash.get(target.deckHash);
        if (!existing || match.score > existing.score) {
          bestByHash.set(target.deckHash, {
            hash: target.deckHash,
            championName: secret && qualifying.has(target.deckId) ? secret : target.championName,
            eventName: eventNameById.get(target.eventId) ?? `Event #${target.eventId}`,
            score: match.score,
          });
        }
      }
    }
    return Array.from(bestByHash.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_SIMILAR_DECKS_SHOWN);
  }, [similarityData, popularityIndexData, championName, eventNameById, secret, secretDecks.data]);

  // A compact "which composition sweet spot wins the most" summary, one row per card type – the
  // best-win-rate share-of-deck bucket for each, distinct from /cards/stats' own per-type toggle
  // view (which shows every bucket for one type at a time, not a cross-type comparison).
  const compositionBestByType = useMemo(() => {
    if (!compositionData) return [];
    const byType = new Map<string, typeof compositionData.stats>();
    for (const stat of compositionData.stats) {
      const list = byType.get(stat.type) ?? [];
      list.push(stat);
      byType.set(stat.type, list);
    }
    const rows: { type: string; bucket: string; adjustedWinRate: number; deckCount: number }[] = [];
    for (const [type, stats] of byType) {
      if (stats.length < 2) continue;
      const best = stats.reduce((a, b) => (b.adjustedWinRate > a.adjustedWinRate ? b : a));
      rows.push({ type, bucket: best.bucket, adjustedWinRate: best.adjustedWinRate, deckCount: best.deckCount });
    }
    return rows.sort((a, b) => b.adjustedWinRate - a.adjustedWinRate);
  }, [compositionData]);

  return (
    <>
      <PublishedSourceStatus label="Deck similarity" status={similarityStatus} hasData={!!similarityData} />
      <PublishedSourceStatus label="Tournament decks" status={popularityStatus} hasData={!!popularityIndexData} />
      {secret && <PublishedSourceStatus label="Qualifying decklists" status={secretDecks.status} hasData={!!secretDecks.data} />}
      {similarityData && popularityIndexData && (!secret || secretDecks.data) && <SimilarDecksSection key={championName} championName={championName} decks={similarDecks} />}
      <div>
        <PublishedSourceStatus label="Composition evidence" status={compositionStatus} hasData={!!compositionData} />
        <details className="group mt-6 rounded-2xl border border-ctp-surface1" key={championName}>
          <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 font-medium text-ctp-text focus-visible:outline-2 focus-visible:outline-ctp-blue [&::-webkit-details-marker]:hidden">
            <span>Deck composition evidence<span className="mt-1 block text-sm font-normal text-ctp-subtext0">Across all champions</span></span>
            <DisclosureChevron className="shrink-0 group-open:rotate-180" />
          </summary>
          <div className="px-4 pb-4">
            <p className="mb-4 text-sm text-ctp-subtext0">The share of the main deck with the highest adjusted win rate for each card type across all recorded decks. These results are not specific to {championName} and are not a recommended deck recipe.</p>
            {compositionData && compositionBestByType.length === 0 && <InlineState>No composition evidence is available yet.</InlineState>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {compositionBestByType.map((r) => (
                <div key={r.type} className="rounded-xl bg-ctp-mantle p-4">
                  <h3 className="font-semibold text-ctp-text">{r.type}</h3>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex flex-wrap justify-between gap-2"><dt className="text-ctp-subtext0">Share of main deck</dt><dd className="font-medium text-ctp-text">{r.bucket}</dd></div>
                    <div className="flex flex-wrap justify-between gap-2"><dt className="text-ctp-subtext0">Adjusted win rate</dt><dd className="text-ctp-text">{(r.adjustedWinRate * 100).toFixed(0)}%</dd></div>
                    <div className="flex flex-wrap justify-between gap-2"><dt className="text-ctp-subtext0">Recorded decks</dt><dd className="text-ctp-text">{r.deckCount.toLocaleString()}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
            <Link to="/cards/stats" className="mt-3 inline-flex min-h-control items-center rounded-md px-3 text-sm text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue">Full breakdown by type &rarr;</Link>
          </div>
        </details>
      </div>
    </>
  );
}
