import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ArchetypeCluster } from "@gatcg/shared";
import { InlineState } from "../../components/ui/ContentState";
import { variantToDecklist } from "./ArchetypeDetailViews";
import { useBrowseState } from "../../lib/useBrowseState";
import { useCardsByNames } from "../events/useCardsByNames";
import DecklistView from "../events/DecklistView";
import { championNameToSlug } from "../../lib/championSlug";
import { buildCompareLink } from "../compare/deepLink";
import { useAllDecodedDecks } from "../../lib/decodedDecks";
import { useArchetypeVariants } from "./useArchetypeVariants";
import Section from "../../components/ui/Section";
import Button from "../../components/ui/Button";

interface Props {
  active: boolean;
  cluster: ArchetypeCluster;
  sampleEventId: number;
  samplePlayer: number;
}

// Stay mounted across tabs to preserve the filters and open decklist.
export default function ArchetypeVariants({ active, cluster, sampleEventId, samplePlayer }: Props) {
  const allDecodedDecks = useAllDecodedDecks(active);
  const variants = useArchetypeVariants(cluster, allDecodedDecks.decks);
  const [expandedVariantDeckId, setExpandedVariantDeckId] = useState<string | null>(null);
  const [variantMinSimilarity, setVariantMinSimilarity] = useState(0.45);
  const [variantChampionFilter, setVariantChampionFilter] = useBrowseState<string>('archetypes/ArchetypeDetail.variantChampionFilter', "all");
  const variantChampions = useMemo(
    () => Array.from(new Set(variants.map((v) => v.championName).filter((n): n is string => n !== null))).sort(),
    [variants],
  );
  const filteredVariants = useMemo(
    () =>
      variants.filter(
        (v) => v.similarity >= variantMinSimilarity && (variantChampionFilter === "all" || v.championName === variantChampionFilter),
      ),
    [variants, variantMinSimilarity, variantChampionFilter],
  );

  const cardNames = useMemo(() => {
    const names = new Set<string>();
    for (const v of variants) {
      for (const name of v.main.keys()) names.add(name);
      for (const name of v.material.keys()) names.add(name);
      for (const name of v.sideboard.keys()) names.add(name);
    }
    return Array.from(names);
  }, [variants]);
  const cardImages = useCardsByNames(cardNames);

  if (!active) return null;
  return (
    <Section
      className="mt-6"
      heading="compact"
      title={`Variants (${variants.length})`}
      description={<>Real decks close to this build (&ge;45% weighted overlap) but not identical to any other player's list, so they never joined this cluster's own stats. Shown separately – not blended into this build's win rate, defining cards, or meta share above.</>}
    >
      {variants.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ctp-subtext0">Min overlap:</span>
          <select
            value={variantMinSimilarity}
            aria-label="Minimum overlap"
            onChange={(e) => setVariantMinSimilarity(Number(e.target.value))}
            className="inline-flex min-h-control items-center rounded-md border border-ctp-surface1 bg-ctp-mantle px-2 py-1 text-xs text-ctp-text"
          >
            <option value={0.45}>45%+ (all)</option>
            <option value={0.6}>60%+</option>
            <option value={0.75}>75%+</option>
            <option value={0.9}>90%+</option>
          </select>
          {variantChampions.length > 1 && (
            <>
              <span className="ml-2 text-ctp-subtext0">Champion:</span>
              <select
                value={variantChampionFilter}
                aria-label="Champion"
                onChange={(e) => setVariantChampionFilter(e.target.value)}
                className="inline-flex min-h-control items-center rounded-md border border-ctp-surface1 bg-ctp-mantle px-2 py-1 text-xs text-ctp-text"
              >
                <option value="all">All ({variantChampions.length})</option>
                {variantChampions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </>
          )}
          <span className="ml-auto text-ctp-subtext0">
            Showing {filteredVariants.length} of {variants.length}
          </span>
        </div>
      )}
      {allDecodedDecks.loading ? (
        <InlineState className="mt-3 text-sm">Loading…</InlineState>
      ) : variants.length === 0 ? (
        <InlineState className="mt-3 text-sm">No close variants found for this build.</InlineState>
      ) : filteredVariants.length === 0 ? (
        <InlineState className="mt-3 text-sm">No variants match these filters.</InlineState>
      ) : (
        <div className="mt-2 divide-y divide-ctp-surface0">
          {filteredVariants.map((v) => {
            const [variantEventId, variantPlayer] = v.deckId.split(":").map(Number);
            const isExpanded = expandedVariantDeckId === v.deckId;
            return (
              <div key={v.deckId} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm text-ctp-text">
                    {v.championName ? (
                      <Link to={`/champions/${championNameToSlug(v.championName)}`} className="inline-flex min-h-control items-center text-ctp-blue hover:underline">
                        {v.championName}
                      </Link>
                    ) : (
                      <span className="text-ctp-subtext0">Unknown Champion</span>
                    )}
                    {v.spiritName && <span className="text-ctp-subtext0"> + {v.spiritName}</span>}
                    <span className="ml-2 text-xs text-ctp-subtext0">
                      {(v.similarity * 100).toFixed(0)}% overlap · {(v.winRate * 100).toFixed(0)}% win rate
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {(v.addedCards.length > 0 || v.missingCards.length > 0) && (
                      <span>
                        {v.addedCards.length > 0 && <span className="text-ctp-green">+{v.addedCards.length}</span>}
                        {v.addedCards.length > 0 && v.missingCards.length > 0 && " / "}
                        {v.missingCards.length > 0 && <span className="text-ctp-red">-{v.missingCards.length}</span>}
                      </span>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedVariantDeckId(isExpanded ? null : v.deckId)}
                    >
                      {isExpanded ? "Hide decklist" : "View decklist"}
                    </Button>
                    {!Number.isNaN(variantEventId) && !Number.isNaN(variantPlayer) && !Number.isNaN(sampleEventId) && !Number.isNaN(samplePlayer) && (
                      <Link
                        to={buildCompareLink([
                          { eventId: variantEventId, player: variantPlayer },
                          { eventId: sampleEventId, player: samplePlayer },
                        ])}
                        className="inline-flex min-h-control items-center rounded-md border border-ctp-blue px-2 py-1 text-ctp-blue hover:bg-ctp-surface0"
                      >
                        Compare to sample &rarr;
                      </Link>
                    )}
                  </div>
                </div>
                {(v.addedCards.length > 0 || v.missingCards.length > 0) && (
                  <p className="mt-1 text-xs text-ctp-subtext0">
                    {v.addedCards.length > 0 && <>Added: {v.addedCards.join(", ")}</>}
                    {v.addedCards.length > 0 && v.missingCards.length > 0 && " – "}
                    {v.missingCards.length > 0 && <>Missing: {v.missingCards.join(", ")}</>}
                  </p>
                )}
                {isExpanded && (
                  <div className="mt-3">
                    <DecklistView decklist={variantToDecklist(v)} cardsByName={cardImages} showThumbnails />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
