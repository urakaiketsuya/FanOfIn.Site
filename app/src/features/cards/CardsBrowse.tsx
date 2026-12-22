import BulkTags from "../personal-tags/BulkTags";
import { useIndexCollection } from "../collection/IndexCollection";
import { RaritySortOptions } from "../../components/filters/CardRarityControls";
import { useBrowseState } from "../../lib/useBrowseState";
import { useCardWinRates } from "./useCardWinRates";
import WinRateSortStatus from "../../components/WinRateSortStatus";
import { compareCardWinRates } from "../../lib/cardWinRateSort";
import { PREVIEW_SET, previewCardSet } from "../../lib/previewCards";
import { PersonalContext, usePersonalFilters, usePersonalTags } from "../personal-tags/usePersonalTags";
import TagEditor from "../personal-tags/TagEditor";
import { TagAction, PersonalFilter } from "../personal-tags/TagControls";
import PersonalGallery from "../personal-tags/PersonalGallery";
import FilterQuery from "../../components/filters/FilterQuery";
import { includeFilterValue, filterValue } from "@gatcg/shared";
import DisclosureChevron from "../../components/DisclosureChevron";
import PriceSortStatus from "../../components/PriceSortStatus";
import { useDeckPriceByNameState } from "../pricing/useDeckPriceByName";
import { compareCardPrices } from "../../lib/cardPriceSort";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CARD_TAG_CATEGORIES, cardTagCategory, parseFilterQuery, searchSetFamily, searchSetFilterPrefix, setFamily, setFamilyPrefix, type OptionValue } from "@gatcg/shared";
import { gatcgApi } from "../../lib/api/client";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { useTabParam } from "../../lib/useTabParam";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import { useCardCatalog } from "./useCardCatalog";
import { editionWithTag, eligibleCardEditions, eligibleRarities, emptyFilterState, filterCards, matchesEdition } from "./filters";
import { useCardTags } from "./cardTags";
import DialogSheet from "../../components/ui/DialogSheet";
import MultiSelectFilter from "../../components/filters/MultiSelectFilter";
import SearchSelectFilter from "../../components/filters/SearchSelectFilter";
import SegmentedFilter from "../../components/filters/SegmentedFilter";
import { toggleSetValue } from "../../components/filters/filterUtils";
import { applyRarity, isRaritySort, rarityOptions } from "./rarities";
import ChampionMessage from "../../components/ChampionMessage";
import CardGrid from "./CardGrid";
import { useFeaturedSets } from "../sets/useFeaturedSets";
import { isBoosterSet } from "../packs/boosterSets";
import PageLayout from "../../components/layout/PageLayout";
import { InlineState } from "../../components/ui/ContentState";

type TabMode = "browse" | "sets" | "my-tags";
const TABS: readonly TabMode[] = ["browse", "sets", "my-tags"];
const TAB_LABELS: Record<TabMode, string> = { browse: "Browse", sets: "By Set", "my-tags": "My Tags" };

export default function CardsBrowse() {
  useDocumentTitle("Cards", "Browse and search the full Grand Archive TCG card database. Filter by class, element, type, and set.");
  const cards = useCardCatalog();
  const collection = useIndexCollection(cards);
  const collectionActive = !!collection.renderControls;
  const syncProgress = useSyncProgress();
  const options = useQuery({ queryKey: ["option-definitions"], queryFn: gatcgApi.getOptionDefinitions });
  const featuredSets = useFeaturedSets();
  const cardTags = useCardTags();
  const [, setSearchParams] = useSearchParams();
  const [tab, setTab] = useTabParam<TabMode>("tab", TABS, "browse");
  const store = usePersonalTags();
  const {filters, update: setFilters, filter} = usePersonalFilters(store);

  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const id = location.state?.personalTagId;
    if (!id || store.status !== "ready") return;
    const tag = store.tags.find(item => item.id === id);
    if (tag) filter(tag, true);
    navigate(location.pathname, {replace: true, state: null});
  }, [location, navigate, store.status, store.tags, filter]);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [sortPending, startSortTransition] = useTransition();
  const [sort, setSort] = useBrowseState('cards/CardsBrowse.sort', "name");
  const priceSort = sort === "price" || sort === "price-desc";
  const priceState = useDeckPriceByNameState(priceSort);
  const winRateState = useCardWinRates(sort === "win-rate");
  const winRates = winRateState.rates;
  const prices = priceState.priceByName;
  const filtered = useMemo(() => {
    const matches = filterCards(cards, filters, cardTags.lookup);
    if (isRaritySort(sort)) {
      const parsed = parseFilterQuery(filters.name);
      return applyRarity(matches.sort((a, b) => a.name.localeCompare(b.name)), card => eligibleRarities(card, filters, cardTags.lookup, parsed), { rarity: "", sort });
    }
    return matches.sort((a, b) => sort === "win-rate" ? compareCardWinRates(a.name, b.name, winRates) : sort === "name" ? a.name.localeCompare(b.name) : compareCardPrices(a.name, b.name, prices, sort === "price-desc"));
  }, [cards, filters, cardTags.lookup, sort, prices, winRates]);
  const setRecoveryCount = useMemo(() => {
    if (tab !== "browse" || !cards.length || filtered.length || !filters.sets.size || (filters.tags?.size && !cardTags.data)) return 0;
    return filterCards(cards, { ...filters, sets: new Set() }, cardTags.lookup).length;
  }, [tab, cards, filtered.length, filters, cardTags.data, cardTags.lookup]);
  const activeFilterCount = (filters.myTags?.size ?? 0) + (filters.tagStatus?.size ?? 0) + (filters.name.trim() ? 1 : 0) + (filters.artist.trim() ? 1 : 0) + filters.classes.size + filters.types.size + filters.subtypes.size + filters.elements.size + filters.sets.size + (filters.speed === "any" ? 0 : 1) + (filters.printingSets?.size ?? 0) + (filters.rarities?.size ?? 0) + (filters.tags?.size ?? 0);

  const artistOptions = useMemo(() => {
    const set = new Set<string>();
    for (const card of cards) {
      for (const ed of card.editions) {
        if (ed.illustrator) set.add(ed.illustrator);
      }
    }
    return Array.from(set).sort();
  }, [cards]);

  const tagOptions = useMemo<OptionValue[]>(
    () => (cardTags.data?.tags ?? []).map((tag) => ({ value: includeFilterValue(tag.name), text: `${tag.name} (${tag.cardCount})` })),
    [cardTags.data],
  );

  const printingOptions = useMemo(() => [...new Map(cards.flatMap(card => card.editions.map(ed => [ed.set.prefix, ed.set.name] as const)))].map(([value, text]) => ({ value, text })), [cards]);

  const setOptions = useMemo<OptionValue[]>(() => {
    const byPrefix = new Map<string, { name: string; releaseDate: string }>();
    for (const card of cards) {
      for (const ed of card.editions) {
        const family = searchSetFamily(ed.set);
        if (!byPrefix.has(family.prefix)) byPrefix.set(family.prefix, { name: family.name, releaseDate: ed.set.release_date });
        const product = searchSetFilterPrefix(ed.set.prefix);
        if (product !== family.prefix && !byPrefix.has(product)) byPrefix.set(product, { name: ed.set.name, releaseDate: ed.set.release_date });
      }
    }
    if (cards.some(card => previewCardSet(card))) byPrefix.set(PREVIEW_SET.prefix, { name: PREVIEW_SET.name, releaseDate: "9999" });
    return Array.from(byPrefix.entries())
      .sort((a, b) => b[1].releaseDate.localeCompare(a[1].releaseDate))
      .map(([prefix, s]) => ({ value: prefix, text: `${s.name} (${prefix})` }));
  }, [cards]);

  // A card can have printings across multiple sets – when the Set filter narrows to exactly one,
  // show that set's specific art (same behavior the old dedicated /sets/:prefix page had) instead
  // of always defaulting to a card's first-ever printing.
  const pickEdition = useMemo(() => {
    if (isRaritySort(sort)) return (card: (typeof cards)[number]) => {
      const eligible = eligibleCardEditions(card, filters, cardTags.lookup).filter(edition => Number.isFinite(edition.rarity) && edition.rarity > 0);
      return eligible.sort((a, b) => a.rarity - b.rarity)[0] ?? card.editions[0];
    };
    if (collectionActive && filters.name.trim()) {
      const parsed = parseFilterQuery(filters.name);
      return (card: (typeof cards)[number]) => eligibleCardEditions(card, filters, cardTags.lookup, parsed)[0];
    }
    if (!filters.sets.size && !filters.printingSets?.size && !filters.rarities?.size && !filters.artist.trim() && !filters.tags?.size) return undefined;
    return (card: (typeof cards)[number]) => editionWithTag(card, filters, cardTags.lookup) ?? card.editions.find(ed => matchesEdition(ed, filters)) ?? card.editions[0];
  }, [filters, cardTags.lookup, sort, collectionActive]);

  function browseSet(prefix: string) {
    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete("set"); next.delete("edition");
      next.set("set", prefix); next.set("tab", "browse");
      return next;
    }, { preventScrollReset: true });
  }

  return (
    <PageLayout width="fluid" data-component="CardsBrowse">
      <div className="[&_input]:min-h-12 [&_button]:min-h-12 [&_button]:min-w-12">
      <PageHeader spacing="contained" title="Cards" actions={<Button variant="ghost" aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setExploreOpen(true); }}>Explore<DisclosureChevron /></Button>} />
      {exploreOpen && <DialogSheet title="Explore cards" onDismiss={() => setExploreOpen(false)}>
        <nav aria-label="Related card pages" className="grid gap-2">
          {[["/cards/staples", "Card staples"], ["/cards/tags", "Tag galleries"], ["/cards/packages", "Packages"], ["/cards/stats", "Card stats"], ["/artists", "Browse artists"], ["/cards/search-reference", "Search reference"]].map(([to, label]) => <Link key={to} to={to} className="flex min-h-12 items-center rounded-lg px-3 text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2">{label}</Link>)}
        </nav>
      </DialogSheet>}
      <div className="mt-3">
        <Tabs baseId="cards-view" variant="pill" tabs={TABS.map((mode) => ({ key: mode, label: TAB_LABELS[mode] }))} active={tab} onChange={setTab} label="Cards view" />
      </div>
      <PersonalContext.Provider value={{store,filter}}>
      <TagEditor store={store}/>
      <TabPanel baseId="cards-view" tab={tab} active={tab}>
      {tab === "my-tags" ? <PersonalGallery store={store} cards={cards} open={tag => {
        filter(tag, true);
        setTab("browse");
      }}/> : tab === "sets" ? (
        <div className="mt-6 space-y-8">
          <p className="text-sm text-ctp-subtext1">Browse expansions and the cards printed in each one.</p>
          {cards.some(card => previewCardSet(card)) && <Button onClick={() => browseSet(PREVIEW_SET.prefix)}>{PREVIEW_SET.name} · {PREVIEW_SET.prefix} · Previews</Button>}
          {!featuredSets && <InlineState className="mt-6">Loading…</InlineState>}
          {featuredSets && featuredSets.length === 0 && <InlineState className="mt-6">No sets found.</InlineState>}
          {(featuredSets ?? []).map((group) => (
            <div key={group.uuid}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <img src={gatcgApi.imageUrl(group.image)} alt={group.name} className="h-10 w-10 rounded object-contain" />
                <h2 className="text-lg font-semibold text-ctp-text">{group.name}</h2>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {group.sets.filter((set, index, all) => {
                  const family = setFamilyPrefix(set.prefix);
                  const representative = all.find(candidate => candidate.prefix === family) ?? all.find(candidate => setFamilyPrefix(candidate.prefix) === family);
                  return all.indexOf(representative!) === index;
                }).map((set) => {
                  const isBooster = isBoosterSet(set, group);
                  return (
                    <div key={set.id} className="flex max-w-full flex-wrap items-center rounded-xl border border-ctp-surface1 bg-ctp-mantle">
                      <button
                        type="button"
                        onClick={() => browseSet(setFamilyPrefix(set.prefix))}
                        className="min-h-12 px-3 py-1.5 text-sm text-ctp-subtext1 hover:text-ctp-text"
                      >
                        {setFamily(set).name}
                        <span className="ml-2 text-xs text-ctp-subtext0">{setFamilyPrefix(set.prefix)}</span>
                      </button>
                      {isBooster && (
                        <Link
                          to={`/packs/${set.prefix}`}
                          className="flex min-h-12 items-center border-l border-ctp-surface1 px-2 py-1.5 text-xs text-ctp-subtext0 hover:bg-ctp-surface0 hover:text-ctp-blue"
                        >
                          Open a Pack
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div role="search" aria-label="Card catalog" className="my-3 rounded-xl border border-ctp-surface1 bg-ctp-base p-3 [&>[data-component=FilterQuery]]:mt-0">
            <FilterQuery personalTags={store.status === "ready" ? store.tags : undefined} compact searchVariant="primary" text={filters.name} facets={filters} onChange={(name, facets) => setFilters(f => ({ ...f, name, ...facets }))} />
            <div className="flex flex-wrap items-center gap-2">
              <Button aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setFiltersOpen(true); }}>Filters{activeFilterCount > 0 && <span className="ml-1">({activeFilterCount})</span>}<DisclosureChevron /></Button>
              <PersonalFilter filters={filters} onChange={setFilters}/>
              <label className="flex min-w-40 flex-1 items-center gap-2 text-sm sm:flex-none"><span className="sr-only">Sort cards</span><span className="relative w-full"><select aria-label="Sort cards" value={sort} onChange={event => startSortTransition(() => setSort(event.target.value))} className="min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-mantle appearance-none pl-3 pr-10!"><option value="name">Name A to Z</option><option value="win-rate">Win rate high to low</option><option value="price">Price low to high</option><option value="price-desc">Price high to low</option><RaritySortOptions /></select><DisclosureChevron className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" /></span></label>
              {collection.toggle}
              {activeFilterCount > 0 && <Button variant="ghost" onClick={() => setFilters(emptyFilterState())}>Clear filters</Button>}
            </div>
          </div>
          {collection.panel}
          {sortPending && <p role="status" className="text-sm text-ctp-subtext1">Recalculating…</p>}
          {sort === "win-rate" && <WinRateSortStatus state={winRateState} />}
          {priceSort && <PriceSortStatus state={priceState} />}
          {filtersOpen && <DialogSheet title="Filters" onDismiss={() => setFiltersOpen(false)} footer={<Button variant="primary" className="w-full" onClick={() => setFiltersOpen(false)}>{!cards.length || (!!filters.tags?.size && !cardTags.data) ? "Show results" : `Show ${filtered.length} ${filtered.length === 1 ? "card" : "cards"}`}</Button>}>
            <div className="space-y-3 [&_button]:min-h-12 [&_button]:min-w-12">
            {activeFilterCount > 0 && <Button variant="ghost" onClick={() => setFilters(emptyFilterState())}>Clear filters</Button>}
            <label htmlFor="browse-artist" className="block text-sm">Artist</label>
            <input
              type="text"
              id="browse-artist"
              list="artist-options"
              aria-label="Search by artist"
              placeholder="Search by artist…"
              value={filters.artist}
              onChange={(e) => setFilters((f) => ({ ...f, artist: e.target.value }))}
              className="min-h-12 w-full max-w-sm rounded-md border border-ctp-surface1 bg-ctp-mantle px-3 py-1.5 text-base text-ctp-text placeholder:text-ctp-subtext0 focus:border-ctp-blue focus:outline-none"
            />
            <datalist id="artist-options">
              {artistOptions.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          {options.data && (
            <>
              <MultiSelectFilter
                label="Class"
                options={options.data.class}
                selected={filters.classes}
                onToggle={(v) => setFilters((f) => ({ ...f, classes: toggleSetValue(f.classes, v) }))}
                iconKind="classes"
              />
              <MultiSelectFilter
                label="Type"
                options={options.data.type}
                selected={filters.types}
                onToggle={(v) => setFilters((f) => ({ ...f, types: toggleSetValue(f.types, v) }))}
                iconKind="types"
              />
              <SearchSelectFilter
                label="Subtype"
                options={options.data.subtype}
                selected={filters.subtypes}
                onToggle={(v) => setFilters((f) => ({ ...f, subtypes: toggleSetValue(f.subtypes, v) }))}
              />
              <MultiSelectFilter
                label="Element"
                options={options.data.element}
                selected={filters.elements}
                onToggle={(v) => setFilters((f) => ({ ...f, elements: toggleSetValue(f.elements, v) }))}
                iconKind="elements"
              />
              <SearchSelectFilter
                label="Set"
                options={setOptions}
                selected={filters.sets}
                onToggle={(v) => setFilters((f) => ({ ...f, sets: toggleSetValue(f.sets, v) }))}
              />
              <MultiSelectFilter label="Rarity" options={rarityOptions(cards)} selected={filters.rarities ?? new Set()} onToggle={value => setFilters(f => ({...f, rarities: toggleSetValue(f.rarities ?? new Set(), value)}))} />
              <SearchSelectFilter label="Printing edition (optional)" options={printingOptions} selected={filters.printingSets ?? new Set()} onToggle={value => setFilters(f => ({ ...f, printingSets: toggleSetValue(f.printingSets ?? new Set(), value) }))} />
              {tagOptions.length > 0 && (
                <div className="space-y-3">
                  <p className="text-sm font-semibold">Community tags</p>
                  {CARD_TAG_CATEGORIES.map(category => <SearchSelectFilter key={category} label={`${category} tags`} options={tagOptions.filter(tag => cardTagCategory(filterValue(tag.value)) === category)} selected={new Set([...filters.tags ?? []].filter(tag => tagOptions.some(option => cardTagCategory(filterValue(option.value)) === category && filterValue(option.value).toLowerCase() === filterValue(tag).toLowerCase())))} onToggle={value => setFilters(f => ({ ...f, tags: toggleSetValue(f.tags ?? new Set(), value) }))} />)}
                </div>
              )}
              <SegmentedFilter label="Speed" options={[{ value: "any", label: "All" }, { value: "fast", label: "Fast" }, { value: "normal", label: "Normal" }]} value={filters.speed} onChange={(speed) => setFilters((f) => ({ ...f, speed }))} />
            </>
          )}

          {cardTags.local.isError && <p role="status" className="mt-3 text-sm">Local contributions unavailable; showing imported tags. <button className="min-h-12 px-3 text-ctp-blue" onClick={() => void cardTags.local.refetch()}>Retry contributions</button></p>}
          {!cardTags.data && <p role="status" className="mt-3 text-sm text-ctp-subtext0">{cardTags.status.phase === "error" ? <>Community tags unavailable. <button type="button" onClick={cardTags.status.retry} className="min-h-12 px-3 text-ctp-blue focus-visible:outline-2">Retry tags</button></> : "Loading community tags…"}</p>}

          {options.isPending && <p role="status" className="text-sm">Loading filters…</p>}
          {options.isError && <p role="status" className="mt-3 text-sm text-ctp-subtext1">Advanced filters could not load. You can still search by card name. <Button variant="ghost" onClick={() => void options.refetch()}>Retry filters</Button></p>}

            <Link to="/cards/search-reference" className="flex min-h-12 items-center text-sm text-ctp-blue underline">Search reference</Link>
            </div>
          </DialogSheet>}
          {!!filters.tags?.size && !cardTags.data && <p role="status" className="mt-3 text-sm">{cardTags.status.phase === "error" ? <>Community tags unavailable. <Button onClick={cardTags.status.retry}>Retry tags</Button></> : "Loading community tags…"}</p>}
          {filters.artist && <Button variant="ghost" className="mt-2" onClick={() => setFilters(f => ({ ...f, artist: "" }))}>Artist: {filters.artist} ×</Button>}
          {filters.speed !== "any" && <Button variant="ghost" className="mt-2" onClick={() => setFilters(f => ({ ...f, speed: "any" }))}>Speed: {filters.speed} ×</Button>}
          {!cards.length && syncProgress.phase === "error" && <div className="mt-6 flex flex-wrap items-center gap-2"><InlineState tone="danger">Card catalog unavailable.</InlineState><Button onClick={() => window.location.reload()}>Retry</Button></div>}
          {!cards.length && (syncProgress.phase === "idle" || syncProgress.phase === "syncing") && <InlineState className="mt-6">Loading cards…</InlineState>}
          {!cards.length && syncProgress.phase === "done" && <InlineState className="mt-6">No cards are available.</InlineState>}
          {cards.length > 0 && filtered.length === 0 && (!filters.tags?.size || !!cardTags.data) && (
            <div className="mt-6 rounded-xl border border-ctp-surface1 p-5"><h2 className="text-lg font-semibold">No matching cards</h2>{setRecoveryCount > 0 ? <ChampionMessage speaker="Nico" className="mt-3" action={{
              label: "Clear set filter", onClick: () => setFilters(current => ({ ...current, sets: new Set() })),
            }}>
              {setRecoveryCount === 1 ? "One card matches" : `${setRecoveryCount.toLocaleString()} cards match`} when you clear the set filter.
            </ChampionMessage> : <><p className="mt-2 text-sm text-ctp-subtext1">Try a different name or clear your filters to browse the catalog.</p><Button className="mt-3" onClick={() => setFilters(emptyFilterState())}>Browse all cards</Button></>}</div>
          )}

          <BulkTags cards={filtered}>
          {filtered.length > 0 && (!filters.tags?.size || !!cardTags.data) && <CardGrid renderControls={collection.renderControls} renderTags={card => <TagAction card={card} hideEditor/>} cards={filtered} pickEdition={pickEdition} prices={priceSort ? prices : undefined} winRates={sort === "win-rate" ? winRates : undefined} />}
          </BulkTags>

        </>
      )}
      </TabPanel>
      </PersonalContext.Provider>
    </div>
    </PageLayout>
  );
}
