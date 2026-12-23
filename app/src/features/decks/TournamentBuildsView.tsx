import { catalogByExactName } from "../../lib/catalogSelectors";
import { useBrowseState } from "../../lib/useBrowseState";
import { BrowseComparisonChoice } from "./BrowseComparison";
import { buildComparison } from "./browseComparisonModel";
import BrowseDeckFilters from "./BrowseDeckFilters";
import DeckResultsOrder from "./DeckResultsOrder";
import type { ActiveDeckFilter } from "../../components/deck-search/ActiveDeckFilters";
import { matchesFilterValues, toggleFilterValue, filterLabel } from "@gatcg/shared";
import DeckDateRangeFilter from "./DeckDateRangeFilter";
import { deckDateInRange } from "./deckDateRange";
import { balancedSort, deckSearchChampion, secretDeckChampion, type SortPriority } from "@gatcg/shared";
import { useDeckCardIndexData } from "../archetypes/data";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "react-router-dom";
import Button from "../../components/ui/Button";
import LoadMore from "../../components/LoadMore";
import { EmptyState } from "../../components/ui/ContentState";
import MultiSelectFilter from "../../components/filters/MultiSelectFilter";
import SegmentedFilter from "../../components/filters/SegmentedFilter";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useChampionCardImages } from "../players/useChampionCardImages";
import PopularDeckRow from "../popular/PopularDeckRow";
import { useDeckPopularity } from "../popular/useDeckPopularity";
import { useDeckPriceIndexData, useDeckPopularityIndexData } from "../topdecks/data";
import DeckResultsSkeleton from "./DeckResultsSkeleton";
import DeckContentFilterControls from "./DeckContentFilterControls";
import { deckContentFilterCount, deckContentRelevance, deckMatchesContentFilters, type DeckContentFilterState } from "./deckContentFilters";

import { championSearchOptions } from "./deckSearchChampions";

const BUILDS_PAGE_SIZE = 30;

type BuildSortMode = "mostPlayed" | "bestPerforming" | "mostRecent" | "relevance" | "cheapest" | "placement";
const BUILD_SORT_LABELS: Record<BuildSortMode, string> = {
  cheapest: "Lowest price",
  placement: "Best placement",
  mostPlayed: "Most players",
  bestPerforming: "Best results",
  mostRecent: "Newest",
  relevance: "Relevance",
};
const MIN_PLAYERS = [1, 2, 5, 10, 25];

export default function TournamentBuildsView({
  championName,
  setChampionName,
  contentFilters,
  setContentFilters,
}: {
  championName: string | null;
  setChampionName: (v: string | null) => void;
  contentFilters: DeckContentFilterState;
  setContentFilters: (update: (previous: DeckContentFilterState) => DeckContentFilterState) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [minPlayers, setMinPlayers] = useState<number>(searchParams.get("minPlayers") === "any" ? 1 : 2);
  const [maxPrice, setMaxPrice] = useBrowseState<number | null>('decks/TournamentBuildsView.maxPrice', null);
  const [elementFilter, setElementFilter] = useBrowseState<string[]>('decks/TournamentBuildsView.elementFilter', []);
  const [sortMode, setSortMode] = useBrowseState<BuildSortMode>('decks/TournamentBuildsView.sortMode', "mostPlayed");
  const [secondarySortMode, setSecondarySortMode] = useBrowseState<BuildSortMode | null>('decks/TournamentBuildsView.secondarySortMode', null);
  const [sortPriority, setSortPriority] = useBrowseState<SortPriority>('decks/TournamentBuildsView.sortPriority', "equal");
  const [dateFrom, setDateFrom] = useBrowseState('decks/TournamentBuildsView.dateFrom', "");
  const [dateTo, setDateTo] = useBrowseState('decks/TournamentBuildsView.dateTo', "");
  const [visibleCount, setVisibleCount] = useState(BUILDS_PAGE_SIZE);
  // Filtering and sorting the cached builds can still be expensive. Transitions let
  // controls update first while the results show their recalculating state.
  const [isPending, startTransition] = useTransition();

  const { decks: allDecks, loading, error, retry } = useDeckPopularity(null, 1);
  const cardIndexData = useDeckCardIndexData();
  const popularityIndexData = useDeckPopularityIndexData();
  const popularityStatus = usePublishedDataStatus("analysis-deck-popularity-index", "/data/analysis/deck-popularity-index.json");
  const cardIndexStatus = usePublishedDataStatus("analysis-deck-card-index", "/data/analysis/deck-card-index.json");
  const cardCatalog = useCardCatalog();
  const cardsByName = catalogByExactName(cardCatalog);

  const priceIndexData = useDeckPriceIndexData();
  const priceStatus = usePublishedDataStatus("analysis-deck-price-index", "/data/analysis/deck-price-index.json");
  const priceBySignature = useMemo(() => {
    const byDeck = new Map(priceIndexData?.entries ?? []);
    return new Map(allDecks.map(deck => [deck.signature, deck.deckIds.map(id => byDeck.get(id)).find(price => price != null) ?? null]));
  }, [allDecks, priceIndexData]);
  const searchDecks = useMemo(() => allDecks.map(deck => {
    const secret = secretDeckChampion({
      main: deck.main.map(({ name: card, quantity }) => ({ card, quantity })),
      material: deck.material.map(({ name: card, quantity }) => ({ card, quantity })),
    });
    return secret ? { ...deck, championName: secret } : deck;
  }), [allDecks]);

  const decks = useMemo(
    () => searchDecks.filter(deck => deck.playerCount >= minPlayers
      && (!championName || deckSearchChampion(deck.championName) === deckSearchChampion(championName))),
    [searchDecks, championName, minPlayers],
  );

  const championsPresent = useMemo(() => championSearchOptions(
    loading ? (popularityIndexData?.entries ?? []).map(deck => deck.championName) : searchDecks.map(deck => deck.championName),
  ), [popularityIndexData, searchDecks, loading]);

  const elementsPresent = useMemo(() => {
    const set = new Set<string>();
    for (const d of decks) for (const e of d.elements) set.add(e);
    return Array.from(set).sort();
  }, [decks]);

  const matching = useMemo(() => {
    let result = decks;
    if (maxPrice !== null) result = result.filter(d => { const price = priceBySignature.get(d.signature); return price != null && price <= maxPrice; });
    if (elementFilter.length > 0) result = result.filter((d) => matchesFilterValues(d.elements, new Set(elementFilter), true));
    if (deckContentFilterCount(contentFilters) > 0) result = result.filter((d) => deckMatchesContentFilters([...d.main, ...d.material], contentFilters, cardsByName));
    return result;
  }, [decks, maxPrice, priceBySignature, elementFilter, contentFilters, cardsByName]);
  const filtered = useMemo(() => matching.filter(d => deckDateInRange(d.lastPlayedDate, dateFrom, dateTo)), [matching, dateFrom, dateTo]);

  function toggleElement(element: string) {
    startTransition(() =>
      setElementFilter((prev) => [...toggleFilterValue(new Set(prev), element)]),
    );
  }

  const sorted = useMemo(() => {
    const compare = (mode: BuildSortMode, a: (typeof filtered)[number], b: (typeof filtered)[number]) => {
      if (mode === "relevance") {
        // Group into 5% bands so a meaningful secondary sort can order near-equivalent matches.
        const aBand = Math.round(deckContentRelevance([...a.main, ...a.material], contentFilters, cardsByName) * 20);
        const bBand = Math.round(deckContentRelevance([...b.main, ...b.material], contentFilters, cardsByName) * 20);
        return bBand - aBand;
      }
      if (mode === "cheapest" || mode === "placement") {
        const av = mode === "cheapest" ? priceBySignature.get(a.signature) : a.bestPlacement;
        const bv = mode === "cheapest" ? priceBySignature.get(b.signature) : b.bestPlacement;
        const ap = av == null ? Infinity : Number(av.toFixed(2));
        const bp = bv == null ? Infinity : Number(bv.toFixed(2));
        return ap === bp ? 0 : ap - bp;
      }
      if (mode === "bestPerforming") return b.avgWeightedScore - a.avgWeightedScore;
      if (mode === "mostRecent") return b.lastPlayedDate.localeCompare(a.lastPlayedDate);
      return b.playerCount - a.playerCount;
    };
    const primary = (a: (typeof filtered)[number], b: (typeof filtered)[number]) => compare(sortMode, a, b);
    const fallback = (a: Parameters<typeof primary>[0], b: Parameters<typeof primary>[0]) => b.lastPlayedDate.localeCompare(a.lastPlayedDate);
    return secondarySortMode
      ? balancedSort(filtered, primary, (a, b) => compare(secondarySortMode, a, b), fallback, sortPriority)
      : [...filtered].sort((a, b) => primary(a, b) || fallback(a, b));
  }, [filtered, priceBySignature, sortMode, secondarySortMode, sortPriority, contentFilters, cardsByName]);

  useEffect(() => {
    if (secondarySortMode === sortMode) setSecondarySortMode(null);
    if (deckContentFilterCount(contentFilters) > 0) return;
    if (sortMode === "relevance") setSortMode("mostPlayed");
    if (secondarySortMode === "relevance") setSecondarySortMode(null);
  }, [sortMode, secondarySortMode, contentFilters, setSortMode, setSecondarySortMode]);

  useEffect(() => {
    setVisibleCount(BUILDS_PAGE_SIZE);
  }, [championName, minPlayers, maxPrice, elementFilter, sortMode, secondarySortMode, sortPriority, dateFrom, dateTo, contentFilters]);

  const visible = sorted.slice(0, visibleCount);
  const activeItems: ActiveDeckFilter[] = [
    ...(championName ? [{ key: 'champion', label: `Champion: ${championName}`, remove: () => setChampionName(null) }] : []),
    ...(dateFrom || dateTo ? [{ key: 'dates', label: `Last played: ${dateFrom || 'Any'} – ${dateTo || 'Any'}`, remove: () => { setDateFrom(''); setDateTo(''); } }] : []),
    ...(minPlayers > 1 ? [{ key: 'players', label: `${minPlayers}+ players`, remove: () => setMinPlayers(1) }] : []),
    ...(maxPrice !== null ? [{ key: 'price', label: `Up to $${maxPrice}`, remove: () => setMaxPrice(null) }] : []),
    ...elementFilter.map(value => ({ key: `element:${value}`, label: `Deck element: ${filterLabel(value)}`, remove: () => toggleElement(value) })),
  ];
  function clearFilters() {
    startTransition(() => {
      setDateFrom(''); setDateTo(''); setMinPlayers(1); setMaxPrice(null); setElementFilter([]);
      setSearchParams(previous => { const next = new URLSearchParams(previous); for (const key of [...next.keys()]) if (key.startsWith('content-') || key === 'champion') next.delete(key); return next; });
    });
  }
  const contentActive = deckContentFilterCount(contentFilters) > 0;
  const ready = !loading && !error && !isPending && popularityStatus.phase !== "error" && cardIndexStatus.phase !== "error" && (maxPrice === null || !!priceIndexData) && !(dateFrom && dateTo && dateFrom > dateTo);
  const hasFilters = activeItems.length > 0 || contentActive;
  const championImages = useChampionCardImages(Array.from(new Set(visible.map((d) => d.championName).filter((n): n is string => n !== null))));

  return (
    <>
      <BrowseDeckFilters filters={contentFilters} setFilters={setContentFilters} items={activeItems} onClear={clearFilters} prompt={ready ? {
        count: sorted.length, champion: championName, unit: "build",
        removeDates: (dateFrom || dateTo) && matching.length ? () => startTransition(() => { setDateFrom(""); setDateTo(""); }) : undefined,
      } : undefined} resultLabel={`Show ${sorted.length.toLocaleString()} ${sorted.length === 1 ? "build" : "builds"}`}>
        <label className="flex flex-col gap-1 text-sm">Champion
          <select
            value={championsPresent.find(name => deckSearchChampion(name) === deckSearchChampion(championName)) ?? championName ?? ""}
            aria-label="Champion"
            onChange={(e) => setChampionName(e.target.value || null)}
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text sm:flex-1"
          >
            <option value="">All champions</option>
            {championsPresent.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <SegmentedFilter label="Players" options={MIN_PLAYERS.map(value => ({ value, label: value === 1 ? "Any" : `${value}+ players` }))} value={minPlayers} onChange={value => startTransition(() => setMinPlayers(value))} />
        <SegmentedFilter label="Max price" options={[{ value: 0, label: "Any" }, ...[25, 50, 100, 250, 500, 1000].map(value => ({ value, label: `$${value}` }))]} value={maxPrice ?? 0} onChange={value => startTransition(() => setMaxPrice(value || null))} />
        <MultiSelectFilter label="Elements" hint={elementFilter.length > 1 ? "Match all selected" : undefined} options={elementsPresent.map((element) => ({ value: element, text: element.toLowerCase() }))} selected={new Set(elementFilter)} onToggle={toggleElement} iconKind="elements" />
        <DeckDateRangeFilter label="Last played" from={dateFrom} to={dateTo} onFrom={value => startTransition(() => setDateFrom(value))} onTo={value => startTransition(() => setDateTo(value))} />
        <DeckContentFilterControls filters={contentFilters} setFilters={setContentFilters} />
      </BrowseDeckFilters>

      <PublishedSourceStatus label="Build prices" status={priceStatus} hasData={Boolean(priceIndexData)} />
      <PublishedSourceStatus label="Most played deck results" status={popularityStatus} hasData={Boolean(popularityIndexData)} />
      <PublishedSourceStatus label="Most played deck lists" status={cardIndexStatus} hasData={Boolean(cardIndexData)} />
      {error && <div role="alert" className="mt-4"><p>{error}</p><Button onClick={retry}>Try again</Button></div>}
      {loading && popularityStatus.phase !== "error" && cardIndexStatus.phase !== "error" && <DeckResultsSkeleton />}
      {!loading && !error && sorted.length === 0 && !(ready && hasFilters) && <EmptyState className="mt-6" title="No matching decks" description="Include all champions and players to explore more lists." action={<Button onClick={clearFilters}>Clear filters</Button>} />}
      <DeckResultsOrder summary={<>{loading ? "Loading builds…" : `${sorted.length.toLocaleString()} ${sorted.length === 1 ? "build" : "builds"}`}{isPending && " · Recalculating…"}</>} label={BUILD_SORT_LABELS[sortMode] + (secondarySortMode ? ` + ${BUILD_SORT_LABELS[secondarySortMode]}` : "")}>
        <label className="flex flex-col gap-1 text-sm">Sort by
          <select
            value={sortMode}
            aria-label="Sort most played decks"
            onChange={(e) => { const value = e.target.value as BuildSortMode; startTransition(() => setSortMode(value)); }}
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text sm:flex-1"
          >
            {(Object.keys(BUILD_SORT_LABELS) as BuildSortMode[]).filter((mode) => mode !== "relevance" || deckContentFilterCount(contentFilters) > 0).map((mode) => (
              <option key={mode} value={mode}>{mode === "mostRecent" ? "Newest" : BUILD_SORT_LABELS[mode]}</option>
            ))}
          </select>
        </label>
        <label className="mt-2 flex flex-wrap items-center gap-2">
          <span>Second choice</span>
          <select value={secondarySortMode ?? ""} onChange={(e) => { const value = (e.target.value || null) as BuildSortMode | null; startTransition(() => setSecondarySortMode(value)); }} className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2 text-xs text-ctp-text">
            <option value="">None</option>
            {(Object.keys(BUILD_SORT_LABELS) as BuildSortMode[]).filter((mode) => mode !== sortMode && (mode !== "relevance" || deckContentFilterCount(contentFilters) > 0)).map((mode) => <option key={mode} value={mode}>{mode === "mostRecent" ? "Newest" : BUILD_SORT_LABELS[mode]}</option>)}
          </select>
        </label>
        {secondarySortMode && <label className="mt-2 flex flex-wrap items-center gap-2">
          <span>Priority</span>
          <select value={sortPriority} onChange={(e) => { const value = e.target.value as SortPriority; startTransition(() => setSortPriority(value)); }} className="min-h-control min-w-0 max-w-full rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2 text-xs text-ctp-text">
            <option value="equal">Equal balance</option>
            <option value="favor-first">Favor first (2× weight)</option>
            <option value="tie-break">First choice; second breaks ties</option>
          </select>
        </label>}
      </DeckResultsOrder>

      <div className={`mt-2 grid items-start gap-3 transition-opacity grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] ${isPending ? "opacity-50" : ""}`}>
        {visible.map((deck) => (
          <BrowseComparisonChoice key={deck.signature} deck={buildComparison(deck)}><PopularDeckRow
            deck={deck}
            price={priceBySignature.get(deck.signature) ?? null}
            championCard={deck.championName ? championImages.get(deck.championName) : undefined}
          /></BrowseComparisonChoice>
        ))}
      </div>

      <LoadMore remaining={sorted.length - visibleCount} onLoadMore={() => setVisibleCount((v) => v + BUILDS_PAGE_SIZE)} />
    </>
  );
}
