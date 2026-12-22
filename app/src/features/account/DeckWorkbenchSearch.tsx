import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Card } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import { Select, TextInput } from "../../components/ui/FormControl";
import { automaticDeckSection, canPlaceInSongDeck, EDITOR_SECTIONS, type DeckEditSection, type EditableDeck } from "../../lib/deckEditing";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";
import { cardQueryError, searchCardPool } from "../cards/filters";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import { isPreviewCard } from "../../lib/previewCards";

type Destination = DeckEditSection | "automatic";

export default function DeckWorkbenchSearch({ catalog, deck, onAdd }: {
  catalog: ReadonlyMap<string, Card>;
  deck: EditableDeck;
  onAdd: (name: string, section: DeckEditSection) => boolean;
}) {
  const id = useId();
  const catalogStatus = useSyncProgress();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState({ above: false, height: 384 });
  const [query, setQuery] = useState("");
  const [destination, setDestination] = useState<Destination>("automatic");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [notice, setNotice] = useState("");
  const cards = useMemo(() => [...new Map([...catalog.values()].map(card => [card.name, card])).values()], [catalog]);
  const catalogReady = cards.some(card => !isPreviewCard(card));
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const rank = (card: Card) => card.name.toLowerCase() === term ? 0 : card.name.toLowerCase().startsWith(term) ? 1 : 2;
    return searchCardPool(cards, catalog, query).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [cards, catalog, query]);
  const results = matches.flatMap(card => {
    const section = destination === "automatic" ? automaticDeckSection(card) : destination;
    if (!deckDestinationEligibility(card, section).allowed || (section === "song" && !canPlaceInSongDeck(deck, catalog, card.name))) return [];
    return [{ card, section, label: EDITOR_SECTIONS.find(item => item.key === section)?.title ?? section }];
  }).slice(0, 8);
  const queryError = cardQueryError(query);
  const expanded = open && !!query.trim() && !queryError;
  const selected = Math.min(active, results.length - 1);
  const optionId = (index: number) => `${id}-option-${index}`;

  useLayoutEffect(() => {
    if (!expanded) return;
    function placePopup() {
      const rect = input.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 120;
      const showAbove = below < 240 && above > below;
      setPlacement({ above: showAbove, height: Math.max(64, Math.min(384, showAbove ? above : below)) });
    }
    placePopup();
    window.addEventListener("resize", placePopup);
    window.addEventListener("scroll", placePopup, { passive: true });
    return () => {
      window.removeEventListener("resize", placePopup);
      window.removeEventListener("scroll", placePopup);
    };
  }, [expanded]);

  useLayoutEffect(() => {
    const option = document.getElementById(selected >= 0 ? `${id}-option-${selected}` : "");
    const list = popup.current;
    if (!expanded || !option || !list) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }, [expanded, id, selected]);

  function add(result: (typeof results)[number]) {
    if (!onAdd(result.card.name, result.section)) {
      setNotice(`Could not add ${result.card.name}.`);
      return;
    }
    setQuery("");
    setActive(0);
    setNotice(`Added ${result.card.name} to ${result.label}.`);
    input.current?.focus({ preventScroll: true });
  }

  return <div className="space-y-2">
    <label htmlFor={id} className="block text-sm font-semibold">Add cards <kbd aria-hidden="true" className="float-right rounded border border-ctp-surface1 px-2 text-xs">/</kbd></label>
    <div className="relative">
      <TextInput aria-keyshortcuts="/" ref={input} id={id} value={query} autoComplete="off" placeholder="Search cards"
        className="w-full" aria-invalid={!!queryError} aria-describedby={queryError ? `${id}-error` : undefined} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? `${id}-results` : undefined}
        aria-activedescendant={expanded && selected >= 0 ? optionId(selected) : undefined}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); setNotice(""); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && expanded) { event.preventDefault(); setOpen(false); }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            if (!results.length) return;
            const next = expanded ? (selected + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length : 0;
            setActive(next);
          }
          if (event.key === "Enter" && expanded && results[selected]) { event.preventDefault(); add(results[selected]); }
        }} />
      {queryError && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-ctp-red">{queryError}</p>}
      {expanded && <div ref={popup} style={{ maxHeight: placement.height }}
        className={`absolute inset-x-0 z-30 overflow-y-auto rounded-lg border border-ctp-surface1 bg-ctp-base shadow-xl ${placement.above ? "bottom-full mb-1" : "top-full mt-1"}`}>
        <div id={`${id}-results`} role="listbox" aria-label="Matching cards">
          {results.map((result, index) => <div key={result.card.name} id={optionId(index)} role="option" aria-selected={index === selected}
            onMouseDown={event => event.preventDefault()} onClick={() => add(result)}
            className={`flex min-h-control cursor-pointer items-center gap-3 p-2 ${index === selected ? "bg-ctp-surface1" : "hover:bg-ctp-surface0"}`}>
            <div className="w-9 shrink-0"><CardArtTile card={result.card} name={result.card.name} /></div>
            <div className="min-w-0 break-words text-sm">{result.card.name}<span className="block text-xs text-ctp-subtext1">{result.label}</span></div>
          </div>)}
        </div>
        {!results.length && <p role="status" className="p-3 text-sm text-ctp-subtext1">{matches.length ? "No matches can go in this section." : !catalogReady && catalogStatus.phase === "error" ? "Card catalog unavailable." : !catalogReady && catalogStatus.phase !== "done" ? "Loading card catalog…" : "No matching cards."}</p>}
      </div>}
    </div>
    <label className="flex items-center justify-between gap-2 text-sm text-ctp-subtext1">Add to
      <Select value={destination} onChange={event => { setDestination(event.target.value as Destination); setActive(0); }}>
        <option value="automatic">Automatic</option>
        {EDITOR_SECTIONS.map(section => <option key={section.key} value={section.key}>{section.title}</option>)}
      </Select>
    </label>
    <p role="status" className="min-h-8 text-xs text-ctp-subtext1">{notice}</p>
  </div>;
}
