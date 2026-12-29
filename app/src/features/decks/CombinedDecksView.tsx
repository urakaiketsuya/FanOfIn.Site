import { catalogByExactName } from "../../lib/catalogSelectors";
import { Link } from "react-router-dom";
import { collectedDecklist, isCollectedOnlyBuild, secretDeckChampion } from "@gatcg/shared";
import { useCollectedDecks, useCollectedStatus, collectedSignature } from "./collectedData";
import CollectedDeckCard from "./CollectedDeckCard";
import { BrowseComparisonChoice } from "./BrowseComparison";
import { publicComparison, sightingComparison } from "./browseComparisonModel";
import BrowseDeckFilters from "./BrowseDeckFilters";
import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import DeckResultsOrder from "./DeckResultsOrder";
import type { ActiveDeckFilter } from "../../components/deck-search/ActiveDeckFilters";
import { decodeCardLines, deckSearchChampion } from "@gatcg/shared";
import DeckContentFilterControls from "./DeckContentFilterControls";
import { deckContentFilterCount, deckMatchesContentFilters } from "./deckContentFilters";
import { useDeckCardIndexData } from "../archetypes/data";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useTransition } from "react";
import { useBrowseParams } from "../../lib/useBrowseParams";
import { DECK_QUERY_DELAY_MS } from "../../components/deck-search/useDeckSearch";
import type { PublicDeckSummary } from "@gatcg/shared";
import { deckDateInRange } from "./deckDateRange";
import DeckSightingsView from "./DeckSightingsView";
import type { DeckContentFilterState } from "./deckContentFilters";
import { accountApi } from "../../lib/accountApi";
import { usePublishedDataStatus } from "../../lib/sync/usePublishedData";
import PublishedSourceStatus from "../../components/PublishedSourceStatus";
import Button from "../../components/ui/Button";
import { Select, TextInput } from "../../components/ui/FormControl";
import { InlineState } from "../../components/ui/ContentState";
import { PublicDeckCard } from "../account/PublicDeckCard";
import { useDeckSightingsData } from "../topdecks/data";
import DeckSightingRow from "../topdecks/DeckSightingRow";
import { championSearchOptions, sharedSearchSecretChampion } from "./deckSearchChampions";
import { useSearchSecretChampions } from "./useSearchSecretChampions";
import { usePlayerNameById } from "../tournaments/data";

export default function CombinedDecksView({ contentFilters, setContentFilters }: {
  contentFilters: DeckContentFilterState;
  setContentFilters: (update: (previous: DeckContentFilterState) => DeckContentFilterState) => void;
}) {
  const [params, setParams] = useBrowseParams();
  const source = ["shared", "tournament", "collected"].includes(params.get("source") ?? "") ? params.get("source")! : "all";
  const showShared = source === "all" || source === "shared";
  const showCollected = source === "all" || source === "collected";
  const collected = useCollectedDecks(showCollected);
  const collectedStatus = useCollectedStatus(showCollected);
  const dateFrom = params.get("from") ?? "";
  const dateTo = params.get("to") ?? "";
  const sort = ["oldest", "champion"].includes(params.get("sort") ?? "") ? params.get("sort")! : "newest";
  const [visitedTournament, setVisitedTournament] = useState(source === "tournament");
  useEffect(() => { if (source === "tournament") setVisitedTournament(true); }, [source]);
  const query = params.get("q") ?? "";
  const [draft, setDraft] = useState({ value: query, committed: query });
  const searchText = draft.committed === query ? draft.value : query;
  if (draft.committed !== query) setDraft({ value: query, committed: query });
  const commitSearch = useEffectEvent((value: string) => update("q", value));
  useEffect(() => {
    if (searchText === query) return;
    const timer = setTimeout(() => commitSearch(searchText), DECK_QUERY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText, query]);
  function editSearch(value: string) {
    setDraft({ value, committed: query });
  }
  function clearSearch() {
    editSearch("");
    update("q", "");
  }
  const format = params.get("format") ?? "";
  const champion = params.get("champion") ?? "";
  const [shared, setShared] = useState<PublicDeckSummary[]>([]);
  const sharedPages = useRef({
    next: 1 as number | null,
    decks: new Map<string, PublicDeckSummary>(),
    pending: null as ReturnType<typeof accountApi.discoverDecks> | null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [visibleCount, setVisibleCount] = useState(30);
  const [pending, startTransition] = useTransition();
  const sightings = useDeckSightingsData();
  const secretByDeck = useSearchSecretChampions(source === "all");
  const tournamentHashes = useMemo(() => new Set(sightings?.sightings.map(d => d.deckHash)), [sightings]);
  const collectedBuilds = useMemo(() => (collected?.decks ?? []).map(deck => {
    const list = collectedDecklist(deck.variants[0], collected!.cardNames);
    return { ...deck, secretChampion: secretDeckChampion(list), signature: collectedSignature(deck, collected!.cardNames), lines: [...list.main, ...list.material].map(l => ({ name: l.card, quantity: l.quantity })) };
  }), [collected]);
  const catalog = useCardCatalog();
  const cardsByName = catalogByExactName(catalog);
  const contentActive = deckContentFilterCount(contentFilters) > 0;
  const cardIndex = useDeckCardIndexData(contentActive && source === "all");
  const cardStatus = usePublishedDataStatus("analysis-deck-card-index", "/data/analysis/deck-card-index.json", contentActive && source === "all");
  const matchingIds = useMemo(() => {
    if (!contentActive || source !== "all") return null;
    return new Set((cardIndex?.decks ?? []).filter(deck => cardIndex?.cardNames && deckMatchesContentFilters(decodeCardLines([...deck.main, ...deck.material], cardIndex.cardNames), contentFilters, cardsByName)).map(deck => deck.deckId));
  }, [cardIndex, contentActive, contentFilters, cardsByName, source]);
  const status = usePublishedDataStatus("analysis-deck-sightings", "/data/analysis/deck-sightings.json");
  const playerName = usePlayerNameById();
  useEffect(() => {
    const progress = sharedPages.current;
    if (!showShared || progress.next === null) return;

    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      while (active && progress.next !== null) {
        const pending = progress.pending ??= accountApi.discoverDecks(new URLSearchParams({ page: String(progress.next) }));
        const result = await pending.finally(() => {
          if (progress.pending === pending) progress.pending = null;
        });
        if (!active) return;
        for (const deck of result.decks) progress.decks.set(deck.publicSlug, deck);
        progress.next = result.nextPage;
        setShared([...progress.decks.values()].map(deck => ({ ...deck, secretChampion: sharedSearchSecretChampion(deck) })));
      }
    })().catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Shared decks could not be loaded.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [retry, showShared]);
  const champions = useMemo(() => championSearchOptions([
    ...collectedBuilds.map(d => d.secretChampion ?? d.championName),
    ...shared.map(d => d.secretChampion ?? d.championName),
    ...(source === "all" ? (sightings?.sightings ?? []).map(d => secretByDeck.get(d.deckId) ?? d.championName) : []),
  ]), [shared, sightings, collectedBuilds, secretByDeck, source]);
  const matches = useMemo(() => {
    const search = query.trim().toLowerCase();
    return (name: string | null, text: string) => (!champion || deckSearchChampion(champion) === deckSearchChampion(name)) && (!search || `${name ?? ""} ${text}`.toLowerCase().includes(search));
  }, [champion, query]);
  const sharedMatches = useMemo(() => shared.filter(deck =>
    (!format || deck.format === format) &&
    matches(deck.secretChampion ?? deck.championName, `${deck.title} ${deck.championName ?? ""} ${deck.owner.displayName}`) &&
    (!contentActive || (deck.cardNames && deckMatchesContentFilters(deck.cardNames.map(name => ({ name, quantity: 1 })), contentFilters, cardsByName))),
  ), [shared, format, matches, contentActive, contentFilters, cardsByName]);
  const candidates = useMemo(() => {
    const collectedRows = showCollected && sightings ? collectedBuilds.filter(d => isCollectedOnlyBuild(d, tournamentHashes) && (!format || d.format === format) && matches(d.secretChampion ?? d.championName, d.title) && (!contentActive || deckMatchesContentFilters(d.lines, contentFilters, cardsByName))).map(deck => ({ kind: "collected" as const, id: deck.id, date: deck.collectedAt, deck })) : [];
    const sharedSignatures = new Set(source === "all" ? sharedMatches.filter(d => d.buildSignature && deckDateInRange(d.publishedAt, dateFrom, dateTo)).map(d => `${d.format}:${d.buildSignature}`) : []);
    return [
      ...collectedRows.filter(row => !sharedSignatures.has(`${row.deck.format}:${row.deck.signature}`)),
      ...(showShared ? sharedMatches.map(deck => ({ kind: "shared" as const, id: deck.publicSlug, date: deck.publishedAt, deck })) : []),
      ...(source === "all" && format !== "PANTHEON" ? (sightings?.sightings ?? []).filter(d => (!matchingIds || matchingIds.has(d.deckId)) && matches(secretByDeck.get(d.deckId) ?? d.championName, `${d.championName ?? ""} ${d.eventName} ${playerName(d.player)}`)).map(deck => ({ kind: "tournament" as const, id: deck.deckId, date: deck.eventDate.slice(0, 10), deck })) : []),
    ];
  }, [source, sharedMatches, showShared, dateFrom, dateTo, sightings, matches, format, playerName, contentActive, contentFilters, cardsByName, matchingIds, showCollected, collectedBuilds, tournamentHashes, secretByDeck]);
  const rows = useMemo(() => candidates.filter(row => deckDateInRange(row.date, dateFrom, dateTo)).sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      const aChampion = (a.kind === "tournament" ? secretByDeck.get(a.deck.deckId) : a.deck.secretChampion) ?? a.deck.championName;
      const bChampion = (b.kind === "tournament" ? secretByDeck.get(b.deck.deckId) : b.deck.secretChampion) ?? b.deck.championName;
      const byChampion = aChampion === null ? (bChampion === null ? 0 : 1)
        : bChampion === null ? -1 : aChampion.localeCompare(bChampion);
      return (sort === "oldest" ? -byDate : sort === "champion" ? byChampion || byDate : byDate)
        || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id);
  }), [candidates, dateFrom, dateTo, sort, secretByDeck]);
  function update(key: string, value: string) {
    const apply = () => { setParams(previous => { const next = new URLSearchParams(previous); if (value) next.set(key, value); else next.delete(key); next.delete("page"); return next; }, { replace: true }); setVisibleCount(30); };
    startTransition(apply);
  }
  const activeItems: ActiveDeckFilter[] = [
    ...[['champion', champion], ['format', format], ['from', dateFrom], ['to', dateTo], ['q', query]].filter(([, value]) => value).map(([key, value]) => ({ key, label: `${({ champion: 'Champion', format: 'Format', from: 'From', to: 'Through', q: 'Search' } as Record<string, string>)[key]}: ${value}`, remove: () => key === "q" ? clearSearch() : update(key, '') })),
  ];
  function clearFilters() {
    editSearch("");
    startTransition(() => {
      setParams(previous => {
        const next = new URLSearchParams(previous);
        for (const key of [...next.keys()]) if (key.startsWith("content-")) next.delete(key);
        for (const key of ["q", "champion", "format", "from", "to", "page"]) next.delete(key);
        return next;
      }, { replace: true });
      setVisibleCount(30);
    });
  }
  const waiting = (showCollected && !sightings && status.phase !== "error") || (showCollected && !collected && collectedStatus.phase !== "error") || (showShared && loading);
  const failed = (showCollected && !sightings && status.phase === "error") || (showCollected && !collected && collectedStatus.phase === "error") || (showShared && Boolean(error));
  const ready = !waiting && !failed && !pending && searchText === query && (!contentActive || source !== "all" || !!cardIndex) && !(dateFrom && dateTo && dateFrom > dateTo);
  const hasFilters = activeItems.length > 0 || contentActive;
  const sharedReady = sharedPages.current.next === null && !error;
  const sharedMatchAvailable = sharedReady && !query && !dateFrom && !dateTo && sharedMatches.length > 0;
  const tournamentSharedMatch = sharedMatchAvailable && sharedMatches.some(deck => deck.format === "STANDARD");
  function openTournamentShared() {
    startTransition(() => {
      setParams(previous => {
        const next = new URLSearchParams(previous);
        next.set("source", "shared");
        next.set("format", "STANDARD");
        next.delete("page");
        return next;
      }, { replace: true });
      setVisibleCount(30);
    });
  }

  return <>
    <div className="mt-4">
      <label className="flex flex-col gap-1 text-xs">Source<Select aria-label="Deck source" value={source} onChange={e => update("source", e.target.value)}><option value="all">All sources</option><option value="shared">Shared decks</option><option value="collected">Collected builds</option><option value="tournament">Tournament decks</option></Select></label>
    </div>
    {(source === "tournament" || visitedTournament) && <div hidden={source !== "tournament"}>
      <DeckSightingsView championName={champion || null} setChampionName={value => update("champion", value ?? "")} query={query} searchText={searchText} onSearchTextChange={editSearch} onClearSearch={clearSearch} contentFilters={contentFilters} setContentFilters={setContentFilters} openShared={tournamentSharedMatch ? openTournamentShared : undefined} />
    </div>}
    {source !== "tournament" && <>
    <div className="mt-4 flex flex-wrap items-end gap-2">
      <label className="flex min-w-0 basis-full flex-col gap-1 text-xs sm:flex-1">Search decks
        <AliceSearchArtwork>
          <TextInput aria-label="Search decks" placeholder="Deck, champion, player, or event" value={searchText} onChange={e => editSearch(e.target.value)} />
        </AliceSearchArtwork>
      </label>
    </div>
    <BrowseDeckFilters filters={contentFilters} setFilters={setContentFilters} items={activeItems} onClear={clearFilters} prompt={ready ? {
      count: rows.length, champion,
      removeDates: (dateFrom || dateTo) && candidates.length ? () => {
        startTransition(() => {
          setParams(previous => { const next = new URLSearchParams(previous); next.delete("from"); next.delete("to"); next.delete("page"); return next; }, { replace: true });
          setVisibleCount(30);
        });
      } : undefined,
      openShared: source === "collected" && sharedMatchAvailable ? () => update("source", "shared") : undefined,
    } : undefined} resultLabel={`Show ${rows.length.toLocaleString()} ${rows.length === 1 ? "deck" : "decks"}`}>
      <div className="space-y-4">
        <label className="flex min-w-0 flex-col gap-1 text-sm">Champion
          <Select aria-label="Champion" value={champions.find(name => deckSearchChampion(name) === deckSearchChampion(champion)) ?? champion} onChange={e => update("champion", e.target.value)}><option value="">All champions</option>{champions.map(name => <option key={name}>{name}</option>)}</Select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">Format
          <Select aria-label="Deck format" value={format} onChange={e => update("format", e.target.value)}><option value="">All formats</option><option value="STANDARD">Standard</option><option value="PANTHEON">Pantheon</option></Select>
        </label>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm">Published / event / collected date</legend>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1 text-xs">From<TextInput aria-label="Date from" type="date" value={dateFrom} max={dateTo || undefined} onInput={e => update("from", e.currentTarget.value)} /></label>
            <label className="flex min-w-0 flex-col gap-1 text-xs">Through<TextInput aria-label="Date through" type="date" value={dateTo} min={dateFrom || undefined} onInput={e => update("to", e.currentTarget.value)} /></label>
          </div>
          {dateFrom && dateTo && dateFrom > dateTo && <p role="alert" className="mt-2 text-sm text-ctp-red">Choose an end date on or after the start date.</p>}
        </fieldset>
        <DeckContentFilterControls filters={contentFilters} setFilters={setContentFilters} />
      </div>
    </BrowseDeckFilters>
    {contentActive && source === "all" && <PublishedSourceStatus label="Deck card index" status={cardStatus} hasData={!!cardIndex} />}
    {source !== "collected" && contentActive && shared.some(deck => !deck.cardNames) && <InlineState>Card lists are unavailable for some shared decks.</InlineState>}
    {showCollected && <PublishedSourceStatus label="Tournament decks" status={status} hasData={Boolean(sightings)} />}
    {showShared && loading && <InlineState className="mt-4">{shared.length > 0 ? "Loading more shared decks…" : "Loading shared decks…"}</InlineState>}
    {showShared && error && <InlineState tone="danger" className="mt-4">
      <p>{shared.length > 0 ? "Some shared decks could not be loaded." : "Shared decks could not be loaded."}</p>
      <Button onClick={() => setRetry(value => value + 1)}>Retry shared decks</Button>
    </InlineState>}
    {showCollected && <PublishedSourceStatus label="Collected builds" status={collectedStatus} hasData={!!collected} />}
    <DeckResultsOrder summary={<>{waiting && !rows.length ? "Loading decks…" : `${rows.length.toLocaleString()} ${rows.length === 1 ? "deck" : "decks"}`}{pending ? " · Recalculating…" : ""}</>} label={sort === 'oldest' ? 'Oldest first' : sort === 'champion' ? 'Champion A–Z' : 'Newest first'}>
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs sm:flex-none">Sort by
        <Select aria-label="Sort decks" value={sort} onChange={e => update("sort", e.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="champion">Champion A–Z</option>
        </Select>
      </label>
    </DeckResultsOrder>
    {!rows.length && !waiting && !failed && (!contentActive || source !== "all" || !!cardIndex) && !(ready && hasFilters) && <InlineState className="mt-4">No decks match these filters.</InlineState>}
    <div className="mt-3 grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]">{rows.slice(0, visibleCount).map(row => row.kind === "collected" ? <CollectedDeckCard key={`collected:${row.id}`} deck={row.deck} names={collected!.cardNames} /> : row.kind === "shared" ? <BrowseComparisonChoice key={`shared:${row.id}`} deck={publicComparison(row.deck)}><PublicDeckCard deck={row.deck} />{source === "all" && collectedBuilds.filter(d => isCollectedOnlyBuild(d, tournamentHashes) && d.format === row.deck.format && d.signature === row.deck.buildSignature).map(d => <Link className="inline-flex min-h-control items-center px-3 text-sm text-ctp-blue" key={d.id} to={`/decks/collected/${d.id}`}>Collected list variants</Link>)}</BrowseComparisonChoice> : <BrowseComparisonChoice key={`tournament:${row.id}`} deck={sightingComparison(row.deck, playerName(row.deck.player))}><DeckSightingRow sighting={row.deck} secretChampion={secretByDeck.get(row.deck.deckId)} championCard={undefined} playerName={playerName(row.deck.player)} browseCard /></BrowseComparisonChoice>)}</div>
    {rows.length > visibleCount && <Button className="mt-4" onClick={() => setVisibleCount(value => value + 30)}>Load more</Button>}
    </>}
  </>;
}
