import { useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import type { Card, OmnidexDecklistCardLine } from "@gatcg/shared";
import CardArtTile from "../CardArtTile";
import Button from "../ui/Button";
import DialogSheet from "../ui/DialogSheet";

export default function DeckReorderSheet({ title, lines, catalog, onApply, onDismiss }: {
  title: string;
  lines: OmnidexDecklistCardLine[];
  catalog: ReadonlyMap<string, Card>;
  onApply: (order: number[]) => void;
  onDismiss: () => void;
}) {
  const [order, setOrder] = useState(() => lines.map((_, index) => index));
  const [dragged, setDragged] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const dirty = order.some((index, position) => index !== position);

  function move(index: number, position: number) {
    const current = order.indexOf(index);
    if (current === position || position < 0 || position >= order.length) return;
    const next = [...order];
    next.splice(current, 1);
    next.splice(position, 0, index);
    setOrder(next);
    setAnnouncement(`${lines[index].card} moved to position ${position + 1} of ${order.length}.`);
  }

  function endDrag() {
    setDragged(null);
    setTarget(null);
  }

  function touchTarget(event: PointerEvent<HTMLSpanElement>): number | null {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-reorder-index]");
    if (!row || row.parentElement !== event.currentTarget.closest("li")?.parentElement) return null;
    return Number(row.dataset.reorderIndex);
  }

  return <DialogSheet title={`Reorder ${title} Deck`} onDismiss={onDismiss} dirty={dirty}
    footer={<Button variant="primary" disabled={!dirty} onClick={() => onApply(order)}>Apply order</Button>}>
    <p className="sr-only" role="status">{announcement}</p>
    <ol className="space-y-2">
      {order.map((index, position) => {
        const line = lines[index];
        const card = catalog.get(line.card);
        return <li key={index} data-reorder-index={index}
          className={`flex items-center gap-2 rounded-lg border bg-ctp-mantle p-2 ${target === index ? "border-ctp-blue" : "border-ctp-surface1"} ${dragged === index ? "opacity-50" : ""}`}
          onDragOver={event => {
            if (dragged === null || dragged === index) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setTarget(index);
          }}
          onDragLeave={event => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(null);
          }}
          onDrop={event => {
            if (dragged === null) return;
            event.preventDefault();
            move(dragged, position);
            endDrag();
          }}>
          <span aria-hidden="true" title="Drag to reorder" draggable
            className="flex min-h-12 min-w-12 shrink-0 touch-none cursor-grab select-none items-center justify-center rounded-lg bg-ctp-surface0"
            onPointerDown={event => {
              if (!event.isPrimary || event.pointerType === "mouse") return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDragged(index);
            }}
            onPointerMove={event => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) setTarget(touchTarget(event));
            }}
            onPointerUp={event => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const destination = touchTarget(event);
              if (destination !== null) move(index, order.indexOf(destination));
              endDrag();
            }}
            onLostPointerCapture={endDrag}
            onDragStart={event => {
              event.dataTransfer.setData("text/plain", line.card);
              event.dataTransfer.effectAllowed = "move";
              setDragged(index);
            }}
            onDragEnd={endDrag}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
              <circle cx="7" cy="5" r="1.5" /><circle cx="13" cy="5" r="1.5" />
              <circle cx="7" cy="10" r="1.5" /><circle cx="13" cy="10" r="1.5" />
              <circle cx="7" cy="15" r="1.5" /><circle cx="13" cy="15" r="1.5" />
            </svg>
          </span>
          <div className="w-10 shrink-0"><CardArtTile card={card} name={line.card} editionUuid={line.printings?.[0]?.editionUuid} /></div>
          <div className="min-w-0 flex-1 text-sm">
            {card?.slug ? <Link to={`/cards/${card.slug}`} target="_blank" rel="noreferrer" className="flex min-h-12 items-center break-words underline focus-visible:outline-2 focus-visible:outline-ctp-blue">{line.card}</Link> : <span className="block break-words">{line.card}</span>}
            <span className="text-xs text-ctp-subtext1">×{line.quantity}</span>
          </div>
          <Button size="sm" aria-disabled={position === 0} className="aria-disabled:opacity-40" aria-label={`Move ${line.card} up`} onClick={() => move(index, position - 1)}>↑</Button>
          <Button size="sm" aria-disabled={position === order.length - 1} className="aria-disabled:opacity-40" aria-label={`Move ${line.card} down`} onClick={() => move(index, position + 1)}>↓</Button>
        </li>;
      })}
    </ol>
  </DialogSheet>;
}
