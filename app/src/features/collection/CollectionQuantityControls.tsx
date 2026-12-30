import type { Card, CardEdition, CollectionEntry, CollectionUpdateLine } from "@gatcg/shared";
import { printingAdjustment } from "./collectionPrintings";
import Button from "../../components/ui/Button";
import { completePlaysetLine, playsetTarget } from "./collectionPlaysets";

export default function CollectionQuantityControls({ edition, card, entries, busy, onUpdate, onManage }: {
  card: Card;
  edition?: CardEdition;
  entries: CollectionEntry[];
  busy: boolean;
  onUpdate: (lines: CollectionUpdateLine[], source: string) => void;
  onManage: () => void;
}) {
  const playset = completePlaysetLine(card, entries, edition);
  const copies = entries.filter(entry => entry.cardUuid === card.uuid);
  const canonical = copies.find(entry => !entry.editionUuid && (!entry.finish || entry.finish === "unspecified"));
  const owned = copies.reduce((total, entry) => total + entry.ownedQuantity, 0);
  const quantity = canonical?.ownedQuantity ?? 0;

  const matching = edition ? copies.filter(entry => entry.editionUuid === edition.uuid) : [];
  const printing = edition && { card, edition, copies: matching, owned: matching.reduce((sum, entry) => sum + entry.ownedQuantity, 0) };

  function adjust(delta: 1 | -1) {
    if (printing) {
      const line = printingAdjustment(printing, delta);
      if (!line) return onManage();
      return onUpdate([line], "Printing adjustment");
    }
    if (delta < 0 && owned > quantity) return onManage();
    onUpdate([{
      cardUuid: card.uuid, cardName: card.name, quantity: quantity + delta,
      proxyQuantity: canonical?.proxyQuantity ?? 0,
    }], "Collection adjustment");
  }

  return <>
    {playset && <Button variant="primary" className="mt-2 w-full text-balance" disabled={busy}
      onClick={() => onUpdate([playset], `Complete playset: ${card.name}`)}>
      Complete Playset (+{playsetTarget(card) - owned})<span className="sr-only"> for {card.name}</span>
    </Button>}
    <QuantityButtons name={card.name} busy={busy} canRemove={printing ? printing.owned > 0 : owned > 0} canAdd={printing ? !!printingAdjustment(printing, 1) : quantity < 9999}
      onRemove={() => adjust(-1)} onAdd={() => adjust(1)} />
  </>;
}

export function QuantityButtons({ name, busy, canRemove, canAdd, onRemove, onAdd }: {
  name: string; busy: boolean; canRemove: boolean; canAdd: boolean; onRemove: () => void; onAdd: () => void;
}) {
  const buttonClass = "min-h-12 min-w-12 flex-1 rounded-lg border border-ctp-surface1 disabled:opacity-40";
  return <div className="mt-2 flex items-center gap-2">
      <button type="button" className={buttonClass} disabled={busy || !canRemove} aria-label={`Remove one ${name}`} onClick={onRemove}>−</button>
      <button type="button" className={buttonClass} disabled={busy || !canAdd} aria-label={`Add one ${name}`} onClick={onAdd}>+</button>
    </div>;
}
