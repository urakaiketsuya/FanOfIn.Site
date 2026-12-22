import { useEffect, useState, type DragEvent } from "react";
import type { Card } from "@gatcg/shared";
import { canPlaceInSongDeck, EDITOR_SECTIONS, selectedMovePrintings, type DeckEdit, type EditableDeck } from "../../lib/deckEditing";
import { deckDestinationEligibility } from "../../lib/deckSectionEligibility";

type Section = typeof EDITOR_SECTIONS[number];

function sectionAt(element: Element) {
  const key = element.closest<HTMLElement>("[data-deck-section]")?.dataset.deckSection;
  return EDITOR_SECTIONS.find(section => section.key === key);
}

/** Only drags started on this workbench can change its draft. */
export function useSectionDrag(deck: EditableDeck, catalog: Map<string, Card>, disabled: boolean, apply: (edit: DeckEdit) => boolean) {
  const [drag, setDrag] = useState<{ source: Section; name: string; art: HTMLElement } | null>(null);
  const [over, setOver] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!over) return;
    over.classList.add("deck-drop-active");
    return () => over.classList.remove("deck-drop-active");
  }, [over]);
  useEffect(() => {
    if (!drag) return;
    drag.art.classList.add("deck-dragging");
    window.addEventListener("dragend", reset);
    window.addEventListener("drop", reset);
    return () => {
      drag.art.classList.remove("deck-dragging");
      window.removeEventListener("dragend", reset);
      window.removeEventListener("drop", reset);
    };
  }, [drag]);

  const line = drag && deck[drag.source.key]?.find(item => item.card === drag.name);
  const destinations = drag && line && !disabled ? EDITOR_SECTIONS.filter(({ key }) =>
    key !== drag.source.key && deckDestinationEligibility(catalog.get(drag.name), key).allowed &&
    (key !== "song" || canPlaceInSongDeck(deck, catalog, drag.name))) : [];

  function reset() {
    setDrag(null);
    setOver(null);
  }

  function onDragStart(event: DragEvent<HTMLDivElement>) {
    const element = event.target as Element;
    const art = element.closest<HTMLElement>("[data-drag-card]");
    const name = art?.dataset.dragCard;
    const source = sectionAt(element);
    if (!source || !art || !name) return;
    if (disabled) { event.preventDefault(); return; }
    event.dataTransfer.clearData();
    event.dataTransfer.setData("application/x-deck-card", name);
    event.dataTransfer.effectAllowed = "move";
    setDrag({ source, name, art });
  }

  function targetAt(event: DragEvent<HTMLDivElement>) {
    const element = (event.target as Element).closest<HTMLElement>("[data-deck-section]");
    const destination = element && destinations.find(item => item.key === element.dataset.deckSection);
    return element && destination ? { element, destination } : null;
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!drag) return;
    const target = targetAt(event);
    event.preventDefault();
    event.dataTransfer.dropEffect = target ? "move" : "none";
    setOver(target?.element ?? null);
  }

  function onDragLeave(event: DragEvent<HTMLDivElement>) {
    if (over && !over.contains(event.relatedTarget as Node | null)) setOver(null);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!drag) return;
    event.preventDefault();
    const target = targetAt(event);
    reset();
    if (!target || !line) return;
    const quantity = target.element.hasAttribute("data-single") ? 1 : line.quantity;
    apply({ type: "move", section: drag.source.key, destination: target.destination.key, name: drag.name, quantity });
  }

  const canSplit = line && line.quantity > 1 && selectedMovePrintings(line, 1) !== null;
  const targets = drag && line && !disabled && <div data-drag-targets className="fixed right-6 top-24 z-30 max-h-[calc(100dvh-7rem)] w-72 space-y-2 overflow-auto rounded-xl border border-ctp-blue bg-ctp-mantle p-3 shadow-xl">
    <p className="break-words text-sm font-semibold">Move {line.quantity} × {drag.name}</p>
    {destinations.map(({ key, title }) => <div key={key} className="flex gap-2">
      <div data-deck-section={key} className="flex min-h-12 flex-1 items-center justify-between rounded-lg border border-dashed border-ctp-blue px-3 text-sm">
        {title}<span className="text-xs">{line.quantity === 1 ? "1 copy" : `All ${line.quantity}`}</span>
      </div>
      {canSplit && <div data-deck-section={key} data-single className="flex min-h-12 items-center rounded-lg border border-dashed border-ctp-blue px-3 text-xs">1 copy</div>}
    </div>)}
    {line.quantity > 1 && !canSplit && <p className="text-xs">Use Actions to split printings.</p>}
  </div>;

  return { targets, handlers: { onDragStart, onDragOver, onDragLeave, onDrop } };
}
