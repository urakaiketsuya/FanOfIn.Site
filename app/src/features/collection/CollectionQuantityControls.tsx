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

  const buttonClass = "min-h-12 min-w-12 flex-1 rounded-lg border border-ctp-surface1 disabled:opacity-40";
  return <>
    {playset && <Button className="mt-2 w-full" disabled={busy} aria-label={`Complete playset of ${card.name}`}
      onClick={() => onUpdate([playset], `Complete playset: ${card.name}`)}>
      Playset +{playsetTarget(card) - owned}
    </Button>}
    <div className="mt-2 flex items-center gap-2">
      <button type="button" className={buttonClass} disabled={busy || !owned} aria-label={`Remove one ${card.name}`} onClick={() => adjust(-1)}>−</button>
      <button type="button" className={buttonClass} disabled={busy || quantity >= 9999} aria-label={`Add one ${card.name}`} onClick={() => adjust(1)}>+</button>
    </div>
  </>;
}
