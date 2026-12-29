import BulkTags from "../personal-tags/BulkTags";
import CollectionBinderReview from "./CollectionBinderReview";
import CollectionPrintingGrid, { PrintingView } from "./CollectionPrintingGrid";
import { matchingPrintings } from "./collectionPrintings";
import CollectionQuantityControls from "./CollectionQuantityControls";
import { parseFilterQuery } from "@gatcg/shared";
import { RaritySortOptions } from "../../components/filters/CardRarityControls";
import { applyRarity, isRaritySort } from "../cards/rarities";
import { useBrowseState } from "../../lib/useBrowseState";
import GroupedCardResults from "../../components/GroupedCardResults";
import { PersonalContext, usePersonalFilters, usePersonalTags } from "../personal-tags/usePersonalTags";
import TagEditor from "../personal-tags/TagEditor";
import { TagAction } from "../personal-tags/TagControls";
import { type Card, type CollectionEntry, type CollectionUpdateLine } from "@gatcg/shared";
import { useEffect, useMemo, useState, useRef, type ReactNode, useTransition } from "react";
import { Link } from "react-router-dom";
import Tabs from "../../components/ui/Tabs";
import Button from "../../components/ui/Button";
import CardResult from "../../components/CardResult";
import CollectionCardSheet from "./CollectionCardSheet";

import { shoppingDraftKey } from "./shoppingDraft";
import CollectionPurchase from "./CollectionPurchase";
import CollectionCardFilters from "./CollectionCardFilters";
import { emptyFilterState, eligibleRarities, filterCards, matchesEdition } from "../cards/filters";
import { completePlaysetLine, playsetProgress, playsetTarget, supportsPlayset } from "./collectionPlaysets";

export default function CollectionBrowser({ catalogReady, cards, entries, savedEntries = entries, busy = false, preview = false, quickBuyOwner, ownershipReady = false, onUpdate, renderTracking, renderStatus, focusCardUuid, onReviewDraft }: {
  catalogReady?: boolean; quickBuyOwner?: string | null; ownershipReady?: boolean;
  focusCardUuid?: string | null; onReviewDraft?: () => void;
  renderStatus?: (uuid: string) => ReactNode;
  renderTracking?: (uuid: string, name: string) => ReactNode;
  cards: Card[]; entries: CollectionEntry[]; savedEntries?: CollectionEntry[]; busy?: boolean; preview?: boolean;
  onUpdate?: (lines: CollectionUpdateLine[], source: string) => Promise<void>;
}) {
  const quickBuy = quickBuyOwner !== undefined;
  const [view, setView] = useBrowseState<"all" | "owned">('collection/CollectionBrowser.view', "all");
  const [tradeCard, setTradeCard] = useState<Card>();
  const [editing, setEditing] = useState<string | null>(null);
  const store = usePersonalTags();
  const {filters: cardFilters, update: setCardFilters, filter} = usePersonalFilters(store, quickBuy ? "buy-" : "collection-");
  const focusedCardName = cards.find(card => card.uuid === focusCardUuid)?.name;
  const lastFocused = useRef<string | null>(null);
  useEffect(() => {
    if (!focusCardUuid) { lastFocused.current = null; return; }
    if (!focusedCardName || lastFocused.current === focusCardUuid) return;
    lastFocused.current = focusCardUuid;
    setView("all"); setCardFilters({ ...emptyFilterState(), name: focusedCardName });
    setEditing(focusCardUuid);
  }, [focusCardUuid, focusedCardName, setCardFilters, setView]);
  const [sortPending, startSortTransition] = useTransition();
  const [sort, setSort] = useBrowseState('collection/CollectionBrowser.sort', "name");
  const quantities = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of entries) result.set(entry.cardUuid, (result.get(entry.cardUuid) ?? 0) + Math.max(0, entry.ownedQuantity));
    return result;
  }, [entries]);
  const pool = cards;
  const filteredPool = useMemo(() => filterCards(pool, cardFilters), [pool, cardFilters]);
  const [missingOnly, setMissingOnly] = useState(false);
  const [expanded, setExpanded] = useBrowseState("collection/setPrintings", true);
  const setScope = !quickBuy && [...cardFilters.sets, ...(cardFilters.printingSets ?? [])].some(value => !value.startsWith("-"));
  const printings = useMemo(() => setScope && expanded ? matchingPrintings(filteredPool, cardFilters) : null, [setScope, expanded, filteredPool, cardFilters]);
  const playsets = playsetProgress(filteredPool, quantities);
  const ownedMatches = filteredPool.filter(card => (quantities.get(card.uuid) ?? 0) > 0).length;
  const savedQuantities = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of savedEntries) result.set(entry.cardUuid, (result.get(entry.cardUuid) ?? 0) + Math.max(0, entry.ownedQuantity));
    return result;
  }, [savedEntries]);
  // Keep saved cards visible through removal drafts; additions remain in the full catalog.
  const matchingCards = useMemo(() => {
    const matching = filteredPool.filter(card => view === "all" ? preview || !missingOnly || !quantities.get(card.uuid) : (savedQuantities.get(card.uuid) ?? 0) > 0 || (quantities.get(card.uuid) ?? 0) > 0)
      .sort((a, b) => sort === "owned" ? (savedQuantities.get(b.uuid) ?? 0) - (savedQuantities.get(a.uuid) ?? 0) || a.name.localeCompare(b.name) : sort === "name-desc" ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name));
    if (!isRaritySort(sort)) return matching;
    const parsed = parseFilterQuery(cardFilters.name);
    return applyRarity(matching, card => eligibleRarities(card, cardFilters, undefined, parsed), { rarity: "", sort });
  }, [filteredPool, view, sort, savedQuantities, quantities, cardFilters, missingOnly, preview]);
  function art(card: Card): Card {
    const preferred = card.editions.find(edition => matchesEdition(edition, cardFilters));
    return preferred ? { ...card, editions: [preferred, ...card.editions.filter(edition => edition !== preferred)] } : card;
  }
  if (!cards.length) return <p role="status" className="mt-4 text-sm text-ctp-subtext1">Loading cards…</p>;
  return <PersonalContext.Provider value={{store,filter}}>
    <TagEditor store={store}/>
    <section className="mt-3 [&_button]:scroll-mb-32 [&_input]:scroll-mb-32 [&_button]:min-h-12 [&_button]:min-w-12 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-ctp-blue">
    {!quickBuy && <Tabs baseId="collection-cards" label="Collection cards" active={view} onChange={next => { setView(next); }} tabs={preview ? [{ key: "all", label: "All cards" }] : [{ key: "all", label: "All cards" }, { key: "owned", label: "Owned cards" }]} />}
    <div role={quickBuy ? undefined : "tabpanel"} id={quickBuy ? undefined : `collection-cards-panel-${view}`} aria-labelledby={quickBuy ? undefined : `collection-cards-tab-${view}`} tabIndex={quickBuy ? undefined : 0}>
    {setScope && <PrintingView expanded={expanded} onChange={setExpanded} />}
    {printings ? <>
      <CollectionCardFilters cards={cards} filters={cardFilters} onChange={setCardFilters}>
        {!preview && view === "all" && <label className="flex min-h-12 items-center gap-2 text-sm">
          <input type="checkbox" checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} className="h-5 w-5" />
          Missing only
        </label>}
      </CollectionCardFilters>
      <CollectionPrintingGrid catalog={catalogReady ? cards : undefined} members={printings} filter={preview ? "all" : view === "all" && missingOnly ? "missing" : view} busy={busy} entries={entries}
        savedEntries={savedEntries} onUpdate={onUpdate} onManage={card => setEditing(card.uuid)} />
    </> : <CollectionPurchase catalog={cards} quantities={quantities} cards={matchingCards} preview={preview} key={quickBuy ? shoppingDraftKey(quickBuyOwner) : "collection"} quickBuyOwner={quickBuyOwner} ownershipReady={ownershipReady}>{shopping => <>
    <CollectionCardFilters  cards={pool} filters={cardFilters} onChange={value => { setCardFilters(value); }}>
      <select aria-label="Sort cards" value={sort} onChange={event => startSortTransition(() => setSort(event.target.value))} className="min-h-12 min-w-0 flex-1 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-sm"><option value="name">A–Z</option><option value="name-desc">Z–A</option>{!preview && !quickBuy && <option value="owned">Most owned</option>}<RaritySortOptions /></select>


      {!preview && !quickBuy && view === "all" && <label className="flex min-h-12 items-center gap-2 text-sm">
        <input type="checkbox" checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} className="h-5 w-5" />
        Missing only
      </label>}
      {shopping.controls}
      {!preview && !quickBuy && shopping.active && onUpdate && cards.some(card => shopping.choices[card.uuid] && supportsPlayset(card)) && <Button disabled={busy || !cards.some(card => shopping.choices[card.uuid] && completePlaysetLine(card, entries))} onClick={() => {
        const lines = cards.filter(card => shopping.choices[card.uuid]).flatMap(card => { const line = completePlaysetLine(card, entries); return line ? [line] : []; });
        if (lines.length) void onUpdate(lines, "Complete selected playsets");
      }}>Complete selected playsets ({cards.filter(card => shopping.choices[card.uuid] && supportsPlayset(card)).length})</Button>}
    </CollectionCardFilters>
    {!preview && !quickBuy && Boolean(cardFilters.myTags?.size || cardFilters.tagStatus?.size || cardFilters.sets.size > 0 || cardFilters.subtypes.size > 0 || cardFilters.name || cardFilters.printingSets?.size || cardFilters.rarities?.size) && <div className="my-2 text-sm text-ctp-subtext1"><p>{ownedMatches} / {filteredPool.length} owned · {filteredPool.length - ownedMatches} missing · {playsets.complete} playsets</p><progress aria-label="Matching card completion" value={ownedMatches} max={filteredPool.length || 1} className="w-full accent-ctp-blue"/><span className="text-xs">Any physical printing counts</span></div>}
      {!preview && !quickBuy && !savedEntries.some(entry => entry.ownedQuantity > 0) && <p className="my-2 text-sm text-ctp-subtext1">Start with a card below. Add copies, then save your quantities together.</p>}
      {!matchingCards.length && <div className="my-6 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4"><p role="status" className="font-semibold">{view === "owned" ? "No owned cards match." : "No cards match these filters."}</p><p className="mt-1 text-sm text-ctp-subtext1">Search again or switch to All cards to add to your collection.</p><Button className="mt-3" onClick={() => { setCardFilters(emptyFilterState()); setView("all"); setMissingOnly(false); }}>Clear filters</Button></div>}
      {sortPending && <p role="status" className="text-sm text-ctp-subtext1">Recalculating…</p>}
      <BulkTags cards={matchingCards} disabled={quickBuy || shopping.active}>
      <GroupedCardResults resultKey={JSON.stringify([view, sort, matchingCards.map(card => card.uuid)])} items={matchingCards} cardFor={card => card}>{visible => <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-6 sm:grid-cols-3 lg:grid-cols-4">{visible.map(card => {
        const quantity = quantities.get(card.uuid) ?? 0;
        const complete = quantity >= playsetTarget(card);
        return <CardResult key={card.uuid} card={art(card)} name={card.name} selected={shopping.active && !!shopping.choices[card.uuid]} onSelect={shopping.active ? () => shopping.choose(card.uuid, card.name, shopping.choices[card.uuid] ? 0 : 1) : undefined} onManage={!preview && !quickBuy ? () => setEditing(card.uuid) : undefined}>
          <TagAction card={card}/>
          {quickBuy && <Link to={`/cards/${card.slug}`} target="_blank" rel="noreferrer" className="flex min-h-12 items-center text-sm text-ctp-blue">Card details ↗</Link>}
          {!preview && !quickBuy && <p key={quantity} className="quantity-arrive mt-1 rounded text-xs text-ctp-subtext1">{quantity} / {playsetTarget(card)} owned{complete && supportsPlayset(card) ? " · ✓ Playset" : ""}</p>}
          {!preview && !quickBuy && entries.some(entry => entry.cardUuid === card.uuid && (entry.editionUuid || (entry.finish && entry.finish !== "unspecified")) && entry.ownedQuantity > 0) && <p className="mt-1 text-xs text-ctp-subtext1">{entries.filter(entry => entry.cardUuid === card.uuid && (entry.editionUuid || (entry.finish && entry.finish !== "unspecified")) && entry.ownedQuantity > 0).length} identified pools · {entries.filter(entry => entry.cardUuid === card.uuid && entry.finish === "foil").reduce((sum, entry) => sum + entry.ownedQuantity, 0)} foil</p>}
          {!preview && !quickBuy && renderStatus?.(card.uuid)}
          {!preview && !quickBuy && !shopping.active && onUpdate && <CollectionQuantityControls card={card} entries={entries} busy={busy} onUpdate={onUpdate} onManage={() => setEditing(card.uuid)} />}
          {!preview && !quickBuy && !shopping.active && onUpdate && <Button className="mt-2 w-full" disabled={busy}
            onClick={() => setTradeCard(card)}>Add to trade binder</Button>}
        </CardResult>;
      })}</div>}</GroupedCardResults>
      </BulkTags>
    </>}</CollectionPurchase>}
    </div>
    {tradeCard && <CollectionBinderReview kind="available" cards={[tradeCard]}
      choices={{ [tradeCard.uuid]: { name: tradeCard.name, quantity: 1 } }} onDismiss={() => setTradeCard(undefined)} />}
    {editing && cards.find(card => card.uuid === editing) && <CollectionCardSheet card={cards.find(card => card.uuid === editing)!} entries={entries} busy={busy} onUpdate={onUpdate} renderTracking={renderTracking} onReviewDraft={onReviewDraft ? () => { setEditing(null); onReviewDraft(); } : undefined} onDismiss={() => setEditing(null)}/>}
  </section></PersonalContext.Provider>;
}
