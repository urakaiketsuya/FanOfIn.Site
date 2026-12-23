import { catalogByExactName } from "../../lib/catalogSelectors";
import { useBrowseState } from "../../lib/useBrowseState";
import { BrowseComparisonChoice } from "./BrowseComparison";
import { sightingComparison } from "./browseComparisonModel";
import BrowseDeckFilters from "./BrowseDeckFilters";
import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import DeckResultsOrder from "./DeckResultsOrder";
import type { ActiveDeckFilter } from "../../components/deck-search/ActiveDeckFilters";
import { matchesFilterValues, toggleFilterValue, filterLabel } from "@gatcg/shared";
import DeckDateRangeFilter from "./DeckDateRangeFilter";
import { deckDateInRange } from "./deckDateRange";
import { balancedSort, type SortPriority } from "@gatcg/shared";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import { useBrowseParams } from "../../lib/useBrowseParams";
import { useEffect, useMemo, useState, useTransition } from "react";
import { decodeCardLines, deckSearchChampion, EVENT_CATEGORY_LABELS, EVENT_CATEGORY_ORDER } from "@gatcg/shared";
import LoadMore from "../../components/LoadMore";
import { InlineState } from "../../components/ui/ContentState";
import { useArchetypeData, useDeckCardIndexData } from "../archetypes/data";
import { useChampionCardImages } from "../players/useChampionCardImages";
import DeckSightingRow from "../topdecks/DeckSightingRow";
import { useDeckSightingsData } from "../topdecks/data";
import { usePlayerNameById } from "../tournaments/data";
import DeckResultsSkeleton from "./DeckResultsSkeleton";
import FilterGroup from "../../components/filters/FilterGroup";
import MultiSelectFilter from "../../components/filters/MultiSelectFilter";
import SegmentedFilter from "../../components/filters/SegmentedFilter";
import { useCardCatalog } from "../cards/useCardCatalog";
import DeckContentFilterControls from "./DeckContentFilterControls";
import { deckContentFilterCount, deckContentRelevance, deckMatchesContentFilters, type DeckContentFilterState } from "./deckContentFilters";

import { championSearchOptions } from "./deckSearchChampions";
import { useSearchSecretChampions } from "./useSearchSecretChampions";

const SIGHTINGS_PAGE_SIZE = 50;

type SightingSortMode = "best" | "date" | "placement" | "duplicated" | "cheapest" | "relevance";
const SORT_LABELS: Record<SightingSortMode, string> = { date: "Newest", best: "Best results", placement: "Best placement", duplicated: "Most played build", cheapest: "Lowest price", relevance: "Relevance" };
type Outcome = "all" | "winner" | "topCut" | "high";

const OUTCOME_LABELS: Record<Outcome, string> = {
  all: "All",
  winner: "Winners",
  topCut: "Top Cut",
  high: "High performers",
};

/** A deck with no known price is excluded whenever a max-price filter is active – can't call something "budget" without knowing what it costs. */
const MAX_PRICE_OPTIONS = [25, 50, 100, 250];

export default function DeckSightingsView({
  championName,
  setChampionName,
  query,
  searchText,
  onSearchTextChange,
  onClearSearch,
  contentFilters,
  setContentFilters,
  openShared,
}: {
  query: string;
  openShared?: () => void;
  searchText: string;
  onSearchTextChange: (value: string) => void;
  onClearSearch: () => void;
  championName: string | null;
  setChampionName: (v: string | null) => void;
  contentFilters: DeckContentFilterState;
  setContentFilters: (update: (previous: DeckContentFilterState) => DeckContentFilterState) => void;
}) {
  const [, setSearchParams] = useBrowseParams();
  const sightingsData = useDeckSightingsData();
  const secretByDeck = useSearchSecretChampions();
  const sightingsStatus = usePublishedDataStatus("analysis-deck-sightings", "/data/analysis/deck-sightings.json");
  const cardIndexStatus = usePublishedDataStatus("analysis-deck-card-index", "/data/analysis/deck-card-index.json", deckContentFilterCount(contentFilters) > 0);
  const playerName = usePlayerNameById();
  const archetypeData = useArchetypeData();
  const cardIndexData = useDeckCardIndexData(deckContentFilterCount(contentFilters) > 0);
  const contentFiltersLoading = deckContentFilterCount(contentFilters) > 0 && !cardIndexData?.cardNames;
  const cardCatalog = useCardCatalog();
  const cardsByName = catalogByExactName(cardCatalog);

  const contentRelevanceByDeckId = useMemo(() => {
    if (deckContentFilterCount(contentFilters) === 0) return null;
    if (!cardIndexData?.cardNames) return new Map<string, number>();
    const matches = new Map<string, number>();
    for (const deck of cardIndexData.decks) {
      const lines = decodeCardLines([...deck.main, ...deck.material], cardIndexData.cardNames);
      if (deckMatchesContentFilters(lines, contentFilters, cardsByName)) matches.set(deck.deckId, deckContentRelevance(lines, contentFilters, cardsByName));
    }
    return matches;
  }, [cardIndexData, contentFilters, cardsByName]);

  const [category, setCategory] = useBrowseState<string | null>('decks/DeckSightingsView.category', null);
  const [seasonId, setSeasonId] = useBrowseState<number | null>('decks/DeckSightingsView.seasonId', null);
  const [selectedClasses, setSelectedClasses] = useBrowseState<Set<string>>('decks/DeckSightingsView.selectedClasses', new Set());
  const [keyword, setKeyword] = useBrowseState<string | null>('decks/DeckSightingsView.keyword', null);
  const [maxPrice, setMaxPrice] = useBrowseState<number | null>('decks/DeckSightingsView.maxPrice', null);
  const [outcome, setOutcome] = useBrowseState<Outcome>('decks/DeckSightingsView.outcome', "all");
  const [isPending, startTransition] = useTransition();
  const [sortMode, setSortMode] = useBrowseState<SightingSortMode>('decks/DeckSightingsView.sortMode', "date");
  const [secondarySortMode, setSecondarySortMode] = useBrowseState<SightingSortMode | null>('decks/DeckSightingsView.secondarySortMode', null);
  const [sortPriority, setSortPriority] = useBrowseState<SortPriority>('decks/DeckSightingsView.sortPriority', "equal");
  const [dateFrom, setDateFrom] = useBrowseState('decks/DeckSightingsView.dateFrom', "");
  const [dateTo, setDateTo] = useBrowseState('decks/DeckSightingsView.dateTo', "");
  const [visibleCount, setVisibleCount] = useState(SIGHTINGS_PAGE_SIZE);

  const classesByChampion = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of [...(archetypeData?.archetypes ?? []), ...(archetypeData?.namedSpirits ?? [])]) {
      map.set(a.signature, a.classes);
    }
    return map;
  }, [archetypeData]);

  function toggleClass(cls: string) {
    setSelectedClasses((prev) => {
      return toggleFilterValue(prev, cls);
    });
  }

  const categoriesPresent = useMemo(() => {
    if (!sightingsData) return [];
    const present = new Set(sightingsData.sightings.map((s) => s.eventCategory));
    return EVENT_CATEGORY_ORDER.filter((c) => present.has(c));
  }, [sightingsData]);

  const seasonsPresent = useMemo(() => {
    if (!sightingsData) return [];
    const bySeasonId = new Map<number, string>();
    for (const s of sightingsData.sightings) {
      if (s.seasonId !== null && s.seasonName) bySeasonId.set(s.seasonId, s.seasonName);
    }
    return Array.from(bySeasonId.entries()).sort((a, b) => b[0] - a[0]);
  }, [sightingsData]);

  const championsPresent = useMemo(() => {
    if (!sightingsData) return [];
    return championSearchOptions(sightingsData.sightings.map(s => secretByDeck.get(s.deckId) ?? s.championName));
  }, [sightingsData, secretByDeck]);

  const classesPresent = useMemo(() => {
    const present = new Set<string>();
    for (const name of new Set(sightingsData?.sightings.map(sighting => sighting.championName ?? ""))) {
      for (const cls of classesByChampion.get(name) ?? []) present.add(cls);
    }
    return Array.from(present).sort();
  }, [sightingsData, classesByChampion]);

  const keywordsPresent = useMemo(() => {
    if (!sightingsData) return [];
    const present = new Set<string>();
    for (const s of sightingsData.sightings) {
      for (const k of s.keywords ?? []) present.add(k.keyword);
    }
    return Array.from(present).sort();
  }, [sightingsData]);

  const { filtered, withoutDatesCount } = useMemo(() => {
    if (!sightingsData) return { filtered: [], withoutDatesCount: 0 };
    const matching = sightingsData.sightings.filter(
      (s) =>
        (!category || s.eventCategory === category) &&
        (seasonId === null || s.seasonId === seasonId) &&
        (!championName || deckSearchChampion(secretByDeck.get(s.deckId) ?? s.championName) === deckSearchChampion(championName)) &&
        (!contentRelevanceByDeckId || contentRelevanceByDeckId.has(s.deckId)) &&
        matchesFilterValues(classesByChampion.get(s.championName ?? "") ?? [], selectedClasses) &&
        (!keyword || (s.keywords ?? []).some((k) => k.keyword === keyword)) &&
        (maxPrice === null || (s.price !== null && s.price <= maxPrice)) &&
        (outcome === "all" || (outcome === "winner" && s.winner) || (outcome === "topCut" && s.topCut) || (outcome === "high" && s.high)) &&
        (!query || `${secretByDeck.get(s.deckId) ?? ""} ${s.championName ?? ""} ${s.eventName} ${playerName(s.player)}`.toLowerCase().includes(query.toLowerCase())),
    );
    const rows = matching.filter(s => deckDateInRange(s.eventDate, dateFrom, dateTo));
    const compare = (mode: SightingSortMode, a: (typeof rows)[number], b: (typeof rows)[number]) => {
      if (mode === "relevance") {
        const aBand = Math.round((contentRelevanceByDeckId?.get(a.deckId) ?? 0) * 20);
        const bBand = Math.round((contentRelevanceByDeckId?.get(b.deckId) ?? 0) * 20);
        return bBand - aBand;
      }
      if (mode === "best") return b.weightedScore - a.weightedScore;
      if (mode === "placement") {
        const aP = a.placement ?? Infinity;
        const bP = b.placement ?? Infinity;
        return aP === bP ? 0 : aP - bP;
      }
      if (mode === "duplicated") return b.duplicateCount - a.duplicateCount;
      if (mode === "cheapest") {
        const aPrice = a.price === null ? Infinity : Number(a.price.toFixed(2));
        const bPrice = b.price === null ? Infinity : Number(b.price.toFixed(2));
        return aPrice === bPrice ? 0 : aPrice - bPrice;
      }
      return b.eventDate.localeCompare(a.eventDate);
    };
    const primary = (a: (typeof rows)[number], b: (typeof rows)[number]) => compare(sortMode, a, b);
    const fallback = (a: Parameters<typeof primary>[0], b: Parameters<typeof primary>[0]) => b.eventDate.localeCompare(a.eventDate);
    const sorted = secondarySortMode
      ? balancedSort(rows, primary, (a, b) => compare(secondarySortMode, a, b), fallback, sortPriority)
      : [...rows].sort((a, b) => primary(a, b) || fallback(a, b));
    return { filtered: sorted, withoutDatesCount: matching.length };
  }, [sightingsData, secretByDeck, category, seasonId, championName, contentRelevanceByDeckId, selectedClasses, classesByChampion, keyword, maxPrice, outcome, sortMode, secondarySortMode, sortPriority, dateFrom, dateTo, query, playerName]);

  useEffect(() => {
    if (secondarySortMode === sortMode) setSecondarySortMode(null);
    if (deckContentFilterCount(contentFilters) > 0) return;
    if (sortMode === "relevance") setSortMode("date");
    if (secondarySortMode === "relevance") setSecondarySortMode(null);
  }, [sortMode, secondarySortMode, contentFilters, setSortMode, setSecondarySortMode]);

  useEffect(() => {
    setVisibleCount(SIGHTINGS_PAGE_SIZE);
  }, [category, seasonId, championName, contentFilters, selectedClasses, keyword, maxPrice, outcome, sortMode, secondarySortMode, sortPriority, dateFrom, dateTo, query]);

  const visible = filtered.slice(0, visibleCount);
  const activeItems: ActiveDeckFilter[] = [
    ...(championName ? [{ key: 'champion', label: `Champion: ${championName}`, remove: () => setChampionName(null) }] : []),
    ...(query ? [{ key: 'query', label: `Search: ${query}`, remove: onClearSearch }] : []),
    ...(dateFrom || dateTo ? [{ key: 'dates', label: `Event dates: ${dateFrom || 'Any'} – ${dateTo || 'Any'}`, remove: () => { setDateFrom(''); setDateTo(''); } }] : []),
    ...(category ? [{ key: 'category', label: EVENT_CATEGORY_LABELS[category] ?? category, remove: () => setCategory(null) }] : []),
    ...(seasonId !== null ? [{ key: 'season', label: seasonsPresent.find(([id]) => id === seasonId)?.[1] ?? `Season ${seasonId}`, remove: () => setSeasonId(null) }] : []),
    ...Array.from(selectedClasses, value => ({ key: `class:${value}`, label: `Champion class: ${filterLabel(value)}`, remove: () => toggleClass(value) })),
    ...(keyword ? [{ key: 'keyword', label: `Keyword: ${keyword}`, remove: () => setKeyword(null) }] : []),
    ...(maxPrice !== null ? [{ key: 'price', label: `Up to $${maxPrice}`, remove: () => setMaxPrice(null) }] : []),
    ...(outcome !== 'all' ? [{ key: 'outcome', label: OUTCOME_LABELS[outcome], remove: () => setOutcome('all') }] : []),
  ];
  function clearFilters() {
    onClearSearch();
    startTransition(() => {
      setDateFrom(''); setDateTo(''); setCategory(null); setSeasonId(null); setSelectedClasses(new Set()); setKeyword(null); setMaxPrice(null); setOutcome('all');
      setSearchParams(previous => { const next = new URLSearchParams(previous); for (const key of [...next.keys()]) if (key.startsWith('content-') || key === 'champion' || key === 'q') next.delete(key); return next; });
    });
  }
  const contentActive = deckContentFilterCount(contentFilters) > 0;
  const ready = !!sightingsData && !contentFiltersLoading && !isPending && searchText === query && sightingsStatus.phase !== "error" && (!contentActive || cardIndexStatus.phase !== "error") && !(dateFrom && dateTo && dateFrom > dateTo);
  const hasFilters = activeItems.length > 0 || contentActive;
  const onlySharedFilters = activeItems.every(item => item.key === "champion");
  const championImages = useChampionCardImages(Array.from(new Set(visible.map((s) => s.championName).filter((n): n is string => n !== null))));

  return (
    <>
      <div className="mt-7">
        <AliceSearchArtwork>
          <input
            value={searchText}
            onChange={(e) => onSearchTextChange(e.target.value)}
            placeholder="Search player, event, or champion…"
            aria-label="Search tournament results"
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 py-2.5 text-sm text-ctp-text placeholder:text-ctp-subtext0"
          />
        </AliceSearchArtwork>
      </div>

      <BrowseDeckFilters filters={contentFilters} setFilters={setContentFilters} items={activeItems} onClear={clearFilters} prompt={ready ? {
        count: filtered.length, champion: championName,
        removeDates: (dateFrom || dateTo) && withoutDatesCount ? () => startTransition(() => { setDateFrom(""); setDateTo(""); }) : undefined,
        openShared: onlySharedFilters ? openShared : undefined,
      } : undefined} resultLabel={`Show ${filtered.length.toLocaleString()} ${filtered.length === 1 ? "deck" : "decks"}`}>
        <label className="flex flex-col gap-1 text-sm">Champion
          <select
            value={championsPresent.find(name => deckSearchChampion(name) === deckSearchChampion(championName)) ?? championName ?? ""}
            aria-label="Champion"
            onChange={(e) => setChampionName(e.target.value || null)}
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text"
          >
            <option value="">All champions</option>
            {championsPresent.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <SegmentedFilter label="Type" options={[{ value: "", label: "All" }, ...categoriesPresent.map((value) => ({ value, label: EVENT_CATEGORY_LABELS[value] ?? value }))]} value={category ?? ""} onChange={(value) => setCategory(value || null)} />
        <FilterGroup label="Season">
          <select
          value={seasonId ?? ""}
          aria-label="Season"
          onChange={(e) => setSeasonId(e.target.value ? Number(e.target.value) : null)}
          className="min-h-control min-w-0 rounded-md border border-ctp-surface1 bg-ctp-mantle px-2 py-1 text-xs text-ctp-text"
        >
          <option value="">All seasons</option>
          {seasonsPresent.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
          </select>
        </FilterGroup>

      {classesPresent.length > 0 && (
        <MultiSelectFilter label="Class" options={classesPresent.map((value) => ({ value, text: value }))} selected={selectedClasses} onToggle={toggleClass} iconKind="classes" />
      )}

      {keywordsPresent.length > 0 && (
        <FilterGroup label="Keyword">
          <select
            value={keyword ?? ""}
            aria-label="Keyword"
            onChange={(e) => setKeyword(e.target.value || null)}
            className="min-h-control min-w-0 rounded-md border border-ctp-surface1 bg-ctp-mantle px-2 py-1 text-xs text-ctp-text"
          >
            <option value="">Any keyword</option>
            {keywordsPresent.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </FilterGroup>
      )}
        <SegmentedFilter label="Max price" options={[{ value: 0, label: "Any" }, ...MAX_PRICE_OPTIONS.map((value) => ({ value, label: `$${value}` }))]} value={maxPrice ?? 0} onChange={(value) => setMaxPrice(value || null)} />
        <SegmentedFilter label="Outcome" options={(Object.keys(OUTCOME_LABELS) as Outcome[]).map((value) => ({ value, label: OUTCOME_LABELS[value] }))} value={outcome} onChange={setOutcome} />
        <DeckDateRangeFilter label="Event dates" from={dateFrom} to={dateTo} onFrom={value => startTransition(() => setDateFrom(value))} onTo={value => startTransition(() => setDateTo(value))} />
        <DeckContentFilterControls filters={contentFilters} setFilters={setContentFilters} />
      </BrowseDeckFilters>

      <PublishedSourceStatus label="Tournament results" status={sightingsStatus} hasData={Boolean(sightingsData)} />
      {deckContentFilterCount(contentFilters) > 0 && <PublishedSourceStatus label="Deck card filters" status={cardIndexStatus} hasData={Boolean(cardIndexData)} />}
      {((!sightingsData && sightingsStatus.phase !== "error") || (contentFiltersLoading && cardIndexStatus.phase !== "error")) && <DeckResultsSkeleton />}
      {sightingsData && !contentFiltersLoading && filtered.length === 0 && !(ready && hasFilters) && <InlineState className="mt-6">No decks match this filter yet.</InlineState>}
      <DeckResultsOrder summary={<>{(!sightingsData && sightingsStatus.phase === "error") || (contentFiltersLoading && cardIndexStatus.phase === "error") ? "Results unavailable" : !sightingsData || contentFiltersLoading ? "Loading decks…" : `${filtered.length.toLocaleString()} ${filtered.length === 1 ? "deck" : "decks"}`}{isPending && " · Recalculating…"}</>} label={SORT_LABELS[sortMode] + (secondarySortMode ? ` + ${SORT_LABELS[secondarySortMode]}` : "")}>
        <label className="flex flex-col gap-1 text-sm">Sort by
          <select
            value={sortMode}
            aria-label="Sort tournament results"
            onChange={(e) => { const value = e.target.value as SightingSortMode; startTransition(() => setSortMode(value)); }}
            className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2.5 text-sm text-ctp-text"
          >
            <option value="date">Newest</option>
            <option value="best">Best results</option>
            <option value="placement">Best placement</option>
            <option value="duplicated">Most played build</option>
            <option value="cheapest">Lowest price</option>
            {deckContentFilterCount(contentFilters) > 0 && <option value="relevance">Relevance</option>}
          </select>
        </label>
        <label className="mt-2 flex flex-wrap items-center gap-2">
          <span>Second choice</span>
          <select value={secondarySortMode ?? ""} onChange={(e) => { const value = (e.target.value || null) as SightingSortMode | null; startTransition(() => setSecondarySortMode(value)); }} className="min-h-control min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-2 py-2 text-xs text-ctp-text">
            <option value="">None</option>
            {sortMode !== "date" && <option value="date">Newest</option>}
            {sortMode !== "best" && <option value="best">Best results</option>}
            {sortMode !== "placement" && <option value="placement">Best placement</option>}
            {sortMode !== "duplicated" && <option value="duplicated">Most played build</option>}
            {sortMode !== "cheapest" && <option value="cheapest">Lowest price</option>}
            {sortMode !== "relevance" && deckContentFilterCount(contentFilters) > 0 && <option value="relevance">Relevance</option>}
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

      <div className={`mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 ${contentFiltersLoading ? "hidden" : ""}`}>
        {visible.map((sighting) => (
          <BrowseComparisonChoice key={sighting.deckId} deck={sightingComparison(sighting, playerName(sighting.player))}><DeckSightingRow
            sighting={sighting} secretChampion={secretByDeck.get(sighting.deckId)}
            playerName={playerName(sighting.player)}
            championCard={sighting.championName ? championImages.get(sighting.championName) : undefined}
            browseCard
          /></BrowseComparisonChoice>
        ))}
      </div>

      <LoadMore remaining={filtered.length - visibleCount} onLoadMore={() => setVisibleCount((v) => v + SIGHTINGS_PAGE_SIZE)} />
    </>
  );
}
