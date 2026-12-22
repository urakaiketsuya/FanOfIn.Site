import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { locationCardKey, type Card } from "@gatcg/shared";
import { useBrowseState } from "../../lib/useBrowseState";
import { CardResultContent } from "../../components/CardResult";
import Button from "../../components/ui/Button";
import { TextInput } from "../../components/ui/FormControl";
import { automaticDeckSection, canPlaceInSongDeck, songDeckAvailable, EDITOR_SECTIONS, type DeckEditSection, type EditableDeck } from "../../lib/deckEditing";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";
import { cardQueryError, searchCardPool } from "../cards/filters";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { isPreviewCard } from "../../lib/previewCards";

type Destination = DeckEditSection | "automatic";

export default function DeckWorkbenchSearch({ catalog, deck, inventory, onAdd }: {
  catalog: ReadonlyMap<string, Card>;
  deck: EditableDeck;
  inventory?: ReadonlyMap<string, { ownedQuantity: number }>;
  onAdd: (name: string, section: DeckEditSection) => boolean;
}) {
  const id = useId();
  const catalogStatus = useSyncProgress();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(24);
  const [query, setQuery] = useBrowseState("workbench-search", "");
  const [destination, setDestination] = useBrowseState<Destination>("workbench-destination", "automatic");
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState("");
  const destinations = EDITOR_SECTIONS.filter(({ key }) =>
    key !== "song" || destination === "song" || deck.song?.length || songDeckAvailable(deck, catalog));
  const cards = useMemo(() => [...new Map([...catalog.values()].map(card => [card.name, card])).values()], [catalog]);
  const catalogReady = cards.some(card => !isPreviewCard(card));
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const rank = (card: Card) => card.name.toLowerCase() === term ? 0 : card.name.toLowerCase().startsWith(term) ? 1 : 2;
    return searchCardPool(cards, catalog, query).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [cards, catalog, query]);
  const eligible = matches.flatMap(card => {
    const section = destination === "automatic" ? automaticDeckSection(card) : destination;
    if (!deckDestinationEligibility(card, section).allowed || (section === "song" && !canPlaceInSongDeck(deck, catalog, card.name))) return [];
    const quantity = deck[section]?.find(line => line.card === card.name)?.quantity ?? 0;
    return [{ card, section, quantity, label: EDITOR_SECTIONS.find(item => item.key === section)?.title ?? section }];
  });
  const results = eligible.slice(0, limit);
  const queryError = cardQueryError(query);
  const searching = open && !!query.trim();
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
  }, [expanded, id, selected, query, destination]);

  function add(result: (typeof results)[number]) {
    if (!onAdd(result.card.name, result.section)) {
      setNotice(`Could not add ${result.card.name}.`);
      return;
    }
    setActive(results.indexOf(result));
    setNotice(`Added 1 × ${result.card.name} to ${result.label}.`);
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }

  function changeQuery(value: string) {
    setQuery(value);
    setLimit(24);
    setActive(0);
    setOpen(true);
    setNotice("");
    if (!value.trim()) setDestination("automatic");
    if (popup.current) popup.current.scrollTop = 0;
  }

  return <div className="workbench-library" data-searching={searching || undefined}>
    <div className="relative shrink-0">
      <svg aria-hidden="true" className="pointer-events-none absolute left-4 top-3.5 size-5 text-ctp-subtext1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
      <TextInput aria-label="Add cards" aria-keyshortcuts="/" ref={input} id={id} value={query} autoComplete="off" type="text" placeholder="Find a card…"
        className="w-full rounded-full! border-transparent! bg-ctp-surface0! px-12!" aria-invalid={searching && !!queryError} aria-describedby={searching && queryError ? `${id}-error` : undefined} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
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
    {searching && <div className="state-arrive mt-2 shrink-0">
      <div className="flex items-center justify-between pl-2 text-xs font-semibold text-ctp-subtext1">
        Add to
        <Button size="sm" variant="ghost" onClick={() => { input.current?.focus(); setOpen(false); }}>Deck overview</Button>
      </div>
      <div role="group" aria-label="Add to" className="workbench-destinations">
        {[{ key: "automatic" as const, title: "Auto" }, ...destinations].map(({ key, title }) =>
          <Button key={key} size="sm" variant="ghost" aria-pressed={destination === key} onClick={() => {
            setDestination(key);
            setActive(0);
            setLimit(24);
            setNotice("");
            if (popup.current) popup.current.scrollTop = 0;
          }}>{title}</Button>)}
      </div>
    </div>}
    {expanded && <div ref={popup} className="workbench-results state-arrive relative overflow-y-auto"
      onScroll={event => {
        const list = event.currentTarget;
        if (limit < eligible.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 80) setLimit(limit + 24);
      }}>
        <div id={`${id}-results`} role="listbox" aria-label="Matching cards" className="grid grid-cols-2 gap-2 p-1">
          {results.map((result, index) => <div key={result.card.name} id={optionId(index)} role="option" aria-selected={index === selected}
            onMouseDown={event => event.preventDefault()} onClick={() => add(result)}
            className="relative min-w-0 cursor-pointer rounded-2xl p-2 hover:bg-ctp-surface0 aria-selected:bg-ctp-surface0">
            <CardResultContent card={result.card} name={result.card.name} />
            <span className="absolute right-3 top-3 rounded-full bg-ctp-base px-2 py-1 text-xs font-bold text-ctp-blue">+1</span>
            <span className="block text-xs text-ctp-subtext1">{result.label} ×{result.quantity}</span>
            {inventory && <span className="block text-xs text-ctp-subtext1">{inventory.get(locationCardKey(result.card.name))?.ownedQuantity ?? 0} owned</span>}
          </div>)}
        </div>
        {!results.length && <p role="status" className="p-3 text-sm text-ctp-subtext1">{matches.length ? "No matches can go in this section." : !catalogReady && catalogStatus.phase === "error" ? "Card catalog unavailable." : !catalogReady && catalogStatus.phase !== "done" ? "Loading card catalog…" : "No matching cards."}</p>}
      </div>}
    {expanded && <p role="status" className="shrink-0 px-1 pt-2 min-h-5 break-words text-xs leading-5 tabular-nums text-ctp-subtext1">{notice || (expanded && results.length ? `${eligible.length} ${eligible.length === 1 ? "match" : "matches"}` : "")}</p>}
  </div>;
}
