import type { Card, CollectionEntry, CollectionUpdateLine } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { completePlaysetLine, playsetTarget } from "./collectionPlaysets";

export default function CollectionQuantityControls({ card, entries, busy, onUpdate, onManage }: {
  card: Card;
  entries: CollectionEntry[];
  busy: boolean;
  onUpdate: (lines: CollectionUpdateLine[], source: string) => void;
  onManage: () => void;
}) {
  const playset = completePlaysetLine(card, entries);
  const copies = entries.filter(entry => entry.cardUuid === card.uuid);
  const canonical = copies.find(entry => !entry.editionUuid && (!entry.finish || entry.finish === "unspecified"));
  const owned = copies.reduce((total, entry) => total + entry.ownedQuantity, 0);
  const quantity = canonical?.ownedQuantity ?? 0;

  function adjust(delta: number) {
    if (delta < 0 && owned > quantity) return onManage();
    onUpdate([{
      cardUuid: card.uuid, cardName: card.name, quantity: quantity + delta,
      proxyQuantity: canonical?.proxyQuantity ?? 0,
    }], "Collection adjustment");
  }

  return <>
    {playset && <Button className="mt-2 w-full" disabled={busy} aria-label={`Complete playset of ${card.name}`}
      onClick={() => onUpdate([playset], `Complete playset: ${card.name}`)}>
      Playset +{playsetTarget(card) - owned}
    </Button>}
    <QuantityButtons name={card.name} busy={busy} canRemove={owned > 0} canAdd={quantity < 9999}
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
