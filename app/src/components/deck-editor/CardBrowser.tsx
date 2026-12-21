import { RaritySortOptions } from "../filters/CardRarityControls";
import { eligibleRarities, filterCardNames } from "../../features/cards/filters";
import { useCardWinRates } from "../../features/cards/useCardWinRates";
import WinRateSortStatus from "../WinRateSortStatus";
import FilterGroup from "../filters/FilterGroup";
import { catalogSetOptions } from "../../lib/previewCards";
import FilterQuery from "../filters/FilterQuery";
import SearchSelectFilter from "../filters/SearchSelectFilter";
import { PersonalContext, usePersonalTags } from "../../features/personal-tags/usePersonalTags";
import { PersonalFilter } from "../../features/personal-tags/TagControls";
import { usesPersonalTags, parseFilterQuery, toggleFilterValue, type SearchFacet } from "@gatcg/shared";
import { formatUsd } from "../../lib/format";
import PriceSortStatus from "../PriceSortStatus";
import { useDeckPriceByNameState } from "../../features/pricing/useDeckPriceByName";
import type { DeckFormat } from "@gatcg/shared";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { useMemo, useState, type ReactNode } from "react";
import type { Card } from "@gatcg/shared";
import { automaticDeckSection, songDeckAvailable, type DeckEdit, type EditableDeck } from "../../lib/deckEditing";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";
import { SONG_DECK_MAX_DIFFERENT_CARDS } from "../../lib/songDeck";
import { rarityLabel, rarityOptions } from "../../features/cards/rarities";
import FilterPanel from "../filters/FilterPanel";
import MultiSelectFilter from "../filters/MultiSelectFilter";
import DisclosureChevron from "../DisclosureChevron";
import Button from "../ui/Button";
import CardSearchResults from "./CardSearchResults";
import { catalogSearchFilters, emptyCatalogFilters, filterCatalog, isFullCardName, sortCatalogNames, type CatalogTags, type CatalogSort, type CatalogFilters } from "./catalogFilters";

export default function CardBrowser({ defaultSort = "win-rate", format = "UNKNOWN", query: publicQuery, onQuery, destination, onDestination, names, catalog, deck, onEdit, onAdded, owned, collectionStatus, identityElements, suggestedNames, evidence, suppressResults = false, sourceControl, renderStats, statsControls, suggestionStatus }: {
  format?: DeckFormat;
  suggestionStatus?: ReactNode;
  defaultSort?: CatalogSort;
  renderStats?: (name: string) => ReactNode; statsControls?: ReactNode;
  query: string; onQuery: (query: string) => void;
  destination: "automatic" | "main" | "material" | "sideboard" | "maybeboard" | "song"; onDestination: (value: "automatic" | "main" | "material" | "sideboard" | "maybeboard" | "song") => void;
  names: string[]; catalog: Map<string, Card>; deck: EditableDeck; onEdit: (edit: DeckEdit) => void; onAdded?: () => void;
  owned?: ReadonlyMap<string, number>; collectionStatus?: string; identityElements?: ReadonlySet<string>;
  sourceControl?: ReactNode; suppressResults?: boolean; suggestedNames?: string[]; evidence?: ReadonlyMap<string, string>;
}) {
  const store = usePersonalTags();
  const [local, setLocal] = useState<CatalogTags & { owner?: string; expression?: string }>({});
  const query = local.owner === store.userId ? local.expression ?? publicQuery : publicQuery;
  const personal = useMemo(() => ({
    myTags: local.owner === store.userId ? local.myTags : undefined,
    tagStatus: local.owner === store.userId ? local.tagStatus : undefined,
    tagMatchAny: local.owner === store.userId && local.tagMatchAny,
    personalLookup: store.lookup,
  }), [local, store.userId, store.lookup]);
  const privateSearch = Boolean(personal.myTags?.size || personal.tagStatus?.size || usesPersonalTags(parseFilterQuery(query)));
  const sync = useSyncProgress();
  const [filterDraft, setFilters] = useState(() => ({ ...emptyCatalogFilters(), availableElements: undefined as boolean | undefined }));
  const filters = useMemo(() => ({ ...filterDraft, availableElements: filterDraft.availableElements ?? Boolean(identityElements && [...identityElements].some(element => element !== "NORM")) }), [filterDraft, identityElements]);
  const [selectedSort, setSort] = useState<CatalogSort>();
  const sort = selectedSort ?? defaultSort;
  const priceState = useDeckPriceByNameState(sort === "price" || sort === "price-desc");
  const prices = priceState.priceByName;
  const winRateState = useCardWinRates(sort === "win-rate");
  const winRates = winRateState.rates;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState(false);
  const [addError, setAddError] = useState<{ message: string; card?: string }>();
  const searching = privateSearch || sort !== "recommended" || Boolean(query.trim()) || Object.entries(filters).some(([key, value]) => key !== "availableElements" && Boolean(value));
  const activeSuggestions = searching ? undefined : suggestedNames;
  const cards = useMemo(() => [...new Set(catalog.values())], [catalog]);
  const options = (key: "classes" | "elements" | "types" | "subtypes") => [...new Set(cards.flatMap(card => card[key]))].sort();
  const matches = useMemo(() => {
    const allowed = new Set(filterCatalog(cards, query, filters, owned, identityElements, personal).map(card => card.name));
    const canonicalName = (name: string) => {
      const card = catalog.get(name);
      return card && catalog.has(card.name) ? card.name : name;
    };
    const included = new Set(Object.values(deck).flatMap(lines => lines.filter(line => line.quantity > 0).map(line => canonicalName(line.card))));
    const pool = [...new Set((activeSuggestions ?? names).map(canonicalName))].filter(name =>
      (activeSuggestions === undefined || !included.has(name)) &&
      deckDestinationEligibility(catalog.get(name), destination === "automatic" ? automaticDeckSection(catalog.get(name)) : destination).allowed
    );
    const missing = new Set(filterCardNames(pool.filter(name => !catalog.has(name)), new Map(), query));
    const searchFilters = catalogSearchFilters(cards, query, filters, personal);
    const parsed = parseFilterQuery(searchFilters.name);
    return sortCatalogNames(pool.filter(name => allowed.has(catalog.get(name)?.name ?? name) || (!privateSearch && !catalog.has(name) && !Object.values(filters).some(Boolean) && missing.has(name))), catalog, sort === "recommended" && activeSuggestions === undefined ? "name" : sort, prices, winRates, card => eligibleRarities(card, searchFilters, undefined, parsed));
  }, [cards, query, personal, privateSearch, filters, owned, identityElements, activeSuggestions, names, catalog, sort, prices, winRates, deck, destination]);
  const matchingIds = useMemo(() => new Set(matches.flatMap(name => {
    const card = catalog.get(name);
    return card ? [card.uuid] : [];
  })), [matches, catalog]);
  const active = Object.entries(filters).filter(([key, value]) => !["class", "set", "edition", "element", "type", "subtype", "rarity"].includes(key) && Boolean(value)) as [keyof CatalogFilters, string | boolean][];
  const labels: Record<keyof CatalogFilters, string> = { class: "Class", set: "Set", edition: "Printing set", rarity: "Rarity", element: "Element", type: "Type", subtype: "Subtype", costType: "Cost", maxCost: "Maximum cost", ownedOnly: "Owned only", availableElements: "Available elements" };
  const sectionFor = (name: string) => destination === "automatic" ? automaticDeckSection(catalog.get(name)) : destination;
  const quantityFor = (name: string) => (deck[sectionFor(name)] ?? []).find(line => line.card === name)?.quantity ?? 0;
  function toggleSelection(name: string) {
    setSelected(current => { const next = new Set(current); if (next.has(name)) next.delete(name); else next.add(name); return next; });
    setAddError(undefined);
  }
  function addCards(cardNames: Iterable<string>, quantity: number, card?: string) {
    const fail = (message: string) => setAddError({ message, card });
    const additions = [...cardNames].map(name => ({name, section: sectionFor(name), quantity: sectionFor(name) === "song" ? 1 : quantity}));
    const songNames = additions.filter(item => item.section === "song" && !(deck.song ?? []).some(line => line.card === item.name)).map(item => item.name);
    if (songNames.length && !songDeckAvailable(deck, catalog)) { fail("Add level 1 Casella to the Material Deck to use the Song Deck."); return; }
    if (songNames.length && (deck.song ?? []).length + songNames.length > SONG_DECK_MAX_DIFFERENT_CARDS) { fail(`The Song Deck holds at most ${SONG_DECK_MAX_DIFFERENT_CARDS} different Song cards.`); return; }
    const invalid = additions.filter(item => !deckDestinationEligibility(catalog.get(item.name), item.section).allowed);
    if (invalid.length) { fail(`Cannot add ${invalid.map(item=>item.name).join(", ")} to this destination. Choose another destination or deselect these cards.`); return; }
    if (!additions.length) return;
    onEdit({type:"add-many", additions});
    setSelected(new Set());
    setAddError(undefined);
    onAdded?.();
  }
  const facetKeys = { class: "classes", set: "sets", edition: "printingSets", element: "elements", type: "types", subtype: "subtypes", rarity: "rarities" } as const;
  const facets = Object.fromEntries(Object.entries(facetKeys).map(([key, facet]) => [facet, new Set(filters[key as keyof typeof facetKeys] ? filters[key as keyof typeof facetKeys]!.split("|") : [])]));
  return <>
    <FilterQuery key={store.userId ?? "anonymous"} personalTags={store.status === "ready" ? store.tags : undefined}
      actions={<PersonalContext.Provider value={{store}}>
        <PersonalFilter available={matchingIds} filters={catalogSearchFilters(cards, query, filters, personal)}
          onChange={({myTags, tagStatus, tagMatchAny}) => setLocal({owner:store.userId, myTags, tagStatus, tagMatchAny,
            expression:local.owner === store.userId ? local.expression : undefined})}/>
      </PersonalContext.Provider>}
      text={query} facets={{...facets, myTags:personal.myTags, tagStatus:personal.tagStatus, tagMatchAny:personal.tagMatchAny}} isLiteralName={value => isFullCardName(cards, value)} allowed={[...Object.values(facetKeys), "myTags", "tagStatus"] as SearchFacet[]} onChange={(text, next) => {
        const expression = usesPersonalTags(parseFilterQuery(text)) ? text : undefined;
        setLocal({owner:store.userId, expression, myTags:next.myTags, tagStatus:next.tagStatus, tagMatchAny:(next as CatalogTags).tagMatchAny});
        onQuery(expression ? "" : text); setFilters(f => ({...f, ...Object.fromEntries(Object.entries(facetKeys).map(([key, facet]) => [key, [...next[facet] ?? []].join("|")]))})); }} />
    <div className={`grid w-full items-center gap-2 ${sourceControl ? "grid-cols-2" : "grid-cols-1"}`}>
      {sourceControl}
      <label className="flex min-w-0 items-center gap-1 text-sm text-ctp-subtext1"><span className="sr-only">Add to</span><select aria-label="Add to" value={destination} onChange={event => { onDestination(event.target.value as typeof destination); setAddError(undefined); }} className="min-h-12 w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-xs"><option value="automatic">Deck (automatic)</option><option value="main">Main</option><option value="material">Material</option><option value="sideboard">Sideboard</option>{deck.song !== undefined && <option value="song">Song</option>}<option value="maybeboard">Maybeboard</option></select></label>

    </div>

    <FilterPanel activeCount={active.length + Object.values(facets).reduce((n, values) => n + values.size, 0)} onClear={() => setFilters(emptyCatalogFilters())} resultLabel={`Show ${matches.length} cards`}>
    <FilterGroup label="Sort">
    <label className="mt-2 flex items-center justify-between gap-2 text-sm">Sort<span className="relative min-w-0"><select aria-label="Sort cards" value={sort === "recommended" && activeSuggestions === undefined ? "name" : sort} onChange={event=>setSort(event.target.value as CatalogSort)} className="min-h-12 max-w-full min-w-0 appearance-none rounded-lg border border-ctp-surface1 bg-ctp-base pl-3 pr-10!">{suggestedNames !== undefined && <option value="recommended">Recommendation order</option>}<option value="win-rate">Win rate high to low</option><option value="name">Name A–Z</option><option value="name-desc">Name Z–A</option><option value="cost">Cost low to high</option><option value="cost-desc">Cost high to low</option><option value="element">Element</option><option value="price">Price low to high</option><option value="price-desc">Price high to low</option><RaritySortOptions /></select><DisclosureChevron className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" /></span></label>
    </FilterGroup>
    {statsControls}
      <div className="space-y-3 pb-3">
        {Object.entries(facetKeys).map(([key, facet]) => {
          const props = { label: labels[key as keyof typeof facetKeys], options: key === "set" ? catalogSetOptions(cards) : key === "edition" ? [...new Set(cards.flatMap(card => card.editions.map(edition => edition.set.prefix)))].sort().map(value => ({ value, text: value })) : key === "rarity" ? rarityOptions(cards) : options(facet as "classes" | "elements" | "types" | "subtypes").map(value => ({value, text:value})), selected: facets[facet], onToggle: (value: string) => setFilters(f => ({...f, [key]: [...toggleFilterValue(new Set(f[key as keyof typeof facetKeys]?.split("|").filter(Boolean)), value)].join("|")})) };
          return key === "set" || key === "edition" || key === "subtype" ? <SearchSelectFilter key={key} {...props} /> : <MultiSelectFilter key={key} {...props} iconKind={facet === "classes" || facet === "elements" || facet === "types" ? facet : undefined} />;
        })}
        <FilterGroup label="Cost"><div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Cost type<select value={filters.costType} onChange={e => setFilters(f=>({...f,costType:e.target.value}))} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2"><option value="">All</option><option value="memory">Memory</option><option value="reserve">Reserve</option></select></label>
        <label className="text-sm">Maximum cost<input type="number" min={0} value={filters.maxCost} onChange={e=>setFilters(f=>({...f,maxCost:e.target.value}))} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2" /></label>
        </div></FilterGroup>
        <FilterGroup label="Deck and collection">
        <label className="flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" checked={filters.availableElements} disabled={!identityElements?.size} onChange={e=>setFilters(f=>({...f,availableElements:e.target.checked}))} />Available deck elements</label>
        <label className="flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" checked={filters.ownedOnly} disabled={!owned} onChange={e=>setFilters(f=>({...f,ownedOnly:e.target.checked}))} />Only cards I own</label>
        {!owned && <p className="text-xs text-ctp-subtext0">{collectionStatus ?? "Open your collection to load ownership filters."}</p>}
        {!identityElements?.size && <p className="text-xs text-ctp-subtext0">Add Material cards to enable the element filter.</p>}
        </FilterGroup>
      </div>
    </FilterPanel>
    {!!active.length && <div className="mt-2 flex flex-wrap gap-2" aria-label="Active card filters">{active.map(([key,value]) => <button type="button" key={key} onClick={()=>setFilters(f=>({...f,[key]:typeof value === "boolean" ? false : ""}))} className="min-h-12 rounded-full border border-ctp-blue px-3 text-xs text-ctp-blue" aria-label={`Remove ${labels[key]} filter`}>{labels[key]}{typeof value === "string" ? `: ${key === "rarity" ? rarityLabel(value) : value}` : ""} ×</button>)}</div>}
    {sort === "win-rate" && <WinRateSortStatus state={winRateState} />}
    {(sort === "price" || sort === "price-desc") && <PriceSortStatus state={priceState} />}
    {(sort === "price" || sort === "price-desc") && <p className="mt-2 text-xs text-ctp-subtext1">Card estimates across printings, in USD. Unpriced cards appear last.</p>}
    {suggestedNames !== undefined && <h3 className="mt-3 text-sm font-semibold">{searching ? "Search results" : "Suggested cards"}</h3>}
    {!searching && suggestionStatus}
    {!searching && suppressResults ? null : !names.length ? <p role={sync.phase === "error" ? "alert" : "status"} className="py-4 text-sm">{sync.phase === "error" ? "Card catalog could not load. Check your connection and reload to try again." : sync.phase === "done" ? "No cards are available in the catalog yet." : "Loading card catalog…"}</p> : <CardSearchResults format={format} query={query} names={matches} catalog={catalog} renderStats={sort === "price" || sort === "price-desc" ? name => <>{renderStats?.(name)}<p className="text-xs text-ctp-subtext1">{prices.has(name) ? `From ${formatUsd(prices.get(name)!)}` : "Price unavailable"}</p></> : sort === "win-rate" && !renderStats ? name => <>{winRates.has(name) && <p className="text-xs text-ctp-subtext1">{(winRates.get(name)! * 100).toFixed(1)}% adjusted win rate</p>}</> : renderStats} evidence={searching ? undefined : evidence} owned={owned} quantityFor={quantityFor} selected={selected} onToggleSelection={bulkMode ? toggleSelection : undefined} onAdd={name => addCards([name], 1, name)} addError={addError} resultActions={<div className="flex flex-wrap gap-2">
        {bulkMode && !!matches.length && <Button onClick={() => {
          setSelected(current => new Set([...current, ...matches]));
          setAddError(undefined);
        }}>Select all ({matches.length})</Button>}
        <Button variant="ghost" className="aria-pressed:border-ctp-blue aria-pressed:bg-ctp-blue/15 aria-pressed:text-ctp-text" aria-pressed={bulkMode} onClick={() => { setBulkMode(!bulkMode); setSelected(new Set()); setAddError(undefined); }}>Select multiple</Button></div>} />}
    {!!selected.size && <div className="sticky bottom-0 z-10 mt-3 rounded-xl border border-ctp-blue bg-ctp-base p-3 shadow-lg">
      <details><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm">{selected.size} selected<DisclosureChevron /></summary><div className="max-h-40 overflow-y-auto">{[...selected].map(name=><button key={name} type="button" onClick={()=>toggleSelection(name)} aria-label={`Deselect ${name}`} className="flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm">{name}<span aria-hidden="true">×</span></button>)}</div></details>
      {[...selected].some(name=>!matches.includes(name)) && <p className="mb-2 text-xs text-ctp-subtext1">{[...selected].filter(name=>!matches.includes(name)).length} selected outside these results.</p>}
      {addError && !addError.card && <p role="alert" className="mb-2 text-sm text-ctp-yellow">{addError.message}</p>}
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => addCards(selected, 1)} className="min-h-12 rounded-lg border border-ctp-blue px-3 text-sm font-semibold text-ctp-blue">Add 1 each</button><button type="button" onClick={() => addCards(selected, 4)} className="min-h-12 rounded-lg bg-ctp-blue px-3 text-sm font-semibold text-ctp-base">Add playset</button><button type="button" onClick={()=>{setSelected(new Set());setAddError(undefined);}} className="col-span-2 min-h-12 rounded-lg px-3 text-sm">Clear</button></div>
    </div>}
  </>;
}
