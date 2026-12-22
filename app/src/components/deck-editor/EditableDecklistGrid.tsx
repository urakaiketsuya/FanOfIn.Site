import { editorGroups, type EditorLayout, groupDeckLocationByElement } from "../../lib/decklistArrangement";
import { useBrowseState } from "../../lib/useBrowseState";
import { Select } from "../ui/FormControl";
import Button from "../ui/Button";
import DeckReorderSheet from "./DeckReorderSheet";
import { canPlaceInSongDeck, songDeckAvailable } from "../../lib/deckEditing";
import MenuDetails from "../ui/MenuDetails";
import AddDeckCard from "./AddDeckCard";
import { locationCardKey, type DeckCollectionLine, type CardPrintingAllocation } from "@gatcg/shared";
import DeckLegalityWarning from "./DeckLegalityWarning";
import type { DeckFormat } from "@gatcg/shared";
import DeckEditorCard from "./DeckEditorCard";
import DisclosureChevron from "../DisclosureChevron";
import type { Card, OmnidexDecklist, OmnidexDecklistCardLine } from "@gatcg/shared";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";

export type DeckSectionKey = keyof OmnidexDecklist;
export type DeckCardDestination = DeckSectionKey | "maybeboard";

const EDIT_SECTIONS: { key: DeckSectionKey; title: string }[] = [
  { key: "main", title: "Main" },
  { key: "material", title: "Material" },
  { key: "sideboard", title: "Sideboard" },
  { key: "song", title: "Song" },
];

const MOVE_DESTINATIONS: { key: DeckCardDestination; title: string }[] = [
  { key: "main", title: "Main Deck" },
  { key: "material", title: "Material Deck" },
  { key: "sideboard", title: "Sideboard" },
  { key: "song", title: "Song" },
  { key: "maybeboard", title: "Maybeboard" },
];

function moveDestinations(cards: (Card | undefined)[]) {
  return MOVE_DESTINATIONS.map((destination) => {
    const blocked = cards.map((card) => deckDestinationEligibility(card, destination.key)).filter((result) => !result.allowed);
    const reason = blocked[0]?.reason;
    const suffix = reason ? cards.length > 1 ? ` – unavailable for ${blocked.length} selected` : ` – ${reason}` : "";
    return { ...destination, suffix, disabled: blocked.length > 0 };
  });
}

function SelectionMenu({ label, children, align = "right" }: { label: ReactNode; children: ReactNode; align?: "left" | "right" }) {
  return <MenuDetails className="relative">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-1 rounded-lg bg-ctp-mantle px-2 hover:bg-ctp-surface0 [&::-webkit-details-marker]:hidden">
      {label}<DisclosureChevron />
    </summary>
    <div className={`absolute ${align === "left" ? "left-0" : "right-0"} top-full z-30 mt-1 grid max-h-[55dvh] w-60 gap-1 overflow-y-auto rounded-xl border border-ctp-surface1 bg-ctp-base p-2 shadow-xl`}>
      {children}
    </div>
  </MenuDetails>;
}

export function MaybeboardCardTile({ preview, canMoveToSong = false, format, line, card, onPrintings, onChangeQuantity, onMove, onRemove }: { preview?: boolean; canMoveToSong?: boolean; format: DeckFormat; line: OmnidexDecklistCardLine; card: Card | undefined; onPrintings: (value: CardPrintingAllocation[]) => void; onChangeQuantity: (quantity: number, printings?: CardPrintingAllocation[]) => void; onMove: (destination: DeckCardDestination, quantity: number, printings?: CardPrintingAllocation[]) => void; onRemove: () => void }) {
  return <DeckEditorCard preview={preview} canMoveToSong={canMoveToSong} format={format} line={line} card={card} section="maybeboard" onPrintings={onPrintings} onChangeQuantity={onChangeQuantity} onMove={(destination, quantity, printings) => { onMove(destination, quantity, printings); }} onRemove={onRemove} />;
}

type SelectedCard = { section: DeckSectionKey; name: string };

export function EditableDecklistGrid({ onStageCut, layout, sectionNav, ownership, warnings, highlight, format, decklist, cardsByName, onPrintings, onChangeQuantity, onAdjustSelected, onSetSelected, onMoveSelected, onRemoveSelected, onMove, onRemove, onAdd, onReorder, preview, showLegalityWarning = true, fixedOrder = false }: { onStageCut?: (section: DeckSectionKey, name: string) => void; layout?: EditorLayout; sectionNav?: ReactNode; ownership?: Map<string, DeckCollectionLine>; warnings?: Map<string, string[]>; highlight?: { section: DeckSectionKey; names: Set<string> }; preview?: boolean; fixedOrder?: boolean; showLegalityWarning?: boolean; onReorder: (section: DeckSectionKey, order: number[]) => void; onAdd?: (section: DeckSectionKey) => void; format: DeckFormat; decklist: OmnidexDecklist; cardsByName: Map<string, Card>; onPrintings: (section: DeckSectionKey, name: string, printings: CardPrintingAllocation[]) => void; onChangeQuantity: (section: DeckSectionKey, name: string, quantity: number, printings?: CardPrintingAllocation[]) => void; onAdjustSelected: (cards: SelectedCard[], delta: number) => void; onSetSelected: (cards: SelectedCard[], quantity: number) => void; onMoveSelected: (cards: SelectedCard[], destination: DeckCardDestination) => void; onRemoveSelected: (cards: SelectedCard[]) => void; onMove: (from: DeckSectionKey, to: DeckCardDestination, name: string, quantity: number, printings?: CardPrintingAllocation[]) => void; onRemove: (section: DeckSectionKey, name: string) => void }) {
  const [reorderSection, setReorderSection] = useState<DeckSectionKey | null>(null);
  const [cardOrder, setCardOrder] = useBrowseState<"element" | "saved">("deck-editor-card-order", "element");
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const toolbarRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  const songAvailable = songDeckAvailable(decklist, cardsByName);
  const sections = EDIT_SECTIONS.map((section) => ({ ...section, lines: decklist[section.key] ?? [] })).filter((section) => (onAdd && (section.key !== "song" || songAvailable)) || section.lines.length > 0);
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const GroupContainer = layout?.view === "stacks" ? "div" : Fragment;
  const displaySections = sections.map(section => {
    const groups = layout ? editorGroups(section.lines, cardsByName, layout)
      : !fixedOrder && cardOrder === "element" ? groupDeckLocationByElement(section.lines, cardsByName)
      : [{ title: "", lines: section.lines }];
    return { ...section, groups: groups.map(group => {
      const id = JSON.stringify([section.key, layout?.group, group.title]);
      return { ...group, id, hidden: !!layout && collapsed.has(id) };
    }) };
  });
  const keyFor = (section: DeckSectionKey, name: string) => `${section}\u0000${name}`;
  const selectedCards = sections.flatMap((section) => section.lines.filter((line) => selected.has(keyFor(section.key, line.card))).map((line) => ({ section: section.key, name: line.card })));
  function selectCard(key: string, range: boolean, additive: boolean) {
    const keys = displaySections.flatMap(section => section.groups.flatMap(group => group.hidden ? [] : group.lines.map(line => keyFor(section.key, line.card))));
    const start = anchor.current ? keys.indexOf(anchor.current) : -1;
    if (range && start >= 0) {
      const end = keys.indexOf(key);
      const span = keys.slice(Math.min(start, end), Math.max(start, end) + 1);
      setSelected(current => new Set(additive ? [...current, ...span] : span));
      return;
    }
    anchor.current = key;
    setSelected(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  useEffect(() => {
    const availableKeys = new Set(EDIT_SECTIONS.flatMap((section) => (decklist[section.key] ?? []).map((line) => keyFor(section.key, line.card))));
    if (anchor.current && !availableKeys.has(anchor.current)) anchor.current = null;
    setSelected((current) => new Set([...current].filter((key) => availableKeys.has(key))));
  }, [decklist]);
  if (!sectionNav && sections.length === 0) return <p className="text-sm text-ctp-subtext1">No cards yet. {fixedOrder ? "Use Add cards to start." : "Search above to begin building."}</p>;
  function clearSelection() {
    toolbarRef.current?.querySelector("summary")?.focus({ preventScroll: true });
    anchor.current = null;
    setSelected(new Set());
  }

  function removeSelection() {
    if (window.confirm(`Remove ${selectedCards.length} selected card${selectedCards.length === 1 ? "" : "s"}?`)) {
      onRemoveSelected(selectedCards);
      clearSelection();
    }
  }

  const canAdjust = selectedCards.every(card => card.section !== "material");
  const selectionTools = (
    <div className="grid grid-cols-2 gap-2">
      <Button size="sm" onClick={() => setSelected(new Set(sections.flatMap(section => section.lines.map(line => keyFor(section.key, line.card)))))}>Select all</Button>
      <Button size="sm" onClick={() => setSelected(new Set(sections.flatMap(section => section.lines
        .filter(line => section.key !== "material" && line.quantity < Math.max(1, Math.min(cardsByName.get(line.card)?.legality?.[format]?.limit ?? 4, 4)))
        .map(line => keyFor(section.key, line.card)))))}>Below limit</Button>
    </div>
  );
  const destinations = moveDestinations(selectedCards.map(({ name }) => cardsByName.get(name)));
  const toolbar = preview ? <div ref={toolbarRef} className="workbench-selection sticky z-20 flex items-center gap-2 bg-ctp-base text-xs font-semibold">
    {!selectedCards.length && sectionNav}
    <SelectionMenu align={selectedCards.length ? "left" : "right"} label={selectedCards.length
      ? <span role="status">{selectedCards.length} card{selectedCards.length === 1 ? "" : "s"} selected</span>
      : "Select"}>
      {selectionTools}
      <p className="p-1 font-normal text-ctp-subtext1">Shift-click to select a range.</p>
    </SelectionMenu>
    {selectedCards.length > 0 && <>
      {canAdjust && <>
      <div className="ml-auto flex gap-0.5">
        <Button size="sm" aria-label="−1 each" className="rounded-r-sm" onClick={() => onAdjustSelected(selectedCards, -1)}>−1<span className="bulk-each"> each</span></Button>
        <Button size="sm" aria-label="+1 each" className="rounded-l-sm" onClick={() => onAdjustSelected(selectedCards, 1)}>+1<span className="bulk-each"> each</span></Button>
      </div>
      <SelectionMenu label="Set copies">
        <div className="grid grid-cols-4 gap-1">
          {[1, 2, 3, 4].map(quantity => <Button key={quantity} size="sm" aria-label={`Set each to ${quantity}`} onClick={() => onSetSelected(selectedCards, quantity)}>{quantity}</Button>)}
        </div>
      </SelectionMenu>
      </>}
      <SelectionMenu label="Move">
        {destinations.map(({ key, title, disabled, suffix }) => {
          const here = selectedCards.every(card => card.section === key);
          const unavailable = key === "song" && selectedCards.some(({ name }) => !canPlaceInSongDeck(decklist, cardsByName, name));
          return <Button key={key} variant="ghost" size="sm" className="text-left" disabled={here || disabled || unavailable}
            onClick={() => {
              toolbarRef.current?.querySelector("summary")?.focus({ preventScroll: true });
              onMoveSelected(selectedCards, key);
            }}>{title}{here ? " · Current section" : suffix || (unavailable ? " · Unavailable" : "")}</Button>;
        })}
      </SelectionMenu>
      <Button size="sm" variant="danger" aria-label="Remove selected" onClick={removeSelection}>Remove</Button>
      <Button size="sm" variant="ghost" aria-label="Clear selection" onClick={clearSelection}>Clear</Button>
    </>}
  </div> : <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-ctp-blue/40 bg-ctp-base/95 p-2.5 shadow-lg backdrop-blur">
      <span role="status" className="mr-auto min-w-0 text-xs text-ctp-subtext1">{selectedCards.length ? `${selectedCards.length} card${selectedCards.length === 1 ? "" : "s"} selected` : "Select cards for bulk actions"}</span>
      {selectedCards.length > 0 && <button type="button" onClick={clearSelection} className="min-h-12 rounded-lg px-2.5 text-xs text-ctp-subtext1">Clear</button>}
      {canAdjust && <button type="button" disabled={selectedCards.length === 0} onClick={() => onAdjustSelected(selectedCards, -1)} className="min-h-12 rounded-lg border border-ctp-surface1 px-3 text-sm font-medium text-ctp-text disabled:opacity-40">−1 each</button>}
      {canAdjust && <button type="button" disabled={selectedCards.length === 0} onClick={() => onAdjustSelected(selectedCards, 1)} className="min-h-12 rounded-lg bg-ctp-blue px-3 text-sm font-medium text-ctp-base disabled:opacity-40">+1 each</button>}
      <MenuDetails className="relative">
        <summary className="flex min-h-12 cursor-pointer list-none items-center rounded-lg border border-ctp-surface1 px-3 text-sm text-ctp-subtext1 [&::-webkit-details-marker]:hidden">More <DisclosureChevron className="ml-1" /></summary>
        <div className="absolute right-0 top-full z-30 mt-2 max-h-[55dvh] overflow-y-auto w-60 rounded-xl border border-ctp-surface1 bg-ctp-base p-3 shadow-xl">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-ctp-subtext0">Selection</p>
          <div className="mt-2">{selectionTools}</div>
          {canAdjust && <><p className="mt-3 text-[10px] font-semibold uppercase tracking-wide text-ctp-subtext0">Set copies</p>
          <div className="mt-2 grid grid-cols-4 gap-2">{[1, 2, 3, 4].map((quantity) => <button key={quantity} type="button" disabled={selectedCards.length === 0} onClick={() => onSetSelected(selectedCards, quantity)} className="min-h-12 rounded-lg border border-ctp-surface1 text-sm disabled:opacity-40">{quantity}</button>)}</div></>}
          <label className="mt-3 block text-[10px] font-semibold uppercase tracking-wide text-ctp-subtext0">Move selected<select disabled={selectedCards.length === 0} defaultValue="" onChange={(event) => { if (event.target.value) { onMoveSelected(selectedCards, event.target.value as DeckCardDestination); event.target.value = ""; } }} className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2 text-xs font-normal normal-case text-ctp-text disabled:opacity-40"><option value="">Choose section…</option>{destinations.map(({ key, title, disabled, suffix }) => <option key={key} value={key} disabled={disabled}>{title}{suffix}</option>)}</select></label>
          <button type="button" disabled={selectedCards.length === 0} onClick={removeSelection} className="mt-3 min-h-12 w-full rounded-lg border border-ctp-red/50 text-xs text-ctp-red disabled:opacity-40">Remove selected</button>
        </div>
      </MenuDetails>
    </div>;
  return <div className="space-y-5">{showLegalityWarning && <DeckLegalityWarning deck={decklist} catalog={cardsByName} format={format} />}
    {!fixedOrder && <label className="flex flex-wrap items-center gap-2 text-sm text-ctp-subtext1">Card order
      <Select aria-label="Card order" value={cardOrder} onChange={event => setCardOrder(event.target.value === "saved" ? "saved" : "element")}>
        <option value="element">By element, then A–Z</option>
        <option value="saved">Saved deck order</option>
      </Select>
    </label>}
    {preview ? toolbar : <details className="group" onToggle={(event) => setBulkMode(event.currentTarget.open)}><summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 text-sm text-ctp-subtext1">Bulk edits<DisclosureChevron className="group-open:rotate-180" /></summary>{toolbar}</details>}
    {!sections.length && <p className="p-4 text-sm text-ctp-subtext1">Find a card in the sidebar to start your deck.</p>}
    {displaySections.map((section) => <details key={section.key} data-deck-section={section.key} open className="group rounded-xl border border-ctp-surface1 bg-ctp-base p-3 sm:p-4">
    <summary className="flex min-h-12 cursor-pointer scroll-mt-24 list-none items-center justify-between gap-3 rounded-lg bg-ctp-surface0 px-3 text-base font-bold text-ctp-text focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/40 [&::-webkit-details-marker]:hidden"><span>{section.title}{!sectionNav || section.key === "material" || section.key === "main" ? " Deck" : ""}</span><span className="flex items-center gap-2"><span className="rounded-full bg-ctp-base px-2 py-0.5 text-xs font-normal text-ctp-subtext1">{section.lines.reduce((total, line) => total + line.quantity, 0)} {sectionNav && section.lines.length === 1 && section.lines[0].quantity === 1 ? "card" : "cards"}</span><DisclosureChevron className="text-ctp-subtext0 group-open:rotate-180" /></span></summary>
    {(fixedOrder || section.lines.length > 1) && <div className="deck-section-reorder mt-2 flex justify-end">
      <Button size="sm" variant="ghost" disabled={section.lines.length < 2} onClick={() => setReorderSection(section.key)} aria-label={`Reorder ${section.title} Deck`}>Reorder</Button>
    </div>}
    {reorderSection === section.key && <DeckReorderSheet title={section.title} lines={section.lines} catalog={cardsByName}
      onDismiss={() => setReorderSection(null)}
      onApply={order => { onReorder(section.key, order); if (!fixedOrder) setCardOrder("saved"); setReorderSection(null); }} />}
    {onAdd && !section.lines.length && <div className="mt-3"><AddDeckCard section={section.title} list onAdd={() => onAdd(section.key)} /></div>}
    <GroupContainer {...(layout?.view === "stacks" ? { className: "workbench-stacks" } : {})}>{section.groups.filter(group => group.lines.length > 0).map((group, groupIndex) => <div key={group.id} className="mt-3">
      {group.title && (layout ? <h3 className="mb-2">
        <button type="button" aria-expanded={!group.hidden} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-ctp-surface0 pointer-coarse:min-h-12"
          onClick={() => setCollapsed(previous => {
            const next = new Set(previous);
            if (!next.delete(group.id)) next.add(group.id);
            return next;
          })}>
          <DisclosureChevron className={group.hidden ? "" : "rotate-180"} />
          {group.title}
          <span className="text-xs font-normal text-ctp-subtext1">{group.lines.reduce((sum, line) => sum + line.quantity, 0)} total · {group.lines.length} unique</span>
        </button>
      </h3> : <h3 className="mb-2 text-sm font-semibold text-ctp-subtext1">{group.title}</h3>)}
      {!group.hidden && <div data-card-view={layout?.view} className="deck-editor-tiles grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">{onAdd && groupIndex === 0 && <AddDeckCard section={section.title} onAdd={() => onAdd(section.key)} />}{group.lines.map((line) => { const selectionKey = keyFor(section.key, line.card); return <DeckEditorCard onStageCut={onStageCut && (() => onStageCut(section.key, line.card))} view={layout?.view} warnings={section.key === "song" ? undefined : warnings?.get(line.card)} highlighted={highlight?.section === section.key && highlight.names.has(line.card)} preview={preview} canMoveToSong={canPlaceInSongDeck(decklist, cardsByName, line.card)} format={format} key={line.card} line={line} card={cardsByName.get(line.card)} section={section.key} selected={selected.has(selectionKey)} ownership={ownership?.get(locationCardKey(line.card))} onSelect={preview || bulkMode ? (range = false, additive = false) => selectCard(selectionKey, range, additive) : undefined} onPrintings={printings => onPrintings(section.key, line.card, printings)} onChangeQuantity={(quantity, printings) => onChangeQuantity(section.key, line.card, quantity, printings)} onMove={(destination, quantity, printings) => { onMove(section.key, destination, line.card, quantity, printings); }} onRemove={() => onRemove(section.key, line.card)} />; })}</div>}
    </div>)}</GroupContainer>{onAdd && section.lines.length > 6 && <div className="mt-3"><AddDeckCard section={section.title} list onAdd={() => onAdd(section.key)} /></div>}
  </details>)}</div>;
}

export { EDIT_SECTIONS };
