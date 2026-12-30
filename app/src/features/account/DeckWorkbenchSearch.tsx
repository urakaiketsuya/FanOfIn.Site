import PlaytestTray from "../../components/deck-editor/PlaytestTray";
import WorkbenchFilters from "./WorkbenchFilters";
import { emptyFilters } from "./workbenchFilterState";
import { findDeckChampionName } from "../../lib/ttsExport";
import { type ReactNode, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { locationCardKey, type Card } from "@gatcg/shared";
import { useBrowseState } from "../../lib/useBrowseState";
import { CardResultContent } from "../../components/CardResult";
import Button from "../../components/ui/Button";
import QuantityControl from "../../components/deck-editor/QuantityControl";
import { Select, TextInput } from "../../components/ui/FormControl";
import { automaticDeckSection, canPlaceInSongDeck, songDeckAvailable, EDITOR_SECTIONS, type DeckEditSection, type TrayChange, type EditableDeck } from "../../lib/deckEditing";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";
import { cardQueryError, searchCardPool } from "../cards/filters";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { isPreviewCard } from "../../lib/previewCards";

type Destination = DeckEditSection | "automatic";

export default function DeckWorkbenchSearch({ tray, onStage, onApplyTray, busy, wide, toggleWidth, catalog, deck, inventory, summary, suppressNotice, onQuantity }: {
  tray: TrayChange[];
  onStage: (change: TrayChange) => void;
  onApplyTray: (deck: EditableDeck) => void;
  busy: boolean;
  wide: boolean;
  toggleWidth: () => void;
  catalog: Map<string, Card>;
  deck: EditableDeck;
  inventory?: ReadonlyMap<string, { ownedQuantity: number }>;
  summary: ReactNode;
  suppressNotice: boolean;
  onQuantity: (name: string, section: DeckEditSection, quantity: number) => boolean;
}) {
  const id = useId();
  const catalogStatus = useSyncProgress();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(24);
  const [query, setQuery] = useBrowseState("workbench-search", "");
  const [destination, setDestination] = useBrowseState<Destination>("workbench-destination", "automatic");
  const [filters, setFilters] = useBrowseState("workbench-filters", emptyFilters);
  const [trayOpen, setTrayOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [browse, setBrowse] = useState(false);
  const filterCount = Object.values(filters).filter(Boolean).length;
  const filterSummary = [filters.pool === "deck" ? "In deck" : filters.pool === "owned" ? "Owned" : "",
    filters.champion && "Champion class", filters.classes, filters.elements, filters.types,
    filters.cost && `Cost ${filters.cost}`].filter(Boolean).join(" · ");
  const champion = catalog.get(findDeckChampionName(deck.material, catalog) ?? "");
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState("");
  useLayoutEffect(() => {
    if (suppressNotice) setNotice("");
  }, [suppressNotice]);
  const destinations = EDITOR_SECTIONS.filter(({ key }) =>
    key !== "song" || destination === "song" || deck.song?.length || songDeckAvailable(deck, catalog));
  const cards = useMemo(() => [...new Map([...catalog.values()].map(card => [card.name, card])).values()], [catalog]);
  const catalogReady = cards.some(card => !isPreviewCard(card));
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!open || (!term && !browse && !filterCount)) return [];
    const rank = (card: Card) => card.name.toLowerCase() === term ? 0 : card.name.toLowerCase().startsWith(term) ? 1 : 2;
    return searchCardPool(cards, catalog, query).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [cards, catalog, query, browse, filterCount, open]);
  const inDeck = new Set(EDITOR_SECTIONS.flatMap(({ key }) => key === "maybeboard" ? [] : deck[key]?.map(line => line.card) ?? []));
  const filtered = matches.filter(card =>
    (!filters.classes || card.classes?.includes(filters.classes)) &&
    (!filters.elements || card.elements.includes(filters.elements)) &&
    (!filters.types || card.types.includes(filters.types)) &&
    (!filters.cost || card.cost?.value === filters.cost) &&
    (!filters.champion || champion?.classes?.some(value => card.classes?.includes(value))) &&
    (filters.pool !== "owned" || (inventory?.get(locationCardKey(card.name))?.ownedQuantity ?? 0) > 0) &&
    (filters.pool !== "deck" || inDeck.has(card.name)));
  const eligible = filtered.flatMap(card => {
    const section = destination === "automatic" ? automaticDeckSection(card) : destination;
    if (!deckDestinationEligibility(card, section).allowed || (section === "song" && !canPlaceInSongDeck(deck, catalog, card.name))) return [];
    const quantity = deck[section]?.find(line => line.card === card.name)?.quantity ?? 0;
    return [{ card, section, quantity, label: EDITOR_SECTIONS.find(item => item.key === section)?.title ?? section }];
  });
  const results = eligible.slice(0, limit);
  const queryError = cardQueryError(query);
  const searching = open && (!!query.trim() || browse || filterCount > 0);
  const expanded = searching && !queryError;
  const selected = Math.min(active, results.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    const option = document.getElementById(selected >= 0 ? `${id}-option-${selected}` : "");
    const list = popup.current;
    if (!expanded || !option || !list) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [expanded, id, selected, query, destination, filters, wide]);

  function update(result: (typeof results)[number], quantity: number) {
    if (quantity === result.quantity) return true;
    if (!onQuantity(result.card.name, result.section, quantity)) {
      setNotice(`Check printings for ${result.card.name} in ${result.label}.`);
      return false;
    }
    setNotice(result.section === "material" ? (quantity ? `Added ${result.card.name} to Material.` : `Removed ${result.card.name} from Material.`) : quantity === result.quantity + 1
      ? `Added 1 × ${result.card.name} to ${result.label}.`
      : `${result.label} · ${result.card.name} × ${quantity}`);
    return true;
  }

  function add(result: (typeof results)[number]) {
    if (result.section === "material" && result.quantity) return;
    if (!update(result, result.quantity + 1)) return;
    setActive(results.indexOf(result));
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }

  function changeQuery(value: string) {
    setQuery(value);
    setLimit(24);
    setActive(0);
    setOpen(true);
    setNotice("");
    if (!value.trim() && !filterCount) { setDestination("automatic"); setBrowse(false); }
    if (popup.current) popup.current.scrollTop = 0;
  }

  return <div className="workbench-library" data-searching={searching || undefined}>
    <div className="relative mr-12 shrink-0">
      <svg aria-hidden="true" className="pointer-events-none absolute left-4 top-3.5 size-5 text-ctp-subtext1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <TextInput aria-label="Add cards" aria-keyshortcuts="/" ref={input} id={id} value={query} autoComplete="off" type="text" placeholder="Find a card…"
        className="w-full rounded-full! border-transparent! bg-ctp-surface0! px-12!" aria-invalid={searching && !!queryError} aria-describedby={searching && queryError ? `${id}-error` : undefined} role="combobox" aria-haspopup="grid" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? `${id}-results` : undefined}
        aria-activedescendant={expanded && selected >= 0 ? optionId(selected) : undefined}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={event => changeQuery(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && searching) { event.preventDefault(); setOpen(false); }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            if (!results.length) return;
            const next = expanded ? (selected + (event.key === "ArrowDown" ? 1 : -1) + eligible.length) % eligible.length : 0;
            if (next >= limit) setLimit(next + 24);
            setActive(next);
          }
          if (event.key === "Enter" && expanded && results[selected]) { event.preventDefault(); if (!event.repeat) add(results[selected]); }
        }} />
      {query ? <Button variant="ghost" aria-label="Clear search" className="absolute right-0 top-0 rounded-full! text-xl" onClick={() => { changeQuery(""); input.current?.focus(); }}>×</Button>
        : <kbd aria-hidden="true" className="pointer-events-none absolute right-4 top-3 rounded-md bg-ctp-mantle px-2 text-sm leading-6">/</kbd>}
      {searching && queryError && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-ctp-red">{queryError}</p>}
    </div>
    <div className="mt-1 flex shrink-0 flex-wrap items-center gap-1 [&>button]:px-1.5">
      <Button size="sm" variant="ghost" onClick={() => {
        if (searching) { input.current?.focus(); setOpen(false); }
        else { setBrowse(true); setOpen(true); }
      }} aria-label={searching ? "Deck overview" : "Browse cards"}>{searching ? "Overview" : "Browse"}</Button>
      <Button size="sm" variant={filterCount ? "secondary" : "ghost"} aria-haspopup="dialog"
        onClick={() => { setBrowse(true); setOpen(true); setFilterOpen(true); }}>Filters{filterCount ? ` · ${filterCount}` : ""}</Button>
      <Button size="sm" variant={tray.length ? "secondary" : "ghost"} aria-label="Playtesting tray" aria-haspopup="dialog"
        onClick={() => setTrayOpen(true)}>Tray{tray.length ? ` · ${tray.length}` : ""}</Button>
      {searching && <Button size="sm" className="ml-auto" variant="ghost" aria-pressed={wide}
        onClick={toggleWidth}>{wide ? "Narrow" : "Widen"}</Button>}
    </div>
    {trayOpen && <PlaytestTray deck={deck} catalog={catalog} tray={tray} busy={busy}
      onStage={onStage} onDismiss={() => setTrayOpen(false)}
      onApply={next => { onApplyTray(next); setTrayOpen(false); setNotice(""); }}
      onSearch={() => {
        setTrayOpen(false);
        setBrowse(true);
        setOpen(true);
        requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
      }} />}
    {filterOpen && <WorkbenchFilters cards={cards} champion={champion} collection={!!inventory} filters={filters}
      count={eligible.length} onDismiss={() => setFilterOpen(false)} onChange={next => {
        setFilters(next);
        setLimit(24);
        setActive(0);
        setNotice("");
        if (popup.current) popup.current.scrollTop = 0;
      }} />}
    {searching && <div className="mt-2 flex shrink-0 items-center justify-between gap-1 text-xs">
      <div className="flex min-w-0 items-center gap-2 whitespace-nowrap font-medium">
        <label htmlFor={`${id}-destination`}>Add to</label>
        <Select id={`${id}-destination`} value={destination} onChange={event => {
          setDestination(event.target.value as Destination);
          setActive(0);
          setLimit(24);
          setNotice("");
          if (popup.current) popup.current.scrollTop = 0;
        }}>
          <option value="automatic">Auto</option>
          {destinations.map(({ key, title }) => <option key={key} value={key}>{title}</option>)}
        </Select>
      </div>
      {filterCount > 0 && <Button size="sm" variant="ghost" onClick={() => {
        setBrowse(true);
        setFilters(emptyFilters);
        changeQuery(query);
      }}>Reset filters</Button>}
    </div>}
    {searching && filterSummary && <p className="shrink-0 truncate px-1 pt-1 text-xs text-ctp-subtext1" title={filterSummary}>{filterSummary}</p>}
    {expanded && <div ref={popup} className="workbench-results state-arrive relative overflow-y-auto"
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          input.current?.focus({ preventScroll: true });
          setOpen(false);
        }
      }}
      onScroll={event => {
        const list = event.currentTarget;
        if (limit < eligible.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 80) setLimit(limit + 24);
      }}>
        <div id={`${id}-results`} role="grid" aria-label="Matching cards" className="space-y-2 p-1">
          {Array.from({ length: Math.ceil(results.length / 2) }, (_, row) =>
            <div role="row" key={row} className="grid grid-cols-2 gap-2 pointer-coarse:grid-cols-1">
              {results.slice(row * 2, row * 2 + 2).map((result, column) => {
                const index = row * 2 + column;
                const { card, section, label, quantity } = result;
                const material = section === "material";
                const included = material && quantity > 0;
                const staged = tray.find(item => item.name === card.name && item.section === section)?.delta;
                return <div key={section + card.name} id={optionId(index)} role="gridcell" aria-selected={index === selected}
                  aria-label={material ? `${card.name}, ${included ? "in Material" : "Material"}` : `${card.name}, ${label}, ${quantity} copies`} onFocus={() => setActive(index)}
                  className="relative flex min-w-0 flex-col rounded-2xl p-1.5 hover:bg-ctp-surface0 aria-selected:bg-ctp-surface0">
                  <button type="button" tabIndex={-1} disabled={included} aria-label={included ? `${card.name} in Material` : `Add ${card.name} to ${label}`}
                    className="relative block w-full text-left" onClick={() => add(result)}>
                    <CardResultContent card={card} name={card.name} />
                    <span className="absolute right-1 top-1 rounded-full bg-ctp-base px-2 py-1 text-xs font-bold text-ctp-blue">{included ? "In Material" : material ? "Add" : "+1"}</span>
                  </button>
                  <span className="mt-auto pb-1 text-xs text-ctp-subtext1">{label}
                    {inventory && ` · ${inventory.get(locationCardKey(card.name))?.ownedQuantity ?? 0} owned`}
                  </span>
                  {!material && <div className="deck-tile-quantity">
                    <QuantityControl name={`search result ${card.name} in ${section}`} min={0} quantity={quantity}
                      onChange={next => update(result, next)} />
                  </div>}
                  {included ? <Button size="sm" variant="ghost" aria-label={`Remove ${card.name} from Material`} onClick={() => update(result, 0)}>Remove</Button> :
                  <Button disabled={material && !!staged} size="sm" variant="ghost" aria-label={`Stage addition of ${card.name} in ${label}`}
                    onClick={() => {
                      onStage({ section, name: card.name, delta: 1 });
                      setNotice(material ? `Staged ${card.name} for Material.` : `Tray updated · +1 × ${card.name} in ${label}.`);
                    }}>{material && staged ? "Staged" : "+ Tray"}{!material && staged && ` · ${staged > 0 ? "+" : ""}${staged}`}</Button>}
                </div>;
              })}
            </div>)}
        </div>
        {!results.length && <p role="status" className="p-3 text-sm text-ctp-subtext1">{filters.pool === "owned" && !inventory ? "Collection unavailable." : filters.champion && !champion?.classes?.length ? "No champion class available." : filtered.length ? "No matches can go in this section." : !catalogReady && catalogStatus.phase === "error" ? "Card catalog unavailable." : !catalogReady && catalogStatus.phase !== "done" ? "Loading card catalog…" : "No matching cards."}</p>}
      </div>}
    {expanded && <p role="status" className="shrink-0 px-1 pt-2 min-h-5 break-words text-xs leading-5 tabular-nums text-ctp-subtext1">{notice || (expanded && results.length ? `${eligible.length} ${eligible.length === 1 ? "match" : "matches"}` : "")}</p>}
    {searching && summary}
  </div>;
}
